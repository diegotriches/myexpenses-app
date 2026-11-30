"use client";

import { useQuery } from "@tanstack/react-query";
import { assistenteService } from "@/services/assistenteService";
import { useValorAtrasado } from "@/hooks/useValorAtrasado";
import { MIN_CARACTERES_SUGESTAO, normalizarTexto } from "@/utils/sugestaoCategoria";

/**
 * Sugestão de categoria para a descrição digitada. Espera a pessoa parar de digitar
 * (700 ms) e guarda o resultado por descrição: digitar de novo o mesmo texto não
 * chama o servidor (nem a IA) outra vez.
 */
export function useSugestaoCategoria(p: {
  descricao: string;
  tipo: "entrada" | "saida";
  estabelecimentoId: string;
  ativo: boolean;
}) {
  const descricao = useValorAtrasado(p.descricao.trim(), 700);
  const chave = normalizarTexto(descricao);
  return useQuery({
    queryKey: ["sugestao-categoria", p.tipo, chave, p.estabelecimentoId || null],
    queryFn: () => assistenteService.sugerirCategoria({ descricao, tipo: p.tipo, estabelecimentoId: p.estabelecimentoId || null }),
    enabled: p.ativo && chave.length >= MIN_CARACTERES_SUGESTAO,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
}
