// lib/assistente/config.ts
//
// Configuração do assistente de cada usuário: provedor, modelo e a chave de API dele,
// guardada cifrada (lib/criptografia.ts). A chave decifrada só existe no servidor,
// durante a chamada ao provedor; para a tela vai apenas o final ("...a1b2").

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { configAssistente } from "@/db/schema";
import { cifrar, decifrar, ErroChaveMestra } from "@/lib/criptografia";

/** Chave-mestra ausente ou errada: avisa com clareza (o detalhe vai para o log do servidor) */
function erroDeConfiguracao(erro: ErroChaveMestra): ErroAssistente {
  console.error("[Assistente]", erro.message);
  return new ErroAssistente("O servidor não está configurado para guardar chaves: a variável CHAVE_CRIPTOGRAFIA_IA falta ou não tem 32 bytes em base64.", 500);
}
import { ErroAssistente } from "@/lib/assistente/tipos";
import { ehProvedorIa, finalDaChave, type ConfigAssistentePublica, type ProvedorIa } from "@/utils/assistenteIa";

export async function lerConfigPublica(userId: string): Promise<ConfigAssistentePublica> {
  const [c] = await db.select().from(configAssistente).where(eq(configAssistente.userId, userId)).limit(1);
  if (!c || !ehProvedorIa(c.provedor)) return { configurado: false, provedor: null, modelo: null, chaveFinal: null, atualizadoEm: null };
  return { configurado: true, provedor: c.provedor, modelo: c.modelo, chaveFinal: c.chaveFinal, atualizadoEm: c.updatedAt.toISOString() };
}

/** Configuração com a chave decifrada, para chamar o provedor. Sem configuração: null */
export async function lerConfigComChave(userId: string): Promise<{ provedor: ProvedorIa; modelo: string; chave: string } | null> {
  const [c] = await db.select().from(configAssistente).where(eq(configAssistente.userId, userId)).limit(1);
  if (!c || !ehProvedorIa(c.provedor)) return null;
  try {
    return { provedor: c.provedor, modelo: c.modelo, chave: decifrar(c.chaveCifrada) };
  } catch (erro) {
    if (erro instanceof ErroChaveMestra) throw erroDeConfiguracao(erro);
    // Chave-mestra trocada ou ausente: o segredo gravado não abre mais
    console.error("[Assistente] não foi possível decifrar a chave do usuário:", erro instanceof Error ? erro.message : erro);
    throw new ErroAssistente("Não foi possível ler a sua chave guardada. Cadastre a chave de novo em Ajustes > Assistente.");
  }
}

/** Salva provedor e modelo; a chave só muda se vier uma nova (sem ela, mantém a guardada) */
export async function salvarConfig(userId: string, dados: { provedor: ProvedorIa; modelo: string; chave?: string }) {
  const agora = new Date();
  if (dados.chave) {
    const chave = dados.chave.trim();
    let chaveCifrada: string;
    try {
      chaveCifrada = cifrar(chave);
    } catch (erro) {
      if (erro instanceof ErroChaveMestra) throw erroDeConfiguracao(erro);
      throw erro;
    }
    const valores = { provedor: dados.provedor, modelo: dados.modelo, chaveCifrada, chaveFinal: finalDaChave(chave), updatedAt: agora };
    await db.insert(configAssistente).values({ userId, ...valores })
      .onConflictDoUpdate({ target: configAssistente.userId, set: valores });
    return;
  }
  const [atual] = await db.select({ provedor: configAssistente.provedor }).from(configAssistente)
    .where(eq(configAssistente.userId, userId)).limit(1);
  if (!atual) throw new ErroAssistente("Informe a chave de API.");
  // A chave guardada é de um provedor: trocar de provedor exige a chave do novo
  if (atual.provedor !== dados.provedor) throw new ErroAssistente("Ao trocar de provedor, informe a chave de API do novo provedor.");
  await db.update(configAssistente).set({ modelo: dados.modelo, updatedAt: agora }).where(eq(configAssistente.userId, userId));
}

export async function removerConfig(userId: string) {
  await db.delete(configAssistente).where(eq(configAssistente.userId, userId));
}
