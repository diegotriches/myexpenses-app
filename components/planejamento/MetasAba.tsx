"use client";

import { Edit, MoreVertical, PiggyBank, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useContas } from "@/hooks/useContas";
import { useAplicacoes } from "@/hooks/useAplicacoes";
import { useMoeda } from "@/hooks/useMoeda";
import { rotuloMes, type SituacaoMeta, type StatusMeta } from "@/utils/planejamento";
import { nomeCompletoAplicacao } from "@/utils/tipoAplicacao";
import { cn } from "@/lib/utils";

interface Props {
  metas: SituacaoMeta[];
  /** Saldo das contas das metas, tirado do saldo da projeção */
  reservado: number;
  onNova: () => void;
  onEditar: (m: SituacaoMeta) => void;
  onExcluir: (m: SituacaoMeta) => void;
}

const ESTILO: Record<StatusMeta, { barra: string; selo: string; rotulo: string }> = {
  atingida: { barra: "bg-emerald-500", selo: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", rotulo: "Atingida" },
  no_caminho: { barra: "bg-blue-500", selo: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300", rotulo: "No caminho" },
  apertado: { barra: "bg-amber-500", selo: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300", rotulo: "Não cabe" },
  vencida: { barra: "bg-red-500", selo: "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300", rotulo: "Prazo passou" },
};

/** Metas de economia: progresso pelo saldo real das contas e aplicações de cada uma */
export default function MetasAba({ metas, reservado, onNova, onEditar, onExcluir }: Props) {
  const fmt = useMoeda();
  const { data: contas = [] } = useContas();
  const { data: aplicacoes = [] } = useAplicacoes();
  const nomeConta = new Map(contas.map((c) => [c.id, c.nome]));
  const nomeAplicacao = new Map(aplicacoes.map((a) => [a.id, nomeCompletoAplicacao(a)]));

  if (metas.length === 0) {
    return (
      <Card className="items-center gap-4 p-8 text-center dark:border-gray-800 dark:bg-gray-900">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
          <PiggyBank className="h-6 w-6" />
        </span>
        <div className="max-w-md space-y-1">
          <p className="font-medium text-gray-900 dark:text-white">Nenhuma meta de economia</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Defina quanto quer guardar e até quando, e escolha as contas ou aplicações onde o dinheiro fica.
            O app calcula quanto guardar por mês, reserva esse valor na projeção e mostra se o plano cabe.
          </p>
        </div>
        <Button className="bg-blue-700 text-white hover:bg-blue-800" onClick={onNova}>
          <Plus className="h-4 w-4" />Criar meta
        </Button>
      </Card>
    );
  }

  const totalAlvo = metas.reduce((s, m) => s + m.valorAlvo, 0);
  const totalGuardado = metas.reduce((s, m) => s + m.guardado, 0);
  const aporteDoMes = metas.reduce((s, m) => s + (m.status === "no_caminho" || m.status === "apertado" ? m.aporteMensal : 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          <span className="font-semibold tabular-nums text-gray-900 dark:text-white">{fmt(totalGuardado)}</span> guardados de{" "}
          <span className="tabular-nums">{fmt(totalAlvo)}</span>
          {aporteDoMes > 0 && <> · reserva de <span className="tabular-nums">{fmt(aporteDoMes)}</span> neste mês</>}
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {reservado > 0 ? `${fmt(reservado)} nas contas das metas ficam fora do saldo da projeção. ` : ""}
          O que falta sai da projeção todo mês como reserva, até o prazo.
        </p>
      </div>

      <div className="motion-safe:animate-conteudo-in grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {metas.map((m) => {
          const estilo = ESTILO[m.status];
          const onde = [
            ...m.contaIds.map((id) => nomeConta.get(id)),
            ...m.aplicacaoIds.map((id) => nomeAplicacao.get(id)),
          ].filter(Boolean).join(", ");
          return (
            <Card key={m.id} className="gap-0 p-4 dark:border-gray-800 dark:bg-gray-900">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium text-gray-900 dark:text-white">{m.nome}</p>
                    <span className={cn("rounded px-1.5 text-[11px] font-medium", estilo.selo)}>{estilo.rotulo}</span>
                  </div>
                  <p className="text-sm tabular-nums text-gray-600 dark:text-gray-300">
                    {fmt(m.guardado)} <span className="text-gray-400">de</span> {fmt(m.valorAlvo)} <span className="text-gray-400">até</span>{" "}
                    <span className="capitalize">{rotuloMes(m.prazo)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-semibold tabular-nums text-gray-700 dark:text-gray-200">{m.percentual}%</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Ações da meta ${m.nome}`}>
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="dark:bg-gray-800 dark:border-gray-700">
                      <DropdownMenuItem onClick={() => onEditar(m)} className="cursor-pointer"><Edit className="mr-2 h-4 w-4" />Editar</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onExcluir(m)} className="cursor-pointer text-red-600 focus:text-red-600 dark:text-red-400">
                        <Trash2 className="mr-2 h-4 w-4" />Excluir
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                role="progressbar"
                aria-valuenow={m.percentual}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${m.percentual}% da meta ${m.nome}`}
              >
                <div className={cn("h-full rounded-full transition-all", estilo.barra)} style={{ width: `${m.percentual}%` }} />
              </div>

              <p className={cn("mt-2 text-xs",
                m.status === "apertado" ? "text-amber-700 dark:text-amber-400" : m.status === "vencida" ? "text-red-600 dark:text-red-400" : "text-gray-600 dark:text-gray-300")}
              >
                {m.status === "atingida" && "Meta atingida."}
                {m.status === "no_caminho" && <>Guardar <strong className="tabular-nums">{fmt(m.aporteMensal)}</strong> por mês, {m.mesesRestantes} {m.mesesRestantes === 1 ? "mês" : "meses"}. A projeção comporta.</>}
                {m.status === "apertado" && m.mesNegativo && <>Guardando {fmt(m.aporteMensal)} por mês, o saldo disponível fica negativo em <span className="capitalize">{rotuloMes(m.mesNegativo)}</span>.</>}
                {m.status === "vencida" && `O prazo passou e faltam ${fmt(m.falta)}. Ajuste o prazo ou o valor.`}
              </p>
              <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400" title={onde || undefined}>
                {onde ? `Guardado em ${onde}` : "Sem conta ou aplicação: edite a meta para escolher onde guardar"}
              </p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
