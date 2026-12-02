import { describe, expect, it } from "vitest";
import {
  mensagemBloqueio, minutosDoErroLogin, minutosParaLiberar, PREFIXO_LOGIN_BLOQUEADO, REGRAS_LIMITE,
} from "@/utils/limiteTentativas";

const agora = new Date("2026-12-02T12:00:00Z");
const haMin = (min: number) => new Date(agora.getTime() - min * 60_000);

describe("minutosParaLiberar", () => {
  const regra = REGRAS_LIMITE.loginEmail; // 5 em 15 minutos

  it("abaixo do máximo, liberado", () => {
    expect(minutosParaLiberar([haMin(1), haMin(2), haMin(3), haMin(4)], regra, agora)).toBe(0);
    expect(minutosParaLiberar([], regra, agora)).toBe(0);
  });

  it("no máximo, bloqueia até a mais antiga sair da janela", () => {
    // A mais antiga foi há 10 minutos: sai da janela de 15 em 5 minutos
    expect(minutosParaLiberar([haMin(10), haMin(8), haMin(6), haMin(4), haMin(2)], regra, agora)).toBe(5);
  });

  it("tentativas fora da janela não contam", () => {
    expect(minutosParaLiberar([haMin(20), haMin(16), haMin(3), haMin(2), haMin(1)], regra, agora)).toBe(0);
  });

  it("acima do máximo, espera a tentativa que deixa a contagem abaixo do limite", () => {
    // 6 recentes com máximo 5: libera quando a 2ª mais antiga (há 9 min) sair, em 6 minutos
    expect(minutosParaLiberar([haMin(12), haMin(9), haMin(7), haMin(5), haMin(3), haMin(1)], regra, agora)).toBe(6);
  });

  it("tentativa com horário um pouco à frente (relógios diferentes) também conta", () => {
    const futuro = new Date(agora.getTime() + 500);
    // A mais antiga (há 4 min) sai da janela de 15 em 11 minutos
    expect(minutosParaLiberar([haMin(4), haMin(3), haMin(2), haMin(1), futuro], regra, agora)).toBe(11);
  });

  it("mínimo de 1 minuto quando falta menos que isso", () => {
    expect(minutosParaLiberar([haMin(14.9), haMin(4), haMin(3), haMin(2), haMin(1)], regra, agora)).toBe(1);
  });
});

describe("mensagens", () => {
  it("texto no singular e no plural", () => {
    expect(mensagemBloqueio(1)).toBe("Muitas tentativas. Tente de novo em 1 minuto.");
    expect(mensagemBloqueio(12)).toBe("Muitas tentativas. Tente de novo em 12 minutos.");
  });

  it("lê os minutos do erro do login e ignora os outros erros", () => {
    expect(minutosDoErroLogin(`${PREFIXO_LOGIN_BLOQUEADO}7`)).toBe(7);
    expect(minutosDoErroLogin("CredentialsSignin")).toBeNull();
    expect(minutosDoErroLogin(`${PREFIXO_LOGIN_BLOQUEADO}abc`)).toBeNull();
    expect(minutosDoErroLogin(undefined)).toBeNull();
  });
});
