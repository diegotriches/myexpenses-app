// lib/limiteTentativas.ts
//
// Contagem das tentativas no banco (tabela tentativas_acesso). A regra de bloqueio é
// pura, em utils/limiteTentativas.ts. A chave é o tipo + hash SHA-256 do e-mail ou do
// IP: a tabela não guarda esses dados em texto.

import { createHash } from "crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { tentativasAcesso } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import { mensagemBloqueio, minutosParaLiberar, type RegraLimite } from "@/utils/limiteTentativas";

export interface ItemLimite {
  chave: string;
  regra: RegraLimite;
}

/** Ex.: chaveLimite("login-email", "Fulano@x.com") → "login-email:<sha256 de fulano@x.com>" */
export function chaveLimite(tipo: string, valor: string): string {
  const hash = createHash("sha256").update(valor.trim().toLowerCase()).digest("hex");
  return `${tipo}:${hash}`;
}

type CabecalhosRequisicao = Headers | Record<string, string | string[] | undefined> | undefined;

/** IP de quem chamou, pelo cabeçalho da Vercel (o primeiro de x-forwarded-for) */
export function ipDaRequisicao(cabecalhos: CabecalhosRequisicao): string {
  const ler = (nome: string): string | undefined => {
    if (!cabecalhos) return undefined;
    if (cabecalhos instanceof Headers) return cabecalhos.get(nome) ?? undefined;
    const valor = cabecalhos[nome];
    return Array.isArray(valor) ? valor[0] : valor;
  };
  const encaminhado = ler("x-forwarded-for")?.split(",")[0]?.trim();
  return encaminhado || ler("x-real-ip")?.trim() || "desconhecido";
}

/** Minutos de bloqueio (0 = liberado), o maior entre as chaves */
export async function minutosBloqueado(itens: ItemLimite[]): Promise<number> {
  const agora = new Date();
  let maior = 0;
  for (const { chave, regra } of itens) {
    const desde = new Date(agora.getTime() - regra.janelaMin * 60_000);
    const linhas = await db
      .select({ criadoEm: tentativasAcesso.criadoEm })
      .from(tentativasAcesso)
      .where(and(eq(tentativasAcesso.chave, chave), gt(tentativasAcesso.criadoEm, desde)));
    maior = Math.max(maior, minutosParaLiberar(linhas.map((l) => l.criadoEm), regra, agora));
  }
  return maior;
}

/** Recusa com 429 se alguma chave estiver bloqueada (rotas comuns, via respostaDeErro) */
export async function exigirDentroDoLimite(itens: ItemLimite[]): Promise<void> {
  const minutos = await minutosBloqueado(itens);
  if (minutos > 0) throw new ErroHttp(mensagemBloqueio(minutos), 429);
}

/**
 * Conta uma tentativa em cada chave e apaga as linhas com mais de 1 dia. O horário vem do
 * app, o mesmo relógio da contagem: com o now() do banco (0,5 s adiantado em 02/12/2026),
 * tentativas em sequência rápida pareciam futuras e não contavam.
 */
export async function registrarTentativa(chaves: string[]): Promise<void> {
  if (chaves.length === 0) return;
  const criadoEm = new Date();
  await db.insert(tentativasAcesso).values(chaves.map((chave) => ({ chave, criadoEm })));
  await db.delete(tentativasAcesso).where(lt(tentativasAcesso.criadoEm, sql`now() - interval '1 day'`));
}

/** Zera a contagem de uma chave (login certo libera o e-mail) */
export async function limparTentativas(chave: string): Promise<void> {
  await db.delete(tentativasAcesso).where(eq(tentativasAcesso.chave, chave));
}
