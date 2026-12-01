// lib/assistente/anthropic.ts
//
// Adaptador do Claude (Anthropic), pela biblioteca oficial @anthropic-ai/sdk, pelo
// endpoint beta de mensagens (para o fallback do Sonnet). Laço manual: o modelo
// pede ferramentas (blocos tool_use), o servidor executa e devolve tool_result,
// até o modelo terminar. A resposta inteira (inclusive o raciocínio interno) volta
// para o histórico a cada rodada, como a API pede.

import Anthropic from "@anthropic-ai/sdk";
import { executarFerramenta, FERRAMENTAS, rotuloDaFerramenta } from "@/lib/assistente/ferramentas";
import { ErroAssistente, MAX_RODADAS, type ContextoResposta, type UsoTokens } from "@/lib/assistente/tipos";

// Modelos com fallback no servidor: se o modelo recusar por um classificador de
// segurança, a API refaz o pedido em outro modelo dentro da mesma chamada
const COM_FALLBACK = new Set(["claude-sonnet-5-5"]);

const FERRAMENTAS_CLAUDE: Anthropic.Beta.BetaTool[] = FERRAMENTAS.map((f) => ({
  name: f.name,
  description: f.description,
  input_schema: f.parameters,
  eager_input_streaming: true, // a entrada chega enquanto é gerada; executarFerramenta valida com Zod
}));

export async function responderComClaude(ctx: ContextoResposta): Promise<UsoTokens> {
  const client = new Anthropic({ apiKey: ctx.chave });
  const mensagens: Anthropic.Beta.BetaMessageParam[] = ctx.conversa.map((m) => ({
    role: m.papel === "usuario" ? "user" : "assistant",
    content: m.texto,
  }));
  const fallback = COM_FALLBACK.has(ctx.modelo);
  const uso: UsoTokens = { entrada: 0, saida: 0 };

  try {
    for (let rodada = 1; rodada <= MAX_RODADAS; rodada++) {
      const stream = client.beta.messages.stream(
        {
          model: ctx.modelo,
          max_tokens: 16000,
          system: ctx.instrucoes,
          tools: FERRAMENTAS_CLAUDE,
          messages: mensagens,
          cache_control: { type: "ephemeral" }, // instruções e ferramentas se repetem a cada rodada
          output_config: { effort: "low" }, // chat: respostas rápidas; consultas simples
          ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        },
        { signal: ctx.sinal },
      );
      stream.on("text", (pedaco) => ctx.emitir({ tipo: "texto", texto: pedaco }));

      const msg = await stream.finalMessage();
      uso.entrada += msg.usage.input_tokens + (msg.usage.cache_creation_input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0);
      uso.saida += msg.usage.output_tokens;

      if (msg.stop_reason === "refusal") throw new ErroAssistente("O Claude não respondeu a esta pergunta (recusa de segurança). Tente perguntar de outro jeito.");
      const pedidos = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      // Pedido de ferramenta cortado pelo limite: não executa com entrada incompleta
      if (msg.stop_reason === "max_tokens" && pedidos.length) throw new ErroAssistente("A resposta ficou longa demais. Tente uma pergunta mais específica.");
      if (msg.stop_reason !== "tool_use" || pedidos.length === 0) return uso;

      mensagens.push({ role: "assistant", content: msg.content });
      const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const pedido of pedidos) {
        ctx.emitir({ tipo: "consulta", rotulo: rotuloDaFerramenta(pedido.name) });
        const r = await executarFerramenta(ctx.userId, pedido.name, pedido.input);
        if (r.ok && r.evento) ctx.emitir(r.evento);
        resultados.push(r.ok
          ? { type: "tool_result", tool_use_id: pedido.id, content: JSON.stringify(r.resultado) }
          : { type: "tool_result", tool_use_id: pedido.id, content: r.erro, is_error: true });
      }
      // Todos os resultados numa só mensagem (o modelo pode pedir várias consultas de uma vez)
      mensagens.push({ role: "user", content: resultados });
    }
    throw new ErroAssistente("A pergunta precisou de consultas demais. Tente perguntar de um jeito mais específico.");
  } catch (erro) {
    if (erro instanceof Anthropic.APIError) throw new ErroAssistente(mensagemDoErroClaude(erro));
    throw erro;
  }
}

/** Pedido mínimo para conferir se a chave e o modelo funcionam (botão "Testar chave") */
export async function testarChaveClaude(chave: string, modelo: string): Promise<void> {
  try {
    const client = new Anthropic({ apiKey: chave });
    await client.messages.create({
      model: modelo,
      max_tokens: 256,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Responda apenas: ok" }],
    });
  } catch (erro) {
    if (erro instanceof Anthropic.APIError) throw new ErroAssistente(mensagemDoErroClaude(erro));
    throw erro;
  }
}

function mensagemDoErroClaude(erro: InstanceType<typeof Anthropic.APIError>): string {
  if (erro instanceof Anthropic.AuthenticationError) return "A Anthropic recusou a chave. Confira a chave em Ajustes > Assistente.";
  if (erro instanceof Anthropic.PermissionDeniedError) return "A chave não tem permissão para este modelo. Confira a conta no Console da Anthropic.";
  if (erro instanceof Anthropic.RateLimitError) return "A Anthropic recusou por limite de uso da sua chave. Espere um pouco e tente de novo.";
  if (erro instanceof Anthropic.NotFoundError) return "O modelo escolhido não está disponível para a sua chave. Tente outro em Ajustes > Assistente.";
  if (erro instanceof Anthropic.BadRequestError && /credit balance/i.test(erro.message)) {
    return "A conta da Anthropic está sem créditos. Compre créditos no Console da Anthropic (console.anthropic.com).";
  }
  if (erro.status !== undefined && erro.status >= 500) return "O serviço da Anthropic está instável no momento. Tente de novo em instantes.";
  return `A Anthropic recusou o pedido (erro ${erro.status ?? "desconhecido"}).`;
}

/** Resposta curta em JSON, no formato do esquema (sugestão de categoria) */
export async function jsonComClaude(chave: string, modelo: string, instrucoes: string, texto: string, esquema: { [chave: string]: unknown }): Promise<unknown> {
  try {
    const client = new Anthropic({ apiKey: chave });
    const msg = await client.beta.messages.create({
      model: modelo,
      max_tokens: 1024,
      system: instrucoes,
      messages: [{ role: "user", content: texto }],
      output_config: { effort: "low", format: { type: "json_schema", schema: esquema } },
      ...(COM_FALLBACK.has(modelo) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    if (msg.stop_reason === "refusal") return null;
    const bloco = msg.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text");
    return bloco ? JSON.parse(bloco.text) : null;
  } catch (erro) {
    if (erro instanceof Anthropic.APIError) throw new ErroAssistente(mensagemDoErroClaude(erro));
    throw erro;
  }
}
