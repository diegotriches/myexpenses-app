"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assistenteService } from "@/services/assistenteService";
import { useToast } from "@/hooks/use-toast";
import { mensagemDoErro } from "@/services/http";
import type { ConfigAssistentePublica, ProvedorIa } from "@/utils/assistenteIa";

const CHAVE_CONFIG = ["assistente-config"] as const;

export function useConfigAssistente() {
  return useQuery({
    queryKey: ["assistente-config"],
    queryFn: () => assistenteService.obterConfig(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSalvarConfigAssistente() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (dados: { provedor: ProvedorIa; modelo: string; chave?: string }) => assistenteService.salvarConfig(dados),
    onSuccess: (config: ConfigAssistentePublica) => {
      queryClient.setQueryData(CHAVE_CONFIG, config);
      toast({ title: "Assistente configurado", description: "Use \"Testar chave\" para conferir se ela funciona." });
    },
    onError: (erro) => {
      toast({ title: "Erro ao salvar", description: mensagemDoErro(erro, "Sem conexão. Tente de novo."), variant: "destructive" });
    },
  });
}

export function useRemoverConfigAssistente() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: () => assistenteService.removerConfig(),
    onSuccess: (config) => {
      queryClient.setQueryData(CHAVE_CONFIG, config);
      toast({ title: "Chave removida", description: "O assistente fica desligado até você cadastrar uma chave de novo." });
    },
    onError: (erro) => {
      toast({ title: "Erro ao remover", description: mensagemDoErro(erro, "Sem conexão. Tente de novo."), variant: "destructive" });
    },
  });
}

export function useTestarChaveAssistente() {
  const { toast } = useToast();
  return useMutation({
    mutationFn: () => assistenteService.testarChave(),
    onSuccess: () => toast({ title: "A chave funciona", description: "O assistente já pode responder." }),
    onError: (erro) => {
      toast({ title: "A chave não funcionou", description: mensagemDoErro(erro, "Sem conexão. Tente de novo."), variant: "destructive" });
    },
  });
}
