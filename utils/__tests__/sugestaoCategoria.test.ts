import { describe, expect, it } from "vitest";
import {
  normalizarTexto, sugerirPeloHistorico, validarSugestaoIa, type MovimentacaoHistorico,
} from "@/utils/sugestaoCategoria";

const m = (descricao: string | null, categoria: string, data: number, extra: Partial<MovimentacaoHistorico> = {}): MovimentacaoHistorico => ({
  descricao, categoria, estabelecimentoId: null, tipo: "saida", data, ...extra,
});

const historico: MovimentacaoHistorico[] = [
  m("iFood almoço", "Delivery", 10, { estabelecimentoId: "est-ifood" }),
  m("ifood almoço", "Restaurantes", 5),
  m("Uber pro trabalho", "Transporte", 8, { estabelecimentoId: "est-uber" }),
  m("Mercado do mês", "Mercado", 7, { estabelecimentoId: "est-pao" }),
  m("Salário", "Salário", 9, { tipo: "entrada" }),
  m("Assinatura antiga", "Categoria apagada", 11),
];
const categorias = ["Delivery", "Restaurantes", "Transporte", "Mercado", "Salário"];

describe("normalizarTexto", () => {
  it("ignora acentos, maiúsculas e espaços extras", () => {
    expect(normalizarTexto("  iFood   ALMOÇO ")).toBe("ifood almoco");
  });
});

describe("sugerirPeloHistorico", () => {
  it("1º: mesma descrição, a mais recente", () => {
    expect(sugerirPeloHistorico({ descricao: "IFOOD almoco", tipo: "saida" }, historico, categorias))
      .toEqual({ categoria: "Delivery", estabelecimentoId: "est-ifood", origem: "historico" });
  });

  it("2º: mesmo estabelecimento, quando a descrição é nova", () => {
    expect(sugerirPeloHistorico({ descricao: "corrida noite", tipo: "saida", estabelecimentoId: "est-uber" }, historico, categorias))
      .toEqual({ categoria: "Transporte", estabelecimentoId: "est-uber", origem: "historico" });
  });

  it("3º: mesma primeira palavra (4 letras ou mais)", () => {
    expect(sugerirPeloHistorico({ descricao: "ifood jantar", tipo: "saida" }, historico, categorias)?.categoria).toBe("Delivery");
    expect(sugerirPeloHistorico({ descricao: "uber aeroporto", tipo: "saida" }, historico, categorias)?.categoria).toBe("Transporte");
  });

  it("não mistura despesa com receita nem usa categoria que não existe mais", () => {
    expect(sugerirPeloHistorico({ descricao: "salário", tipo: "saida" }, historico, categorias)).toBeNull();
    expect(sugerirPeloHistorico({ descricao: "salario", tipo: "entrada" }, historico, categorias)?.categoria).toBe("Salário");
    expect(sugerirPeloHistorico({ descricao: "assinatura antiga", tipo: "saida" }, historico, categorias)).toBeNull();
  });

  it("sem pista suficiente, não sugere", () => {
    expect(sugerirPeloHistorico({ descricao: "farmácia", tipo: "saida" }, historico, categorias)).toBeNull();
    expect(sugerirPeloHistorico({ descricao: "de", tipo: "saida" }, historico, categorias)).toBeNull();
  });
});

describe("validarSugestaoIa", () => {
  const estabs = [{ id: "est-ifood", nome: "iFood" }, { id: "est-uber", nome: "Uber" }];

  it("aceita só categoria do cadastro e acha o estabelecimento pelo nome", () => {
    expect(validarSugestaoIa({ categoria: "delivery", estabelecimento: "IFOOD" }, categorias, estabs))
      .toEqual({ categoria: "Delivery", estabelecimentoId: "est-ifood", origem: "ia" });
  });

  it("estabelecimento desconhecido é ignorado; categoria desconhecida invalida", () => {
    expect(validarSugestaoIa({ categoria: "Transporte", estabelecimento: "99 Táxi" }, categorias, estabs))
      .toEqual({ categoria: "Transporte", estabelecimentoId: null, origem: "ia" });
    expect(validarSugestaoIa({ categoria: "Inventada", estabelecimento: "" }, categorias, estabs)).toBeNull();
    expect(validarSugestaoIa("texto solto", categorias, estabs)).toBeNull();
  });
});
