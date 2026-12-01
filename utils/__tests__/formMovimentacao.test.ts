import { describe, expect, it } from "vitest";
import { buildCreateTransacoesFromForm, descreverParcelas, type FormMovimentacao } from "@/utils/formMovimentacao";

const form = (f: Partial<FormMovimentacao>): FormMovimentacao => ({
  contaId: "conta-1",
  tipo: "saida",
  categoria: "Mercado",
  valor: "100.00",
  data: "2026-01-31",
  descricao: "Compra",
  formaPagamento: "cartao",
  cartaoId: "7",
  parcelas: 1,
  repeticoes: 1,
  parcelado: false,
  recorrente: false,
  ...f,
});

describe("buildCreateTransacoesFromForm", () => {
  it("à vista gera uma transação", () => {
    const [t] = buildCreateTransacoesFromForm({ form: form({ formaPagamento: "pix" }), contaId: "conta-1" });
    expect(t).toMatchObject({ valor: 100, data: "2026-01-31", contaId: "conta-1", parcelado: false });
  });

  it("no cartão a conta fica vazia e o cartão vai como número", () => {
    const [t] = buildCreateTransacoesFromForm({ form: form({}), contaId: "" });
    expect(t.contaId).toBe("");
    expect(t.cartaoId).toBe(7);
  });

  it("parcelas mensais sem pular fevereiro", () => {
    const ts = buildCreateTransacoesFromForm({ form: form({ parcelado: true, parcelas: 3 }), contaId: "" });
    expect(ts.map((t) => t.data)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
  });

  it("as parcelas, em centavos, somam o total da compra", () => {
    const ts = buildCreateTransacoesFromForm({ form: form({ parcelado: true, parcelas: 3 }), contaId: "" });
    // A API grava cada parcela com 2 casas: 100 em 3 precisa virar 33,34 + 33,33 + 33,33
    const centavos = ts.map((t) => Math.round(Number(t.valor.toFixed(2)) * 100));
    expect(centavos.reduce((s, c) => s + c, 0)).toBe(10000);
  });

  it("exige conta fora do cartão e cartão no cartão", () => {
    expect(() => buildCreateTransacoesFromForm({ form: form({ formaPagamento: "pix" }), contaId: "" })).toThrow();
    expect(() => buildCreateTransacoesFromForm({ form: form({ cartaoId: "" }), contaId: "" })).toThrow();
  });
});

describe("descreverParcelas (quadro do formulário)", () => {
  const texto = (v: number, n: number) => descreverParcelas(v, n)?.texto.replace(/\s/g, " ");

  it("divisão exata: valor único, no formato de dinheiro do app", () => {
    expect(descreverParcelas(100, 2)?.rotulo).toBe("Cada parcela:");
    expect(texto(100, 2)).toBe("R$ 50,00");
    expect(texto(2469.12, 2)).toBe("R$ 1.234,56");
  });

  it("com centavos sobrando, mostra as parcelas como serão gravadas", () => {
    expect(descreverParcelas(100, 3)?.rotulo).toBe("Parcelas:");
    expect(texto(100, 3)).toBe("1ª de R$ 33,34 e 2 de R$ 33,33");
    expect(texto(100.01, 3)).toBe("2 primeiras de R$ 33,34 e 1 de R$ 33,33");
    expect(texto(3000, 7)).toBe("1ª de R$ 428,58 e 6 de R$ 428,57");
    expect(texto(100.02, 4)).toBe("2 primeiras de R$ 25,01 e 2 de R$ 25,00");
  });

  it("bate com o que buildCreateTransacoesFromForm grava", () => {
    const itens = buildCreateTransacoesFromForm({
      form: { contaId: "", tipo: "saida", categoria: "X", valor: "100", data: "2026-12-01", descricao: "TV", formaPagamento: "cartao", cartaoId: "1", parcelas: 3, repeticoes: 1, parcelado: true, recorrente: false },
      contaId: "",
    });
    expect(itens.map((i) => i.valor)).toEqual([33.34, 33.33, 33.33]);
  });

  it("sem valor ou com menos de 2 parcelas, não há quadro", () => {
    expect(descreverParcelas(0, 3)).toBeNull();
    expect(descreverParcelas(100, 1)).toBeNull();
    expect(descreverParcelas(Number.NaN, 3)).toBeNull();
  });
});
