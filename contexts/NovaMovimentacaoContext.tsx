"use client";

// Formulário de movimentação nova que abre de qualquer tela, já preenchido com um
// rascunho (ex.: proposta do assistente com IA levada ao formulário completo).
// Só cria: a edição continua na página de Movimentações. O modal só é montado na
// primeira vez que alguém o abre (ele busca contas, cartões e categorias).
// Quem abre pode passar `aoTerminar` para saber se o formulário foi salvo ou
// fechado sem salvar (o cartão de proposta do assistente volta a ficar pendente).

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import FormMovimentacaoModal from "@/components/transacoes/FormMovimentacaoModal";
import { useCriarTransacao } from "@/hooks/useTransacoes";
import { useCriarRecorrencia } from "@/hooks/useRecorrencias";
import { ehAtualizacaoTransacao, type DadosSalvarTransacao } from "@/types/transacao";
import type { CreateRecorrenciaDTO } from "@/types/recorrencia";
import type { RascunhoMovimentacao } from "@/utils/propostaMovimentacao";

export type FimFormulario = "salva" | "fechada";

interface NovaMovimentacaoContextValue {
  abrirNovaMovimentacao: (rascunho?: RascunhoMovimentacao, aoTerminar?: (fim: FimFormulario) => void) => void;
}

const NovaMovimentacaoContext = createContext<NovaMovimentacaoContextValue | null>(null);

export function NovaMovimentacaoProvider({ children }: { children: ReactNode }) {
  const criarTransacao = useCriarTransacao();
  const criarRecorrencia = useCriarRecorrencia();
  const [montado, setMontado] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<RascunhoMovimentacao | null>(null);
  const aoTerminarRef = useRef<((fim: FimFormulario) => void) | null>(null);
  const salvouRef = useRef(false);

  const abrirNovaMovimentacao = useCallback((novo?: RascunhoMovimentacao, aoTerminar?: (fim: FimFormulario) => void) => {
    aoTerminarRef.current?.("fechada"); // outro pedido de abertura encerra o anterior
    aoTerminarRef.current = aoTerminar ?? null;
    salvouRef.current = false;
    setRascunho(novo ?? null);
    setMontado(true);
    setAberto(true);
  }, []);

  // O formulário fecha sozinho depois de salvar; erro sobe para ele mostrar no campo
  const salvar = useCallback(async (dados: DadosSalvarTransacao) => {
    if (ehAtualizacaoTransacao(dados)) throw new Error("Este formulário só cria movimentações");
    await criarTransacao.mutateAsync(dados);
    salvouRef.current = true;
  }, [criarTransacao]);

  const salvarRecorrencia = useCallback(async (dados: CreateRecorrenciaDTO) => {
    await criarRecorrencia.mutateAsync(dados);
    salvouRef.current = true;
  }, [criarRecorrencia]);

  // O formulário fecha depois de salvar ou quando o usuário cancela
  const mudarAberto = useCallback((valor: boolean) => {
    setAberto(valor);
    if (valor) return;
    const aoTerminar = aoTerminarRef.current;
    aoTerminarRef.current = null;
    aoTerminar?.(salvouRef.current ? "salva" : "fechada");
  }, []);

  const valor = useMemo(() => ({ abrirNovaMovimentacao }), [abrirNovaMovimentacao]);

  return (
    <NovaMovimentacaoContext.Provider value={valor}>
      {children}
      {montado && (
        <FormMovimentacaoModal
          open={aberto}
          onOpenChange={mudarAberto}
          transacaoEdicao={null}
          rascunho={rascunho}
          salvar={salvar}
          salvarRecorrencia={salvarRecorrencia}
          loading={criarTransacao.isPending || criarRecorrencia.isPending}
        />
      )}
    </NovaMovimentacaoContext.Provider>
  );
}

export function useNovaMovimentacao() {
  const ctx = useContext(NovaMovimentacaoContext);
  if (!ctx) throw new Error("useNovaMovimentacao precisa estar dentro de NovaMovimentacaoProvider");
  return ctx;
}
