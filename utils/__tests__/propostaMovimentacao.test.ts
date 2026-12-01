import { describe, expect, it } from "vitest";
import {
  buscarPorNome, notaDaProposta, propostaParaRascunho, propostaParaTransacoes, type PropostaMovimentacao,
} from "@/utils/propostaMovimentacao";

const base: PropostaMovimentacao = {
  id: "p1", tipo: "saida", descricao: "Mercado", valor: 50, data: "2026-11-30", categoria: "Mercado",
  formaPagamento: "pix", contaId: "conta-1", contaNome: "Nubank", cartaoId: null, cartaoNome: null, cartaoTipo: null,
  parcelas: 1, estabelecimentoId: "est-1", estabelecimentoNome: "Pão de Açúcar",
};

describe("propostaParaTransacoes", () => {
  it("à vista: uma transação com conta e estabelecimento", () => {
    const [t, ...resto] = propostaParaTransacoes(base);
    expect(resto).toHaveLength(0);
    expect(t).toMatchObject({ tipo: "saida", valor: 50, data: "2026-11-30", descricao: "Mercado", formaPagamento: "pix", contaId: "conta-1", parcelado: false, estabelecimentoId: "est-1" });
  });

  it("parcelada no cartão: parcelas mensais que somam o total, sem conta", () => {
    const itens = propostaParaTransacoes({ ...base, formaPagamento: "cartao", contaId: null, cartaoId: 3, cartaoTipo: "credito", valor: 100, parcelas: 3 });
    expect(itens.map((i) => i.valor)).toEqual([33.34, 33.33, 33.33]);
    expect(itens.map((i) => i.data)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30"]);
    expect(itens.every((i) => i.cartaoId === 3 && i.contaId === "" && i.parcelado && i.parcelas === 3)).toBe(true);
  });

  it("parcelas fora do cartão viram à vista", () => {
    expect(propostaParaTransacoes({ ...base, parcelas: 4 })).toHaveLength(1);
  });
});

describe("propostaParaRascunho", () => {
  it("preenche o formulário com os mesmos campos", () => {
    expect(propostaParaRascunho({ ...base, formaPagamento: "cartao", contaId: null, cartaoId: 3, cartaoTipo: "credito", parcelas: 10, valor: 3000 }))
      .toEqual({
        tipo: "saida", descricao: "Mercado", valor: "3000", data: "2026-11-30", categoria: "Mercado", formaPagamento: "cartao",
        contaId: "", cartaoId: "3", parcelado: true, parcelas: 10, estabelecimentoId: "est-1",
      });
  });
});

describe("notaDaProposta", () => {
  it("diz ao modelo o que o usuário fez com o cartão", () => {
    expect(notaDaProposta(base, "confirmada")).toMatch(/^\[Tela: proposta "Mercado" de R\$\s50,00 confirmada e gravada pelo usuário\]$/);
    expect(notaDaProposta({ ...base, formaPagamento: "cartao", parcelas: 3 }, "cancelada")).toContain("em 3x cancelada");
    expect(notaDaProposta(base, "salvando")).toContain("ainda não confirmada");
  });
});

describe("buscarPorNome", () => {
  const contas = [{ id: "1", nome: "Nubank" }, { id: "2", nome: "Conta Corrente Itaú" }, { id: "3", nome: "Itaú Poupança" }];

  it("acha pelo nome igual, sem acento e sem diferenciar maiúsculas", () => {
    expect(buscarPorNome("NUBANK", contas)).toEqual({ ok: true, item: contas[0] });
  });

  it("acha pelo trecho quando só um contém", () => {
    expect(buscarPorNome("corrente", contas)).toEqual({ ok: true, item: contas[1] });
  });

  it("ambíguo ou inexistente devolve as opções", () => {
    expect(buscarPorNome("itau", contas)).toEqual({ ok: false, motivo: "varios", opcoes: ["Conta Corrente Itaú", "Itaú Poupança"] });
    expect(buscarPorNome("Inter", contas)).toEqual({ ok: false, motivo: "nenhum", opcoes: ["Nubank", "Conta Corrente Itaú", "Itaú Poupança"] });
  });
});
