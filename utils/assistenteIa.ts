// utils/assistenteIa.ts
//
// Regras puras do assistente com IA, usadas no servidor e na tela: provedores e
// modelos oferecidos, o formato da conversa e dos eventos que a rota manda aos
// poucos (uma linha JSON por evento) e o aviso de uso a cada 10 perguntas.
// A chave de API é do próprio usuário (decisão do Diego, 30/11/2026): custo,
// limites e termos de privacidade são os do provedor que ele escolher.

import type { PropostaMovimentacao } from "@/utils/propostaMovimentacao";

export const PROVEDORES_IA = ["gemini", "anthropic", "openai"] as const;
export type ProvedorIa = (typeof PROVEDORES_IA)[number];

export function ehProvedorIa(valor: unknown): valor is ProvedorIa {
  return typeof valor === "string" && (PROVEDORES_IA as readonly string[]).includes(valor);
}

export interface ModeloIa {
  id: string;
  rotulo: string;
  descricao: string;
}

export interface InfoProvedorIa {
  nome: string;
  empresa: string;
  /** Já tem adaptador no servidor; os outros aparecem como "em breve" */
  disponivel: boolean;
  modelos: ModeloIa[];
  /** Onde o usuário cria a chave */
  linkChave: string;
  /** O que o usuário precisa saber sobre custo e privacidade antes de usar */
  observacao: string;
}

export const INFO_PROVEDORES: Record<ProvedorIa, InfoProvedorIa> = {
  gemini: {
    nome: "Gemini",
    empresa: "Google",
    disponivel: true,
    modelos: [
      { id: "gemini-3.5-flash-lite", rotulo: "Gemini 3.5 Flash-Lite", descricao: "Rápido e econômico" },
      { id: "gemini-3.8-flash", rotulo: "Gemini 3.8 Flash", descricao: "Mais capaz" },
    ],
    linkChave: "https://aistudio.google.com",
    observacao:
      "Tem camada gratuita, com limite de pedidos por minuto e por dia. Na camada gratuita, os termos do Google permitem usar o conteúdo enviado (suas perguntas e os dados consultados) para melhorar os produtos deles; nos planos pagos, não.",
  },
  anthropic: {
    nome: "Claude",
    empresa: "Anthropic",
    disponivel: true,
    modelos: [
      { id: "claude-haiku-5-5", rotulo: "Claude Haiku 5.5", descricao: "Rápido e econômico" },
      { id: "claude-sonnet-5-5", rotulo: "Claude Sonnet 5.5", descricao: "Mais capaz" },
    ],
    linkChave: "https://console.anthropic.com",
    observacao: "Cobrança por uso, com créditos pré-pagos no Console da Anthropic, à parte de qualquer assinatura do Claude. O Haiku custa uma fração de centavo de dólar por pergunta. No Sonnet, se o modelo recusar uma pergunta por segurança, a Anthropic pode responder com outro modelo na mesma chamada.",
  },
  openai: {
    nome: "GPT",
    empresa: "OpenAI",
    disponivel: true,
    modelos: [
      { id: "gpt-6-luna", rotulo: "GPT-6 Luna", descricao: "Rápido e econômico" },
      { id: "gpt-6.2-sol", rotulo: "GPT-6.2 Sol", descricao: "Mais capaz" },
    ],
    linkChave: "https://platform.openai.com",
    observacao: "Cobrança por uso, com créditos na plataforma da OpenAI, à parte de qualquer assinatura do ChatGPT. O app pede para a OpenAI não guardar as conversas (store desligado).",
  },
};

export function modeloValido(provedor: ProvedorIa, modelo: unknown): modelo is string {
  return typeof modelo === "string" && INFO_PROVEDORES[provedor].modelos.some((m) => m.id === modelo);
}

/** Últimos 4 caracteres da chave, para mostrar "termina em ...a1b2" */
export function finalDaChave(chave: string): string {
  return chave.trim().slice(-4);
}

/** Configuração como a tela recebe: a chave nunca vem, só o final */
export interface ConfigAssistentePublica {
  configurado: boolean;
  provedor: ProvedorIa | null;
  modelo: string | null;
  chaveFinal: string | null;
  atualizadoEm: string | null;
}

// ── Conversa e eventos ───────────────────────────────────────────────────────

/** Mensagem da conversa como a tela guarda e manda para a rota (só texto) */
export interface MensagemConversa {
  papel: "usuario" | "assistente";
  texto: string;
}

/** Limites do que a rota aceita, para a conversa não crescer sem fim */
export const MAX_MENSAGENS_CONVERSA = 20;
export const MAX_CARACTERES_MENSAGEM = 4000;

/** Eventos que a rota manda, um por linha (NDJSON), enquanto a resposta é montada */
export type EventoAssistente =
  | { tipo: "texto"; texto: string }
  | { tipo: "consulta"; rotulo: string }
  /** Movimentação preparada pelo assistente, para o usuário confirmar na tela */
  | { tipo: "proposta"; proposta: PropostaMovimentacao }
  | { tipo: "fim"; uso: { entrada: number; saida: number } }
  | { tipo: "erro"; mensagem: string };

/**
 * Separa as linhas completas do que chegou até agora; o pedaço final, ainda sem
 * quebra de linha, volta como `resto` para juntar com o próximo pedaço.
 */
export function separarLinhas(acumulado: string): { linhas: string[]; resto: string } {
  const partes = acumulado.split("\n");
  const resto = partes.pop() ?? "";
  return { linhas: partes.filter((l) => l.trim() !== ""), resto };
}

export function lerEvento(linha: string): EventoAssistente | null {
  try {
    const e: unknown = JSON.parse(linha);
    if (typeof e !== "object" || e === null || !("tipo" in e)) return null;
    return e as EventoAssistente;
  } catch {
    return null;
  }
}

// ── Aviso de uso ─────────────────────────────────────────────────────────────

/** A cada 10 perguntas no dia, lembra que cada uma usa a cota ou os créditos da chave */
export const AVISO_A_CADA = 10;

export function deveAvisarUso(perguntasHoje: number): boolean {
  return perguntasHoje > 0 && perguntasHoje % AVISO_A_CADA === 0;
}

export interface ContagemDiaria {
  data: string; // AAAA-MM-DD (BRT)
  qtd: number;
}

/** Soma uma pergunta à contagem do dia; virou o dia, recomeça em 1 */
export function somarPergunta(registro: ContagemDiaria | null, hoje: string): ContagemDiaria {
  return registro && registro.data === hoje ? { data: hoje, qtd: registro.qtd + 1 } : { data: hoje, qtd: 1 };
}
