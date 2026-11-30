import { describe, expect, it } from "vitest";
import {
  deveAvisarUso, ehProvedorIa, somarPergunta, finalDaChave, INFO_PROVEDORES, lerEvento, modeloValido, separarLinhas,
} from "@/utils/assistenteIa";

describe("provedores e modelos", () => {
  it("reconhece os provedores oferecidos", () => {
    expect(ehProvedorIa("gemini")).toBe(true);
    expect(ehProvedorIa("anthropic")).toBe(true);
    expect(ehProvedorIa("outro")).toBe(false);
  });

  it("só aceita modelo da lista do provedor", () => {
    expect(modeloValido("gemini", "gemini-3.5-flash-lite")).toBe(true);
    expect(modeloValido("gemini", "claude-haiku-5-5")).toBe(false);
    expect(modeloValido("gemini", 123)).toBe(false);
  });

  it("todo provedor disponível tem modelo e link para a chave", () => {
    for (const info of Object.values(INFO_PROVEDORES).filter((p) => p.disponivel)) {
      expect(info.modelos.length).toBeGreaterThan(0);
      expect(info.linkChave).toMatch(/^https:\/\//);
    }
  });

  it("mostra só o final da chave", () => {
    expect(finalDaChave("  AIzaSyABCDEFGa1b2 ")).toBe("a1b2");
  });
});

describe("eventos em linhas (NDJSON)", () => {
  it("separa linhas completas e guarda o pedaço incompleto", () => {
    const { linhas, resto } = separarLinhas('{"tipo":"texto","texto":"Olá"}\n\n{"tipo":"consulta","rotulo":"faturas"}\n{"tipo":"tex');
    expect(linhas).toHaveLength(2);
    expect(resto).toBe('{"tipo":"tex');
  });

  it("lê o evento e ignora linha inválida", () => {
    expect(lerEvento('{"tipo":"fim","uso":{"entrada":10,"saida":2}}')).toEqual({ tipo: "fim", uso: { entrada: 10, saida: 2 } });
    expect(lerEvento("não é json")).toBeNull();
    expect(lerEvento('{"sem":"tipo"}')).toBeNull();
  });
});

describe("aviso de uso", () => {
  it("avisa na 10ª, 20ª... pergunta do dia", () => {
    expect([0, 1, 9, 10, 11, 20, 25, 30].map(deveAvisarUso)).toEqual([false, false, false, true, false, true, false, true]);
  });
});

describe("contagem diária de perguntas", () => {
  it("soma no mesmo dia e recomeça no dia seguinte", () => {
    expect(somarPergunta(null, "2026-11-30")).toEqual({ data: "2026-11-30", qtd: 1 });
    expect(somarPergunta({ data: "2026-11-30", qtd: 9 }, "2026-11-30")).toEqual({ data: "2026-11-30", qtd: 10 });
    expect(somarPergunta({ data: "2026-11-29", qtd: 14 }, "2026-11-30")).toEqual({ data: "2026-11-30", qtd: 1 });
  });
});
