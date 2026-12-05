"use client";

import { Edit, MoreVertical, Plus, Sparkles, Target, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMoeda } from "@/hooks/useMoeda";
import { rotuloMes, situacaoOrcamento, type AcompanhamentoOrcamento, type MediaCategoria } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

interface Props {
  orcamentos: AcompanhamentoOrcamento[];
  /** Mês atual (AAAA-MM): meses com valor próprio a partir dele aparecem no cartão */
  mesAtual: string;
  /** Média de tudo o que se gastou por categoria (sugestões para começar) */
  sugestoes: MediaCategoria[];
  /** "Dezembro de 2026" */
  nomeMes: string;
  onNovo: (categoria?: string, valor?: number) => void;
  onEditar: (o: AcompanhamentoOrcamento) => void;
  onRemover: (o: AcompanhamentoOrcamento) => void;
}

const COR_BARRA = { ok: "bg-emerald-500", atencao: "bg-amber-500", estourado: "bg-red-500" } as const;
const COR_TEXTO = {
  ok: "text-gray-600 dark:text-gray-300",
  atencao: "text-amber-700 dark:text-amber-400",
  estourado: "text-red-600 dark:text-red-400",
} as const;

/**
 * Orçamento por categoria no mês atual: gasto (tudo da categoria, pela data da compra)
 * contra o teto, quanto falta e o que já está previsto até o fim do mês.
 */
export default function OrcamentoAba({ orcamentos, mesAtual, sugestoes, nomeMes, onNovo, onEditar, onRemover }: Props) {
  const fmt = useMoeda();
  const comOrcamento = new Set(orcamentos.map((o) => o.categoria));
  const sugestoesLivres = sugestoes.filter((s) => !comOrcamento.has(s.categoria)).slice(0, 4);
  const totalOrcado = orcamentos.reduce((s, o) => s + o.orcamento, 0);
  const totalGasto = orcamentos.reduce((s, o) => s + o.gasto, 0);

  // Valor deste mês diferente do base e os próximos meses com valor próprio
  const renderMesesDiferentes = (o: AcompanhamentoOrcamento) => {
    const proximos = Object.entries(o.valoresMes).filter(([m]) => m > mesAtual).sort(([a], [b]) => a.localeCompare(b));
    if (o.orcamento === o.padrao && proximos.length === 0) return null;
    return (
      <p className="mt-1.5 border-t border-gray-100 pt-1.5 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
        {o.orcamento !== o.padrao && <>Valor deste mês; nos outros, {fmt(o.padrao)}. </>}
        {proximos.length > 0 && <>Outro valor em {proximos.map(([m, v]) => `${rotuloMes(m)} (${fmt(v)})`).join(", ")}.</>}
      </p>
    );
  };

  const renderSugestoes = () => sugestoesLivres.length > 0 && (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
        <Sparkles className="h-3.5 w-3.5" />Sugestões pela média dos últimos meses
      </p>
      <div className="flex flex-wrap gap-2">
        {sugestoesLivres.map((s) => (
          <button
            key={s.categoria}
            type="button"
            onClick={() => onNovo(s.categoria, s.media)}
            className="rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            {s.categoria} · {fmt(s.media)}
          </button>
        ))}
      </div>
    </div>
  );

  if (orcamentos.length === 0) {
    return (
      <Card className="items-center gap-4 p-8 text-center dark:border-gray-800 dark:bg-gray-900">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
          <Target className="h-6 w-6" />
        </span>
        <div className="max-w-md space-y-1">
          <p className="font-medium text-gray-900 dark:text-white">Nenhum orçamento definido</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Defina um teto mensal para as categorias em que quer controlar o gasto. Ele vale para todos os meses,
            conta tudo o que for gasto na categoria e entra na projeção no lugar da média.
          </p>
        </div>
        <Button className="bg-blue-700 text-white hover:bg-blue-800" onClick={() => onNovo()}>
          <Plus className="h-4 w-4" />Definir orçamento
        </Button>
        {renderSugestoes()}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {nomeMes}: <span className="font-semibold tabular-nums text-gray-900 dark:text-white">{fmt(totalGasto)}</span> de{" "}
          <span className="tabular-nums">{fmt(totalOrcado)}</span> orçados
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400">Conta tudo da categoria pela data da compra, inclusive cartão, parcelas e recorrências.</p>
      </div>

      <div className="motion-safe:animate-conteudo-in grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {orcamentos.map((o) => {
          const situacao = situacaoOrcamento(o.percentual);
          const restante = o.orcamento - o.gasto;
          const temPrevisao = o.previsto > o.gasto + 0.005;
          return (
            <Card key={o.categoria} className="gap-0 p-4 dark:border-gray-800 dark:bg-gray-900">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900 dark:text-white">{o.categoria}</p>
                  <p className="text-sm tabular-nums text-gray-600 dark:text-gray-300">
                    {fmt(o.gasto)} <span className="text-gray-400">de</span> {fmt(o.orcamento)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <span className={cn("text-sm font-semibold tabular-nums", COR_TEXTO[situacao])}>{o.percentual}%</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Ações do orçamento de ${o.categoria}`}>
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="dark:bg-gray-800 dark:border-gray-700">
                      <DropdownMenuItem onClick={() => onEditar(o)} className="cursor-pointer"><Edit className="mr-2 h-4 w-4" />Editar valor</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onRemover(o)} className="cursor-pointer text-red-600 focus:text-red-600 dark:text-red-400">
                        <Trash2 className="mr-2 h-4 w-4" />Remover
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                role="progressbar"
                aria-valuenow={o.percentual}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${o.percentual}% do orçamento de ${o.categoria}`}
              >
                <div className={cn("h-full rounded-full transition-all", COR_BARRA[situacao])} style={{ width: `${Math.min(100, o.percentual)}%` }} />
              </div>

              <p className={cn("mt-2 text-xs", COR_TEXTO[situacao])}>
                {restante >= 0 ? `Restam ${fmt(restante)}` : `${fmt(-restante)} acima do orçamento`}
              </p>
              {temPrevisao && (
                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  Previsto até o fim do mês: {fmt(o.previsto)} (com recorrências e itens planejados)
                </p>
              )}
              {renderMesesDiferentes(o)}
            </Card>
          );
        })}
      </div>

      {renderSugestoes()}
    </div>
  );
}
