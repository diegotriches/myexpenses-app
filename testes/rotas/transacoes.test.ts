// Criar e excluir transação: saldo, extrato, fatura e limite.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cartoes, contas, users } from "@/db/schema";
import { POST as criarTransacao } from "@/app/api/transacoes/route";
import { DELETE as excluirTransacao } from "@/app/api/transacoes/[id]/route";
import { calcularLimiteDisponivel } from "@/lib/limiteCartao";
import {
  apagarCenario, chamar, compraNoCredito, criarCenario, diaDaqui, extratoDaConta, fatura, faturaDoDia, saldo, transacoesDoUsuario,
  type Cenario,
} from "./apoio";

let c: Cenario;
beforeAll(async () => { c = await criarCenario(); });
afterAll(async () => { await apagarCenario(c); });

const criar = (corpo: unknown) => chamar(criarTransacao, { metodo: "POST", caminho: "/api/transacoes", corpo });
const excluir = (id: string, tipo?: string) =>
  chamar(excluirTransacao, { metodo: "DELETE", caminho: `/api/transacoes/${id}${tipo ? `?tipo=${tipo}` : ""}`, params: { id } });

async function limiteDisponivel() {
  const [cartao] = await db.select().from(cartoes).where(eq(cartoes.id, c.cartaoId));
  return calcularLimiteDisponivel(db, cartao, c.userId);
}

describe("transação na conta", () => {
  it("despesa no PIX debita a conta e grava o extrato; excluir devolve o saldo e apaga o extrato", async () => {
    const r = await criar({ tipo: "saida", descricao: "Mercado (teste)", valor: "120.50", data: diaDaqui(0), formaPagamento: "pix", contaId: c.contaId });
    expect(r.status).toBe(201);
    const id = String(r.corpo.id);
    expect(await saldo(c.contaId)).toBe(879.5);
    const linhas = (await extratoDaConta(c.contaId)).filter((e) => e.referenciaId === id);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ origem: "TRANSACAO_MANUAL", tipo: "saida", saldoApos: "879.50" });

    const d = await excluir(id);
    expect(d).toMatchObject({ status: 200, corpo: { deletadas: 1 } });
    expect(await saldo(c.contaId)).toBe(1000);
    expect((await extratoDaConta(c.contaId)).filter((e) => e.referenciaId === id)).toHaveLength(0);
  });

  it("receita com data passada também movimenta a conta", async () => {
    const r = await criar({ tipo: "entrada", descricao: "Reembolso (teste)", valor: 50, data: diaDaqui(-2), formaPagamento: "pix", contaId: c.contaId });
    expect(r.status).toBe(201);
    expect(await saldo(c.contaId)).toBe(1050);
    await excluir(String(r.corpo.id));
    expect(await saldo(c.contaId)).toBe(1000);
  });

  it("saldo insuficiente é recusado e nada é gravado", async () => {
    const antes = (await transacoesDoUsuario(c.userId)).length;
    const r = await criar({ tipo: "saida", descricao: "Grande (teste)", valor: 1000.01, data: diaDaqui(0), formaPagamento: "pix", contaId: c.contaId });
    expect(r).toMatchObject({ status: 400, corpo: { error: "Saldo insuficiente" } });
    expect(await saldo(c.contaId)).toBe(1000);
    expect((await transacoesDoUsuario(c.userId)).length).toBe(antes);
  });

  it("conta de outro usuário é recusada", async () => {
    const [outro] = await db.insert(users).values({ email: `teste-rotas-${crypto.randomUUID()}@exemplo.invalid` }).returning({ id: users.id });
    try {
      const [contaAlheia] = await db.insert(contas).values({ userId: outro.id, nome: "Alheia", saldoInicial: "500.00", saldoAtual: "500.00" }).returning({ id: contas.id });
      const r = await criar({ tipo: "saida", descricao: "Invasão (teste)", valor: 10, data: diaDaqui(0), formaPagamento: "pix", contaId: contaAlheia.id });
      expect(r).toMatchObject({ status: 404, corpo: { error: "Conta não encontrada" } });
      expect(await saldo(contaAlheia.id)).toBe(500);
    } finally {
      await db.delete(users).where(eq(users.id, outro.id));
    }
  });
});

describe("compra parcelada no crédito", () => {
  it("cada parcela soma na fatura do seu mês e consome o limite; excluir todas devolve tudo", async () => {
    const r = await criar(compraNoCredito(c, "Geladeira (teste)", 300, 3));
    expect(r.status).toBe(201);
    const parcelas = r.corpo as unknown as { id: string; valor: string; parcelaAtual: number }[];
    expect(parcelas.map((p) => p.valor)).toEqual(["100.00", "100.00", "100.00"]);
    for (let i = 0; i < 3; i++) {
      const { mes, ano } = faturaDoDia(diaDaqui(i), c.diaFechamento);
      expect(Number((await fatura(c.cartaoId, mes, ano))?.total)).toBe(100);
    }
    expect(await limiteDisponivel()).toBe(4700);
    expect(await saldo(c.contaId)).toBe(1000); // crédito não passa pela conta

    const d = await excluir(parcelas[1].id, "todas_parcelas");
    expect(d).toMatchObject({ status: 200, corpo: { deletadas: 3 } });
    for (let i = 0; i < 3; i++) {
      const { mes, ano } = faturaDoDia(diaDaqui(i), c.diaFechamento);
      expect(Number((await fatura(c.cartaoId, mes, ano))?.total ?? 0)).toBe(0);
    }
    expect(await limiteDisponivel()).toBe(5000);
  });

  it("limite insuficiente numa parcela desfaz a compra inteira", async () => {
    const antes = (await transacoesDoUsuario(c.userId)).length;
    const r = await criar(compraNoCredito(c, "Cara demais (teste)", 6000, 3));
    expect(r).toMatchObject({ status: 400, corpo: { error: "Limite insuficiente no cartão de crédito" } });
    expect((await transacoesDoUsuario(c.userId)).length).toBe(antes);
    expect(await limiteDisponivel()).toBe(5000);
  });
});
