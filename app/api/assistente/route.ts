// Conversa com o assistente com IA. Recebe a conversa (só texto) e devolve a resposta
// aos poucos, um evento JSON por linha (NDJSON): pedaços de texto, avisos de consulta
// ("Consultando faturas..."), o fim com os tokens usados ou um erro já em português.
import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { rota } from "@/lib/rota";
import { ErroHttp } from "@/lib/erroHttp";
import { lerConfigComChave } from "@/lib/assistente/config";
import { instrucoesAssistente, responder } from "@/lib/assistente/responder";
import { ErroAssistente } from "@/lib/assistente/tipos";
import { MAX_CARACTERES_MENSAGEM, MAX_MENSAGENS_CONVERSA, type EventoAssistente } from "@/utils/assistenteIa";

export const maxDuration = 60;

const Conversa = z.object({
  conversa: z.array(z.object({
    papel: z.enum(["usuario", "assistente"]),
    texto: z.string().trim().min(1).max(MAX_CARACTERES_MENSAGEM),
  })).min(1).max(MAX_MENSAGENS_CONVERSA),
}).refine((c) => c.conversa[c.conversa.length - 1].papel === "usuario", "A última mensagem precisa ser uma pergunta");

export const POST = rota(async (req, { userId }) => {
  const { conversa } = Conversa.parse(await req.json());

  // Erros que dá para saber antes de começar viram resposta comum (não stream)
  const config = await lerConfigComChave(userId);
  if (!config) throw new ErroHttp("Configure o assistente em Ajustes > Assistente: escolha o provedor e cadastre a sua chave.", 409);
  const [usuario] = await db.select({ nome: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  const primeiroNome = usuario?.nome?.trim().split(/\s+/)[0] || null;

  const codificador = new TextEncoder();
  const corpo = new ReadableStream<Uint8Array>({
    async start(controle) {
      const emitir = (e: EventoAssistente) => controle.enqueue(codificador.encode(JSON.stringify(e) + "\n"));
      try {
        const uso = await responder(config.provedor, {
          userId,
          chave: config.chave,
          modelo: config.modelo,
          instrucoes: instrucoesAssistente(primeiroNome),
          conversa,
          emitir,
          sinal: req.signal,
        });
        emitir({ tipo: "fim", uso });
      } catch (erro) {
        if (req.signal.aborted) { /* a tela cancelou: nada a avisar */ }
        else if (erro instanceof ErroAssistente) emitir({ tipo: "erro", mensagem: erro.message });
        else {
          console.error("[Assistente] erro na resposta:", erro);
          emitir({ tipo: "erro", mensagem: "Não foi possível responder agora. Tente de novo em instantes." });
        }
      } finally {
        controle.close();
      }
    },
  });

  return new NextResponse(corpo, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}, "Erro ao falar com o assistente");
