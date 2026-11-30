// lib/assistente/tipos.ts
//
// Tipos comuns aos adaptadores de provedor do assistente.

import type { EventoAssistente, MensagemConversa } from "@/utils/assistenteIa";
import { ErroHttp } from "@/lib/erroHttp";

export interface ContextoResposta {
  userId: string;
  chave: string;
  modelo: string;
  instrucoes: string;
  /** Conversa até aqui; a última mensagem é a pergunta do usuário */
  conversa: MensagemConversa[];
  emitir: (evento: EventoAssistente) => void;
  /** A tela fechou ou cancelou: para de chamar o provedor */
  sinal?: AbortSignal;
}

export interface UsoTokens {
  entrada: number;
  saida: number;
}

/** Erro com mensagem já pronta para o usuário (chave inválida, limite do provedor...); nas rotas comuns vira 400 */
export class ErroAssistente extends ErroHttp {}

/** Rodadas de ferramentas por pergunta, para não ficar em laço se o modelo insistir */
export const MAX_RODADAS = 8;
