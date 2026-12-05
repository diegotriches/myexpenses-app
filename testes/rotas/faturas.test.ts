// Pagar e estornar fatura, estorno de compra e "cancelar compra" parcelada (pendência 30).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as criarTransacao } from "@/app/api/transacoes/route";
import { DELETE as excluirTransacao } from "@/app/api/transacoes/[id]/route";
import { POST as estornarCompra } from "@/app/api/transacoes/[id]/estornar/route";
import { DELETE as estornarPagamento, GET as verFatura, POST as pagarFatura } from "@/app/api/cartoes/[id]/fatura/route";
import {
  apagarCenario, chamar, compraNoCredito, criarCenario, diaDaqui, extratoDaConta, fatura, faturaDoDia, saldo, transacoesDoUsuario,
  type Cenario,
} from "./apoio";

const criar = (corpo: unknown) => chamar(criarTransacao, { metodo: "POST", caminho: "/api/transacoes", corpo });
const excluir = (id: string) => chamar(excluirTransacao, { metodo: "DELETE", caminho: `/api/transacoes/${id}`, params: { id } });
const estornar = (id: string, corpo: unknown) =>
  chamar(estornarCompra, { metodo: "POST", caminho: `/api/transacoes/${id}/estornar`, corpo, params: { id } });
const pagar = (c: Cenario, mes: number, ano: number) =>
  chamar(pagarFatura, {
    metodo: "POST", caminho: `/api/cartoes/${c.cartaoId}/fatura?ano=${ano}&mes=${mes}`,
    corpo: { contaId: c.contaId, dataPagamento: diaDaqui(0) }, params: { id: String(c.cartaoId) },
  });
const cancelarPagamento = (c: Cenario, mes: number, ano: number) =>
  chamar(estornarPagamento, { metodo: "DELETE", caminho: `/api/cartoes/${c.cartaoId}/fatura?ano=${ano}&mes=${mes}`, params: { id: String(c.cartaoId) } });

describe("pagar e estornar fatura", () => {
  let c: Cenario;
  let compraId: string;
  let mes: number;
  let ano: number;
  beforeAll(async () => {
    c = await criarCenario();
    const r = await criar(compraNoCredito(c, "Restaurante (teste)", 250));
    compraId = String(r.corpo.id);
    ({ mes, ano } = faturaDoDia(diaDaqui(0), c.diaFechamento));
  });
  afterAll(async () => { await apagarCenario(c); });

  it("pagar debita a conta, marca a fatura como paga e grava o extrato", async () => {
    const r = await pagar(c, mes, ano);
    expect(r.status).toBe(200);
    expect(await saldo(c.contaId)).toBe(750);
    const f = await fatura(c.cartaoId, mes, ano);
    expect(f).toMatchObject({ paga: true, contaPagamentoId: c.contaId, total: "250.00" });
    const linhas = (await extratoDaConta(c.contaId)).filter((e) => e.referenciaId === String(f?.id));
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ origem: "PAGAMENTO_FATURA", tipo: "saida", saldoApos: "750.00" });
  });

  it("pagar de novo é recusado e não debita outra vez", async () => {
    const r = await pagar(c, mes, ano);
    expect(r).toMatchObject({ status: 400, corpo: { error: "Fatura já foi paga" } });
    expect(await saldo(c.contaId)).toBe(750);
  });

  it("fatura paga bloqueia compra nova na mesma fatura e a exclusão da compra", async () => {
    const nova = await criar(compraNoCredito(c, "Depois de pagar (teste)", 30));
    expect(nova.status).toBe(400);
    expect(String(nova.corpo.error)).toContain("Estorne o pagamento da fatura");
    const ex = await excluir(compraId);
    expect(ex.status).toBe(400);
    expect((await transacoesDoUsuario(c.userId)).some((t) => t.id === compraId)).toBe(true);
  });

  it("estornar o pagamento devolve o valor à conta e reabre a fatura", async () => {
    const r = await cancelarPagamento(c, mes, ano);
    expect(r.status).toBe(200);
    expect(await saldo(c.contaId)).toBe(1000);
    const f = await fatura(c.cartaoId, mes, ano);
    expect(f).toMatchObject({ paga: false, contaPagamentoId: null });
    const estorno = (await extratoDaConta(c.contaId)).filter((e) => e.referenciaId === String(f?.id) && e.origem === "ESTORNO");
    expect(estorno).toHaveLength(1);
    expect(estorno[0]).toMatchObject({ tipo: "entrada", saldoApos: "1000.00" });
  });

  it("sem saldo para a fatura, o pagamento é recusado e nada muda", async () => {
    await criar(compraNoCredito(c, "Notebook (teste)", 1500));
    const r = await pagar(c, mes, ano);
    expect(r).toMatchObject({ status: 400, corpo: { error: "Saldo insuficiente para pagamento da fatura" } });
    expect(await saldo(c.contaId)).toBe(1000);
    expect((await fatura(c.cartaoId, mes, ano))?.paga).toBe(false);
  });
});

describe("estorno de compra no crédito", () => {
  let c: Cenario;
  beforeAll(async () => { c = await criarCenario(); });
  afterAll(async () => { await apagarCenario(c); });

  it("estorno parcial abate a fatura; não passa do valor da compra; compra com estorno não sai", async () => {
    const compra = await criar(compraNoCredito(c, "Tênis (teste)", 250));
    const id = String(compra.corpo.id);
    const { mes, ano } = faturaDoDia(diaDaqui(0), c.diaFechamento);

    const r = await estornar(id, { valor: 100, motivo: "Troca" });
    expect(r.status).toBe(201);
    expect(Number((await fatura(c.cartaoId, mes, ano))?.total)).toBe(150);
    const estornos = (await transacoesDoUsuario(c.userId)).filter((t) => t.tipo === "estorno");
    expect(estornos).toHaveLength(1);
    expect(estornos[0]).toMatchObject({ estornoDeId: id, valor: "100.00" });

    const demais = await estornar(id, { valor: 150.01 });
    expect(demais.status).toBe(400);
    expect(Number((await fatura(c.cartaoId, mes, ano))?.total)).toBe(150);

    const ex = await excluir(id);
    expect(ex.status).toBe(400);
  });
});

describe("cancelar compra parcelada com parcela paga (pendência 30)", () => {
  let c: Cenario;
  beforeAll(async () => { c = await criarCenario(); });
  afterAll(async () => { await apagarCenario(c); });

  it("a parcela paga fica, as em aberto saem e o estorno vai para a próxima fatura; excluir o estorno não apaga a parcela", async () => {
    const r = await criar(compraNoCredito(c, "Sofá (teste)", 300, 3));
    const parcelas = r.corpo as unknown as { id: string; parcelaAtual: number }[];
    const primeira = parcelas.find((p) => p.parcelaAtual === 1)!;
    const f1 = faturaDoDia(diaDaqui(0), c.diaFechamento);
    expect((await pagar(c, f1.mes, f1.ano)).status).toBe(200);

    const cancelar = await estornar(primeira.id, { modo: "cancelar", motivo: "Desisti" });
    expect(cancelar.status).toBe(201);
    const depois = await transacoesDoUsuario(c.userId);
    const compra = depois.filter((t) => t.tipo === "saida");
    expect(compra.map((t) => t.id)).toEqual([primeira.id]);
    const estornos = depois.filter((t) => t.tipo === "estorno");
    expect(estornos).toHaveLength(1);
    expect(estornos[0]).toMatchObject({ estornoDeId: primeira.id, valor: "100.00" });
    expect(await fatura(c.cartaoId, f1.mes, f1.ano)).toMatchObject({ paga: true, total: "100.00" });

    // Excluir o estorno gerado não pode levar a parcela paga junto
    expect((await excluir(estornos[0].id)).status).toBe(200);
    const fim = await transacoesDoUsuario(c.userId);
    expect(fim.map((t) => t.id)).toEqual([primeira.id]);
    expect(await fatura(c.cartaoId, f1.mes, f1.ano)).toMatchObject({ paga: true, total: "100.00" });
  });
});

describe("linhas da fatura com os dados dos detalhes", () => {
  let c: Cenario;
  beforeAll(async () => { c = await criarCenario(); });
  afterAll(async () => { await apagarCenario(c); });

  it("cada parcela traz o total da compra e se a fatura está paga", async () => {
    await criar(compraNoCredito(c, "Cadeira (teste)", 300, 3));
    const { mes, ano } = faturaDoDia(diaDaqui(0), c.diaFechamento);
    const ver = () => chamar(verFatura, { metodo: "GET", caminho: `/api/cartoes/${c.cartaoId}/fatura?ano=${ano}&mes=${mes}`, params: { id: String(c.cartaoId) } });
    type Linha = { totalParcelamento: number | null; parcelasAntecipadas: number; emFaturaPaga: boolean; parcelaAtual: number };

    const antes = await ver();
    expect(antes.status).toBe(200);
    const [linha] = antes.corpo.transacoes as Linha[];
    expect(linha).toMatchObject({ parcelaAtual: 1, totalParcelamento: 300, parcelasAntecipadas: 0, emFaturaPaga: false });

    expect((await pagar(c, mes, ano)).status).toBe(200);
    const [depois] = (await ver()).corpo.transacoes as Linha[];
    expect(depois.emFaturaPaga).toBe(true);
  });
});
