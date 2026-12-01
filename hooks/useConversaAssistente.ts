"use client";

import { useCallback, useRef, useState } from "react";
import { assistenteService } from "@/services/assistenteService";
import { ErroApi, mensagemDoErro } from "@/services/http";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import {
  deveAvisarUso, MAX_MENSAGENS_CONVERSA, somarPergunta, type ContagemDiaria, type MensagemConversa,
} from "@/utils/assistenteIa";
import { notaDaProposta, type EstadoProposta, type PropostaMovimentacao } from "@/utils/propostaMovimentacao";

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
  /** Movimentações que o assistente já preparou nesta resposta */
  propostas: PropostaMovimentacao[];
}

/** Mensagem como a tela guarda: a do assistente pode trazer movimentações para confirmar */
export interface MensagemTela extends MensagemConversa {
  propostas?: PropostaMovimentacao[];
}

export interface SituacaoProposta {
  estado: EstadoProposta;
  /** Recusa da API ao confirmar (saldo, limite, fatura paga...) */
  erro?: string;
}

/** Texto que vai ao servidor: cada proposta ganha uma nota com o que o usuário fez no cartão */
function paraServidor(mensagens: MensagemTela[], situacoes: Record<string, SituacaoProposta>): MensagemConversa[] {
  return mensagens.map((m) => {
    if (!m.propostas?.length) return { papel: m.papel, texto: m.texto };
    const notas = m.propostas.map((p) => notaDaProposta(p, situacoes[p.id]?.estado ?? "pendente"));
    return { papel: m.papel, texto: [m.texto, ...notas].join("\n\n") };
  });
}

const TEXTO_SO_PROPOSTA = "Preparei o lançamento abaixo para você conferir.";

/**
 * Conversa com o assistente: a conversa fica só na tela (não é salva). A resposta
 * chega aos poucos; dá para parar. Se der erro, a pergunta volta para o campo.
 * Movimentações propostas pelo assistente ficam na mensagem, com a situação de
 * cada uma (pendente, confirmada, cancelada, levada ao formulário).
 */
export function useConversaAssistente() {
  const [conversa, setConversa] = useState<MensagemTela[]>([]);
  const [situacoes, setSituacoes] = useState<Record<string, SituacaoProposta>>({});
  const [emAndamento, setEmAndamento] = useState<RespostaEmAndamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoUso, setAvisoUso] = useState<number | null>(null);
  const controle = useRef<AbortController | null>(null);

  /** Devolve o texto da pergunta quando ela falhou, para a tela repor no campo */
  const enviar = useCallback(async (pergunta: string): Promise<string | null> => {
    const texto = pergunta.trim();
    if (!texto || controle.current) return null;

    const nova: MensagemTela[] = [...conversa, { papel: "usuario", texto }];
    setConversa(nova);
    setErro(null);
    setEmAndamento({ texto: "", consulta: null, propostas: [] });
    const qtd = registrarPergunta();
    setAvisoUso(deveAvisarUso(qtd) ? qtd : null);

    const ctrl = new AbortController();
    controle.current = ctrl;
    let resposta = "";
    let propostas: PropostaMovimentacao[] = [];
    let erroDoServidor: string | null = null;
    try {
      await assistenteService.perguntar(paraServidor(nova, situacoes).slice(-MAX_MENSAGENS_CONVERSA), (e) => {
        if (e.tipo === "texto") {
          resposta += e.texto;
          setEmAndamento({ texto: resposta, consulta: null, propostas });
        } else if (e.tipo === "consulta") {
          setEmAndamento({ texto: resposta, consulta: e.rotulo, propostas });
        } else if (e.tipo === "proposta") {
          propostas = [...propostas, e.proposta];
          setEmAndamento({ texto: resposta, consulta: null, propostas });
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

    const comPropostas = propostas.length ? { propostas } : {};
    if (ctrl.signal.aborted) {
      // Parou no meio: guarda o que já tinha chegado
      setConversa([...nova, {
        papel: "assistente",
        texto: resposta ? `${resposta}\n\n_(resposta interrompida)_` : "_(resposta interrompida)_",
        ...comPropostas,
      }]);
      return null;
    }
    if (erroDoServidor) {
      setErro(erroDoServidor);
      setConversa(conversa); // a pergunta sai da conversa e volta para o campo
      return texto;
    }
    setConversa([...nova, {
      papel: "assistente",
      texto: resposta || (propostas.length ? TEXTO_SO_PROPOSTA : "_(sem resposta)_"),
      ...comPropostas,
    }]);
    return null;
  }, [conversa, situacoes]);

  const marcarProposta = useCallback((id: string, situacao: SituacaoProposta) => {
    setSituacoes((atual) => ({ ...atual, [id]: situacao }));
  }, []);

  const parar = useCallback(() => controle.current?.abort(), []);

  const limpar = useCallback(() => {
    controle.current?.abort();
    setConversa([]);
    setSituacoes({});
    setErro(null);
    setAvisoUso(null);
  }, []);

  return {
    conversa, situacoes, emAndamento, erro, avisoUso, enviar, parar, limpar, marcarProposta,
    respondendo: emAndamento !== null,
  };
}
