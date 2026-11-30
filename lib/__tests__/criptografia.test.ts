import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { cifrar, decifrar } from "@/lib/criptografia";

const CHAVE = randomBytes(32).toString("base64");

describe("cifrar / decifrar", () => {
  it("volta ao texto original", () => {
    const segredo = "AIzaSy-exemplo-de-chave-1234";
    expect(decifrar(cifrar(segredo, CHAVE), CHAVE)).toBe(segredo);
  });

  it("não guarda o texto às claras e muda a cada vez (IV aleatório)", () => {
    const a = cifrar("mesma-chave", CHAVE);
    const b = cifrar("mesma-chave", CHAVE);
    expect(a).not.toContain("mesma-chave");
    expect(a).not.toBe(b);
  });

  it("recusa conteúdo adulterado ou cifrado com outra chave-mestra", () => {
    const cifrado = cifrar("segredo", CHAVE);
    const partes = cifrado.split(":");
    const dados = Buffer.from(partes[3], "base64");
    dados[0] ^= 1;
    partes[3] = dados.toString("base64");
    expect(() => decifrar(partes.join(":"), CHAVE)).toThrow();
    expect(() => decifrar(cifrado, randomBytes(32).toString("base64"))).toThrow();
  });

  it("exige uma chave-mestra de 32 bytes", () => {
    expect(() => cifrar("x", randomBytes(16).toString("base64"))).toThrow(/32 bytes/);
    expect(() => cifrar("x", "")).toThrow();
  });
});
