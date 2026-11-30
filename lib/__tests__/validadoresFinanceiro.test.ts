import { describe, expect, it } from "vitest";
import { lerDescricao, lerValorPositivo, MAX_DESCRICAO } from "@/lib/validators/financeiro";

describe("lerDescricao (descrição obrigatória)", () => {
  it("aceita texto e tira os espaços das pontas", () => {
    expect(lerDescricao("  iFood almoço ")).toBe("iFood almoço");
  });

  it("recusa ausente, vazio, só espaços ou que não seja texto", () => {
    expect(lerDescricao(undefined)).toBeNull();
    expect(lerDescricao(null)).toBeNull();
    expect(lerDescricao("")).toBeNull();
    expect(lerDescricao("   ")).toBeNull();
    expect(lerDescricao(123)).toBeNull();
  });

  it("recusa acima do tamanho máximo do campo", () => {
    expect(lerDescricao("a".repeat(MAX_DESCRICAO))).toHaveLength(MAX_DESCRICAO);
    expect(lerDescricao("a".repeat(MAX_DESCRICAO + 1))).toBeNull();
  });
});

describe("lerValorPositivo", () => {
  it("aceita número positivo, inclusive em texto, e recusa zero ou negativo", () => {
    expect(lerValorPositivo("12.5")).toBe(12.5);
    expect(lerValorPositivo(0)).toBeNull();
    expect(lerValorPositivo(-3)).toBeNull();
  });
});
