// lib/assistente/gemini.ts
//
// Adaptador do Gemini (Google), pela biblioteca oficial @google/genai, no modo chat
// (`ai.chats.create`): o histórico entra no chat, a pergunta vai com
// `sendMessageStream`, e os pedidos de função (`functionCalls`) voltam como
// `functionResponse` até o modelo responder em texto.

import { ApiError, GoogleGenAI, type Content, type FunctionCall, type Part } from "@google/genai";
import { executarFerramenta, FERRAMENTAS, rotuloDaFerramenta } from "@/lib/assistente/ferramentas";
import { ErroAssistente, MAX_RODADAS, type ContextoResposta, type UsoTokens } from "@/lib/assistente/tipos";

export async function responderComGemini(ctx: ContextoResposta): Promise<UsoTokens> {
  const ai = new GoogleGenAI({ apiKey: ctx.chave });

  // Tudo menos a última mensagem (a pergunta) vira o histórico do chat
  const anteriores = ctx.conversa.slice(0, -1);
  const pergunta = ctx.conversa[ctx.conversa.length - 1]?.texto ?? "";
  const historico: Content[] = anteriores.map((m) => ({
    role: m.papel === "usuario" ? "user" : "model",
    parts: [{ text: m.texto }],
  }));

  const chat = ai.chats.create({
    model: ctx.modelo,
    history: historico,
    config: {
      systemInstruction: ctx.instrucoes,
      tools: [{
        functionDeclarations: FERRAMENTAS.map((f) => ({ name: f.name, description: f.description, parametersJsonSchema: f.parameters })),
      }],
      abortSignal: ctx.sinal,
    },
  });

  const uso: UsoTokens = { entrada: 0, saida: 0 };
  let mensagem: string | Part[] = pergunta;

  try {
    for (let rodada = 1; rodada <= MAX_RODADAS; rodada++) {
      const stream = await chat.sendMessageStream({ message: mensagem });
      const pedidos: FunctionCall[] = [];
      let ultimoUso: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } | undefined;

      for await (const pedaco of stream) {
        // Lê as partes de texto direto (o atalho `pedaco.text` avisa no console quando
        // o pedaço também traz pedido de função); raciocínio interno não vai para a tela
        for (const parte of pedaco.candidates?.[0]?.content?.parts ?? []) {
          if (parte.text && !parte.thought) ctx.emitir({ tipo: "texto", texto: parte.text });
        }
        if (pedaco.functionCalls) pedidos.push(...pedaco.functionCalls);
        if (pedaco.usageMetadata) ultimoUso = pedaco.usageMetadata;
      }
      uso.entrada += ultimoUso?.promptTokenCount ?? 0;
      uso.saida += (ultimoUso?.candidatesTokenCount ?? 0) + (ultimoUso?.thoughtsTokenCount ?? 0);

      if (pedidos.length === 0) return uso; // respondeu em texto

      const respostas: Part[] = [];
      for (const pedido of pedidos) {
        const nome = pedido.name ?? "";
        ctx.emitir({ tipo: "consulta", rotulo: rotuloDaFerramenta(nome) });
        const r = await executarFerramenta(ctx.userId, nome, pedido.args ?? {});
        if (r.ok && r.evento) ctx.emitir(r.evento);
        respostas.push({
          functionResponse: { id: pedido.id, name: nome, response: r.ok ? { resultado: r.resultado } : { erro: r.erro } },
        });
      }
      mensagem = respostas;
    }
    throw new ErroAssistente("A pergunta precisou de consultas demais. Tente perguntar de um jeito mais específico.");
  } catch (erro) {
    if (erro instanceof ApiError) throw new ErroAssistente(mensagemDoErroGemini(erro));
    throw erro;
  }
}

/** Pedido mínimo para conferir se a chave e o modelo funcionam (botão "Testar chave") */
export async function testarChaveGemini(chave: string, modelo: string): Promise<void> {
  try {
    const ai = new GoogleGenAI({ apiKey: chave });
    await ai.models.generateContent({ model: modelo, contents: "Responda apenas: ok", config: { maxOutputTokens: 20 } });
  } catch (erro) {
    if (erro instanceof ApiError) throw new ErroAssistente(mensagemDoErroGemini(erro));
    throw erro;
  }
}

function mensagemDoErroGemini(erro: ApiError): string {
  if (erro.status === 429) {
    return "O Google recusou por limite de uso da sua chave (na camada gratuita há limite por minuto e por dia; o diário zera à meia-noite do horário do Pacífico). Espere um pouco e tente de novo.";
  }
  if (erro.status === 401 || erro.status === 403) return "O Google recusou a chave. Confira a chave em Ajustes > Assistente.";
  if (erro.status === 400 && /api key/i.test(erro.message)) return "A chave do Google não é válida. Confira em Ajustes > Assistente.";
  if (erro.status === 404 || erro.status === 400) return "O Google recusou o pedido (o modelo escolhido pode não estar disponível para a sua chave). Tente outro modelo em Ajustes > Assistente.";
  if (erro.status >= 500) return "O serviço do Google está instável no momento. Tente de novo em instantes.";
  return `O Google recusou o pedido (erro ${erro.status}).`;
}

/** Resposta curta em JSON, no formato do esquema (sugestão de categoria) */
export async function jsonComGemini(chave: string, modelo: string, instrucoes: string, texto: string, esquema: object): Promise<unknown> {
  try {
    const ai = new GoogleGenAI({ apiKey: chave });
    const r = await ai.models.generateContent({
      model: modelo,
      contents: texto,
      config: { systemInstruction: instrucoes, responseMimeType: "application/json", responseJsonSchema: esquema, maxOutputTokens: 512 },
    });
    return JSON.parse(r.text ?? "null");
  } catch (erro) {
    if (erro instanceof ApiError) throw new ErroAssistente(mensagemDoErroGemini(erro));
    throw erro;
  }
}
