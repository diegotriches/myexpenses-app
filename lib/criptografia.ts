// lib/criptografia.ts
//
// Cifra segredos guardados no banco (hoje, a chave de API do assistente com IA de
// cada usuário) com AES-256-GCM: confidencialidade e detecção de adulteração.
// A chave-mestra vem de CHAVE_CRIPTOGRAFIA_IA (32 bytes em base64; gere com
// `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`).
// Trocar a chave-mestra invalida os segredos já gravados: o usuário cadastra de novo.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSAO = "v1";

/** A chave-mestra falta ou está errada: problema de configuração do servidor, não do usuário */
export class ErroChaveMestra extends Error {}

function chaveMestra(chaveBase64 = process.env.CHAVE_CRIPTOGRAFIA_IA): Buffer {
  if (!chaveBase64) throw new ErroChaveMestra("CHAVE_CRIPTOGRAFIA_IA não configurada");
  const chave = Buffer.from(chaveBase64.trim(), "base64");
  if (chave.length !== 32) {
    throw new ErroChaveMestra(`CHAVE_CRIPTOGRAFIA_IA precisa ter 32 bytes em base64 (44 caracteres); a atual tem ${chave.length} bytes`);
  }
  return chave;
}

/** "v1:iv:tag:dados", tudo em base64 */
export function cifrar(texto: string, chaveBase64?: string): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chaveMestra(chaveBase64), iv);
  const dados = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  return [VERSAO, iv.toString("base64"), cifra.getAuthTag().toString("base64"), dados.toString("base64")].join(":");
}

export function decifrar(cifrado: string, chaveBase64?: string): string {
  const [versao, iv, tag, dados] = cifrado.split(":");
  if (versao !== VERSAO || !iv || !tag || !dados) throw new Error("Segredo em formato desconhecido");
  const decifra = createDecipheriv("aes-256-gcm", chaveMestra(chaveBase64), Buffer.from(iv, "base64"));
  decifra.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decifra.update(Buffer.from(dados, "base64")), decifra.final()]).toString("utf8");
}
