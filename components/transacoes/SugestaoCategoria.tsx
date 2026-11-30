"use client";

import { useState } from "react";
import { History, Sparkles, X } from "lucide-react";
import { useSugestaoCategoria } from "@/hooks/useSugestaoCategoria";
import { useEstabelecimentos } from "@/hooks/useEstabelecimentos";

interface Props {
  descricao: string;
  tipo: "entrada" | "saida";
  categoria: string;
  estabelecimentoId: string;
  onUsar: (categoria: string, estabelecimentoId: string | null) => void;
}

/**
 * Sugestão de categoria (e estabelecimento) pela descrição: do histórico do
 * usuário ou, se ele configurou o assistente, da IA. Só aparece com a categoria
 * vazia e nunca preenche sozinha: o usuário clica em "Usar" (ou dispensa).
 */
export default function SugestaoCategoria({ descricao, tipo, categoria, estabelecimentoId, onUsar }: Props) {
  const { data } = useSugestaoCategoria({ descricao, tipo, estabelecimentoId, ativo: !categoria });
  const { data: estabelecimentos = [] } = useEstabelecimentos();
  // Sugestão dispensada: some até a descrição mudar para outra sugestão
  const [dispensada, setDispensada] = useState<string | null>(null);

  const sugestao = data?.sugestao;
  if (categoria || !sugestao || descricao.trim().length === 0) return null;
  const chave = `${sugestao.categoria}|${sugestao.estabelecimentoId ?? ""}`;
  if (dispensada === chave) return null;

  // O estabelecimento só entra se o campo ainda estiver vazio
  const estab = !estabelecimentoId && sugestao.estabelecimentoId
    ? estabelecimentos.find((e) => e.id === sugestao.estabelecimentoId)
    : undefined;
  const daIa = sugestao.origem === "ia";

  return (
    <div
      className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm motion-safe:animate-conteudo-in dark:border-violet-900 dark:bg-violet-950/30"
      role="status"
      title={daIa ? "Sugestão do assistente" : "Sugestão pelo seu histórico (como da última vez)"}
    >
      {daIa
        ? <Sparkles className="h-4 w-4 flex-shrink-0 text-violet-600 dark:text-violet-300" aria-label="Sugestão do assistente" />
        : <History className="h-4 w-4 flex-shrink-0 text-violet-600 dark:text-violet-300" aria-label="Sugestão pelo histórico" />}
      <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-300">
        Sugestão: <strong className="font-semibold text-gray-900 dark:text-white">{sugestao.categoria}</strong>
        {estab && <> · {estab.nome}</>}
        <span className="ml-1 hidden text-xs text-gray-500 dark:text-gray-400 sm:inline">({daIa ? "assistente" : "como da última vez"})</span>
      </span>
      <button
        type="button"
        onClick={() => onUsar(sugestao.categoria, estab ? estab.id : null)}
        className="flex-shrink-0 rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800"
      >
        Usar
      </button>
      <button
        type="button"
        onClick={() => setDispensada(chave)}
        className="flex-shrink-0 rounded p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
        aria-label="Dispensar sugestão"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
