// Antecipar parcelas e desfazer: faturas futuras, fatura atual, desconto e parcelas.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as criarTransacao } from "@/app/api/transacoes/route";
import { POST as antecipar } from "@/app/api/parcelamentos/[parcelamentoId]/antecipar/route";
import { POST as desfazer } from "@/app/api/antecipacoes/[antecipacaoId]/desfazer/route";
import { POST as pagarFatura } from "@/app/api/cartoes/[id]/fatura/route";
import { calcularFaturaDaTransacao } from "@/utils/faturaUtils";
import { apagarCenario, chamar, compraNoCredito, criarCenario, diaDaqui, fatura, faturaDoDia, transacoesDoUsuario, type Cenario } from "./apoio";

// A rota calcula a fatura atual a partir de "hoje" à meia-noite do relógio do servidor
function faturaAtualDaRota(diaFechamento: number) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return calcularFaturaDaTransacao(hoje, diaFechamento);
}

const totalDe = async (c: Cenario, f: { mes: number; ano: number }) => Number((await fatura(c.cartaoId, f.mes, f.ano))?.total ?? 0);

describe("antecipar parcelas", () => {
  let c: Cenario;
  let parcelamentoId: string;
  beforeAll(async () => {
    c = await criarCenario();
    const r = await chamar(criarTransacao, { metodo: "POST", caminho: "/api/transacoes", corpo: compraNoCredito(c, "TV (teste)", 400, 4) });
    parcelamentoId = String((r.corpo as unknown as { parcelamentoId: string }[])[0].parcelamentoId);
  });
  afterAll(async () => { await apagarCenario(c); });

  const faturaDaParcela = (i: number) => faturaDoDia(diaDaqui(i), c.diaFechamento);

  it("antecipar as 2 últimas com desconto tira das faturas futuras e lança na atual; desfazer volta tudo", async () => {
    const atual = faturaAtualDaRota(c.diaFechamento);
    const atualAntes = await totalDe(c, atual);

    const r = await chamar(antecipar, {
      metodo: "POST", caminho: `/api/parcelamentos/${parcelamentoId}/antecipar`,
      corpo: { quantidadeParcelas: 2, desconto: 10 }, params: { parcelamentoId },
    });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ quantidadeAntecipada: 2, valorFaceAntecipado: 200, desconto: 10, valorLancadoNaFaturaAtual: 190, novoTotalParcelas: 2 });

    expect(await totalDe(c, faturaDaParcela(2))).toBe(0);
    expect(await totalDe(c, faturaDaParcela(3))).toBe(0);
    expect(await totalDe(c, atual)).toBe(atualAntes + 190);
    expect(Number((await fatura(c.cartaoId, atual.mes, atual.ano))?.limiteExtraAoPagar)).toBe(10);
    const restantes = (await transacoesDoUsuario(c.userId)).filter((t) => t.parcelamentoId === parcelamentoId);
    expect(restantes.map((t) => t.parcelaAtual).sort()).toEqual([1, 2]);
    expect(restantes.every((t) => t.parcelas === 2)).toBe(true);

    const d = await chamar(desfazer, {
      metodo: "POST", caminho: `/api/antecipacoes/${r.corpo.antecipacaoId}/desfazer`, params: { antecipacaoId: String(r.corpo.antecipacaoId) },
    });
    expect(d.status).toBe(200);
    expect(await totalDe(c, faturaDaParcela(2))).toBe(100);
    expect(await totalDe(c, faturaDaParcela(3))).toBe(100);
    expect(await totalDe(c, atual)).toBe(atualAntes);
    expect(Number((await fatura(c.cartaoId, atual.mes, atual.ano))?.limiteExtraAoPagar ?? 0)).toBe(0);
    const devolvidas = (await transacoesDoUsuario(c.userId)).filter((t) => t.parcelamentoId === parcelamentoId);
    expect(devolvidas.map((t) => t.parcelaAtual).sort()).toEqual([1, 2, 3, 4]);
    expect(devolvidas.every((t) => t.parcelas === 4)).toBe(true);
  });

  it("com a fatura atual paga, a antecipação é recusada e nada muda", async () => {
    const atual = faturaAtualDaRota(c.diaFechamento);
    const pago = await chamar(pagarFatura, {
      metodo: "POST", caminho: `/api/cartoes/${c.cartaoId}/fatura?ano=${atual.ano}&mes=${atual.mes}`,
      corpo: { contaId: c.contaId, dataPagamento: diaDaqui(0) }, params: { id: String(c.cartaoId) },
    });
    expect(pago.status).toBe(200);

    const r = await chamar(antecipar, {
      metodo: "POST", caminho: `/api/parcelamentos/${parcelamentoId}/antecipar`,
      corpo: { quantidadeParcelas: 1 }, params: { parcelamentoId },
    });
    expect(r.status).toBe(400);
    expect(String(r.corpo.error)).toContain("fatura atual já está paga");
    expect((await transacoesDoUsuario(c.userId)).filter((t) => t.parcelamentoId === parcelamentoId)).toHaveLength(4);
    expect(await totalDe(c, faturaDaParcela(3))).toBe(100);
  });
});
