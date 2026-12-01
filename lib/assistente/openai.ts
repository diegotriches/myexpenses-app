// lib/assistente/openai.ts
//
// Adaptador do GPT (OpenAI), pela biblioteca oficial `openai`, com a API Responses
// (`client.responses.stream`). Laço: o modelo devolve itens `function_call`, o
// servidor executa e responde com `function_call_output`, até o modelo responder
// em texto. `store: false`: a OpenAI não guarda a conversa; por isso o raciocínio
// volta cifrado (`reasoning.encrypted_content`) junto com a saída de cada rodada.

import OpenAI from "openai";
import { toResponseInputItems } from "openai/lib/responses/ResponseInputItems";
import { executarFerramenta, FERRAMENTAS, rotuloDaFerramenta } from "@/lib/assistente/ferramentas";
import { ErroAssistente, MAX_RODADAS, type ContextoResposta, type UsoTokens } from "@/lib/assistente/tipos";

const FERRAMENTAS_GPT: OpenAI.Responses.Tool[] = FERRAMENTAS.map((f) => ({
  type: "function",
  name: f.name,
  description: f.description,
  parameters: f.parameters,
  // Os parâmetros têm campos opcionais: modo estrito exigiria todos obrigatórios.
  // executarFerramenta valida a entrada com Zod
  strict: false,
}));

export async function responderComGpt(ctx: ContextoResposta): Promise<UsoTokens> {
  const client = new OpenAI({ apiKey: ctx.chave });
  const entrada: OpenAI.Responses.ResponseInputItem[] = ctx.conversa.map((m) => ({
    role: m.papel === "usuario" ? "user" : "assistant",
    content: m.texto,
  }));
  const uso: UsoTokens = { entrada: 0, saida: 0 };

  try {
    for (let rodada = 1; rodada <= MAX_RODADAS; rodada++) {
      const stream = client.responses.stream(
        {
          model: ctx.modelo,
          instructions: ctx.instrucoes,
          input: entrada,
          tools: FERRAMENTAS_GPT,
          store: false,
          include: ["reasoning.encrypted_content"],
        },
        { signal: ctx.sinal },
      );
      for await (const evento of stream) {
        if (evento.type === "response.output_text.delta") ctx.emitir({ tipo: "texto", texto: evento.delta });
      }
      const resposta = await stream.finalResponse();
      uso.entrada += resposta.usage?.input_tokens ?? 0;
      uso.saida += resposta.usage?.output_tokens ?? 0;

      const pedidos = resposta.output.flatMap((i) => (i.type === "function_call" ? [i] : []));
      if (pedidos.length === 0) {
        if (resposta.status === "incomplete") throw new ErroAssistente("A resposta do GPT ficou incompleta. Tente uma pergunta mais específica.");
        return uso;
      }

      // A saída da rodada (raciocínio cifrado e pedidos) volta inteira, seguida dos resultados
      entrada.push(...toResponseInputItems(resposta.output));
      for (const pedido of pedidos) {
        ctx.emitir({ tipo: "consulta", rotulo: rotuloDaFerramenta(pedido.name) });
        let argumentos: unknown = {};
        try { argumentos = pedido.arguments ? JSON.parse(pedido.arguments) : {}; } catch { argumentos = null; }
        const r = argumentos === null
          ? { ok: false as const, erro: "argumentos em JSON inválido" }
          : await executarFerramenta(ctx.userId, pedido.name, argumentos);
        if (r.ok && r.evento) ctx.emitir(r.evento);
        entrada.push({
          type: "function_call_output",
          call_id: pedido.call_id,
          output: r.ok ? JSON.stringify(r.resultado) : JSON.stringify({ erro: r.erro }),
        });
      }
    }
    throw new ErroAssistente("A pergunta precisou de consultas demais. Tente perguntar de um jeito mais específico.");
  } catch (erro) {
    if (erro instanceof OpenAI.APIError) throw new ErroAssistente(mensagemDoErroGpt(erro));
    throw erro;
  }
}

/** Pedido mínimo para conferir se a chave e o modelo funcionam (botão "Testar chave") */
export async function testarChaveGpt(chave: string, modelo: string): Promise<void> {
  try {
    const client = new OpenAI({ apiKey: chave });
    await client.responses.create({ model: modelo, input: "Responda apenas: ok", store: false });
  } catch (erro) {
    if (erro instanceof OpenAI.APIError) throw new ErroAssistente(mensagemDoErroGpt(erro));
    throw erro;
  }
}

function mensagemDoErroGpt(erro: InstanceType<typeof OpenAI.APIError>): string {
  if (erro instanceof OpenAI.AuthenticationError) return "A OpenAI recusou a chave. Confira a chave em Ajustes > Assistente.";
  if (erro instanceof OpenAI.PermissionDeniedError) return "A chave não tem permissão para este modelo. Confira a conta na plataforma da OpenAI.";
  if (erro instanceof OpenAI.RateLimitError) {
    return /quota/i.test(erro.message)
      ? "A conta da OpenAI está sem créditos ou atingiu o limite de gastos. Confira em platform.openai.com."
      : "A OpenAI recusou por limite de uso da sua chave. Espere um pouco e tente de novo.";
  }
  if (erro instanceof OpenAI.NotFoundError) return "O modelo escolhido não está disponível para a sua chave. Tente outro em Ajustes > Assistente.";
  if (erro.status !== undefined && erro.status >= 500) return "O serviço da OpenAI está instável no momento. Tente de novo em instantes.";
  return `A OpenAI recusou o pedido (erro ${erro.status ?? "desconhecido"}).`;
}

/** Resposta curta em JSON, no formato do esquema (sugestão de categoria) */
export async function jsonComGpt(chave: string, modelo: string, instrucoes: string, texto: string, esquema: { [chave: string]: unknown }): Promise<unknown> {
  try {
    const client = new OpenAI({ apiKey: chave });
    const r = await client.responses.create({
      model: modelo,
      instructions: instrucoes,
      input: texto,
      store: false,
      text: { format: { type: "json_schema", name: "sugestao", schema: esquema, strict: true } },
    });
    return r.output_text ? JSON.parse(r.output_text) : null;
  } catch (erro) {
    if (erro instanceof OpenAI.APIError) throw new ErroAssistente(mensagemDoErroGpt(erro));
    throw erro;
  }
}
