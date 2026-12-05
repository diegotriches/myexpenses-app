"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { planejamentoService, type DadosItemPlanejado, type DadosMeta } from "@/services/planejamentoService";
import { useToast } from "@/hooks/use-toast";
import { mensagemDoErro } from "@/services/http";
import type { Sentido, SimulacaoCompra } from "@/utils/planejamento";

/**
 * Projeção dos próximos meses. Recalculada sempre que a página abre: depende de saldo,
 * faturas, recorrências e transações, que mudam em outras telas.
 */
export function usePlanejamento() {
  return useQuery({
    queryKey: ["planejamento"],
    queryFn: () => planejamentoService.obter(),
    staleTime: 0,
    refetchOnMount: "always",
  });
}

function useMutacaoItem<V>(fn: (v: V) => Promise<unknown>, sucesso: string, falha: string) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["planejamento"] });
      if (sucesso) toast({ title: sucesso });
    },
    onError: (erro) => {
      toast({ title: falha, description: mensagemDoErro(erro, "Sem conexão com o servidor. Tente de novo."), variant: "destructive" });
    },
  });
}

export function useCriarItemPlanejado() {
  return useMutacaoItem(
    (dados: DadosItemPlanejado & { repetirMeses: number }) => planejamentoService.criarItem(dados),
    "Item planejado salvo",
    "Erro ao salvar o item planejado",
  );
}

export function useEditarItemPlanejado() {
  return useMutacaoItem(
    ({ id, dados }: { id: string; dados: DadosItemPlanejado }) => planejamentoService.editarItem(id, dados),
    "Item planejado atualizado",
    "Erro ao atualizar o item planejado",
  );
}

export function useMarcarItemRealizado() {
  return useMutacaoItem(
    ({ id, realizado }: { id: string; realizado: boolean }) => planejamentoService.marcarRealizado(id, realizado),
    "",
    "Erro ao atualizar o item planejado",
  );
}

export function useExcluirItemPlanejado() {
  return useMutacaoItem(
    ({ id, proximos }: { id: string; proximos: boolean }) => planejamentoService.excluirItem(id, proximos),
    "Item planejado excluído",
    "Erro ao excluir o item planejado",
  );
}

export function useDefinirOrcamento() {
  return useMutacaoItem(
    (dados: { categoria: string; valor: number; valoresMes?: Record<string, number> }) => planejamentoService.definirOrcamento(dados),
    "Orçamento salvo",
    "Erro ao salvar o orçamento",
  );
}

export function useRemoverOrcamento() {
  return useMutacaoItem(
    (categoria: string) => planejamentoService.removerOrcamento(categoria),
    "Orçamento removido",
    "Erro ao remover o orçamento",
  );
}

/** Projeção com uma compra simulada: não grava nem invalida nada */
export function useSimularCompra() {
  const { toast } = useToast();
  return useMutation({
    mutationFn: (simulacao: SimulacaoCompra) => planejamentoService.simular(simulacao),
    onError: (erro) => {
      toast({ title: "Erro ao simular a compra", description: mensagemDoErro(erro, "Sem conexão com o servidor. Tente de novo."), variant: "destructive" });
    },
  });
}

export function useSalvarSimulacao() {
  return useMutacaoItem(
    (dados: { descricao: string; tipo: Sentido; categoria: string | null; parcelas: { mes: string; valor: number }[] }) => planejamentoService.criarItensEmLote(dados),
    "Simulação salva no planejamento",
    "Erro ao salvar no planejamento",
  );
}

export function useAjustarEstimativa() {
  return useMutacaoItem(
    (dados: { categoria: string; sentido: Sentido; incluir: boolean }) => planejamentoService.ajustarEstimativa(dados),
    "",
    "Erro ao ajustar a estimativa",
  );
}

/** Cria (sem id) ou edita (com id) uma meta de economia */
export function useSalvarMeta() {
  return useMutacaoItem(
    ({ id, dados }: { id?: string; dados: DadosMeta }) => (id ? planejamentoService.editarMeta(id, dados) : planejamentoService.criarMeta(dados)),
    "Meta salva",
    "Erro ao salvar a meta",
  );
}

export function useExcluirMeta() {
  return useMutacaoItem((id: string) => planejamentoService.excluirMeta(id), "Meta excluída", "Erro ao excluir a meta");
}
