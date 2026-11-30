"use client";

import { useCallback, useRef, useState } from "react";
import { assistenteService } from "@/services/assistenteService";
import { ErroApi, mensagemDoErro } from "@/services/http";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import {
  deveAvisarUso, MAX_MENSAGENS_CONVERSA, somarPergunta, type ContagemDiaria, type MensagemConversa,
} from "@/utils/assistenteIa";

const CHAVE_CONTAGEM = "assistente-perguntas-dia";

/** Contagem de perguntas do dia, só neste aparelho (é um lembrete, não um limite) */
function registrarPergunta(): number {
  try {
    const salvo = localStorage.getItem(CHAVE_CONTAGEM);
    const registro = salvo ? (JSON.parse(salvo) as ContagemDiaria) : null;
    const novo = somarPergunta(registro, hojeBrt());
    localStorage.setItem(CHAVE_CONTAGEM, JSON.stringify(novo));
    return novo.qtd;
  } catch {
    return 0; // sem armazenamento (janela anônima etc.): sem aviso
  }
}

export interface RespostaEmAndamento {
  texto: string;
  /** O que o servidor está consultando agora ("Consultando faturas"), se estiver */
  consulta: string | null;
}

/**
 * Conversa com o assistente: a conversa fica só na tela (não é salva). A resposta
 * chega aos poucos; dá para parar. Se der erro, a pergunta volta para o campo.
 */
export function useConversaAssistente() {
  const [conversa, setConversa] = useState<MensagemConversa[]>([]);
  const [emAndamento, setEmAndamento] = useState<RespostaEmAndamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoUso, setAvisoUso] = useState<number | null>(null);
  const controle = useRef<AbortController | null>(null);

  /** Devolve o texto da pergunta quando ela falhou, para a tela repor no campo */
  const enviar = useCallback(async (pergunta: string): Promise<string | null> => {
    const texto = pergunta.trim();
    if (!texto || controle.current) return null;

    const nova: MensagemConversa[] = [...conversa, { papel: "usuario", texto }];
    setConversa(nova);
    setErro(null);
    setEmAndamento({ texto: "", consulta: null });
    const qtd = registrarPergunta();
    setAvisoUso(deveAvisarUso(qtd) ? qtd : null);

    const ctrl = new AbortController();
    controle.current = ctrl;
    let resposta = "";
    let erroDoServidor: string | null = null;
    try {
      await assistenteService.perguntar(nova.slice(-MAX_MENSAGENS_CONVERSA), (e) => {
        if (e.tipo === "texto") {
          resposta += e.texto;
          setEmAndamento({ texto: resposta, consulta: null });
        } else if (e.tipo === "consulta") {
          setEmAndamento({ texto: resposta, consulta: e.rotulo });
        } else if (e.tipo === "erro") {
          erroDoServidor = e.mensagem;
        }
      }, ctrl.signal);
    } catch (falha) {
      if (!ctrl.signal.aborted) {
        erroDoServidor = falha instanceof ErroApi ? falha.message : mensagemDoErro(falha, "Sem conexão com o servidor. Tente de novo.");
      }
    } finally {
      controle.current = null;
      setEmAndamento(null);
    }

    if (ctrl.signal.aborted) {
      // Parou no meio: guarda o que já tinha chegado
      setConversa([...nova, { papel: "assistente", texto: resposta ? `${resposta}\n\n_(resposta interrompida)_` : "_(resposta interrompida)_" }]);
      return null;
    }
    if (erroDoServidor) {
      setErro(erroDoServidor);
      setConversa(conversa); // a pergunta sai da conversa e volta para o campo
      return texto;
    }
    setConversa([...nova, { papel: "assistente", texto: resposta || "_(sem resposta)_" }]);
    return null;
  }, [conversa]);

  const parar = useCallback(() => controle.current?.abort(), []);

  const limpar = useCallback(() => {
    controle.current?.abort();
    setConversa([]);
    setErro(null);
    setAvisoUso(null);
  }, []);

  return { conversa, emAndamento, erro, avisoUso, enviar, parar, limpar, respondendo: emAndamento !== null };
}
