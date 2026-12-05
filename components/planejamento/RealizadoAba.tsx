"use client";

import { useState } from "react";
import { CheckCircle2, CircleDashed, History } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useMoeda } from "@/hooks/useMoeda";
import { rotuloMes, situacaoOrcamento, type MesRealizado } from "@/utils/planejamento";
import { nomeMesExtenso } from "@/components/planejamento/DetalheMesPlanejamento";
import { cn } from "@/lib/utils";

interface Props {
  /** Últimos meses completos, do mais recente para o mais antigo */
  historico: MesRealizado[];
}

const COR_BARRA = { ok: "bg-emerald-500", atencao: "bg-amber-500", estourado: "bg-red-500" } as const;
const COR_TEXTO = {
  ok: "text-gray-600 dark:text-gray-300",
  atencao: "text-amber-700 dark:text-amber-400",
  estourado: "text-red-600 dark:text-red-400",
} as const;

/**
 * Planejado x realizado dos meses que já passaram: o que entrou e saiu de fato, o gasto
 * contra o orçamento (o valor daquele mês, se houver; senão o atual, já que o valor base não tem histórico) e os itens
 * planejados do mês, lançados ou não.
 */
export default function RealizadoAba({ historico }: Props) {
  const fmt = useMoeda();
  const [mesEscolhido, setMesEscolhido] = useState(historico[0]?.mes ?? "");
  const mes = historico.find((m) => m.mes === mesEscolhido) ?? historico[0];

  if (!mes) return null;
  const vazio = historico.every((m) => m.entradas === 0 && m.saidas === 0 && m.itens.length === 0);
  if (vazio) {
    return (
      <Card className="items-center gap-3 p-8 text-center dark:border-gray-800 dark:bg-gray-900">
        <History className="h-8 w-8 text-gray-400" />
        <p className="text-sm text-gray-500 dark:text-gray-400">Ainda não há lançamentos nos últimos meses para comparar.</p>
      </Card>
    );
  }

  const itensLancados = mes.itens.filter((i) => i.realizado).length;

  return (
    <div className="space-y-4">
      {/* Meses anteriores, do mais recente para o mais antigo */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Mês">
        {historico.map((m) => (
          <button
            key={m.mes}
            type="button"
            onClick={() => setMesEscolhido(m.mes)}
            aria-pressed={m.mes === mes.mes}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition-colors",
              m.mes === mes.mes
                ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                : "border-gray-200 text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800",
            )}
          >
            {rotuloMes(m.mes)}
          </button>
        ))}
      </div>

      <Card key={mes.mes} className="motion-safe:animate-conteudo-in gap-0 py-0 dark:border-gray-800 dark:bg-gray-900">
        <div className="border-b px-4 py-3 dark:border-gray-800">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">{nomeMesExtenso(mes.mes)}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">O que de fato aconteceu, pela data de cada lançamento (cartão pela data da compra).</p>
        </div>

        <div className="grid grid-cols-3 gap-3 border-b px-4 py-3 dark:border-gray-800">
          <div className="min-w-0">
            <p className="text-xs text-gray-500 dark:text-gray-400">Entradas</p>
            <p className="truncate font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">+{fmt(mes.entradas)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-gray-500 dark:text-gray-400">Gastos</p>
            <p className="truncate font-semibold tabular-nums text-red-600 dark:text-red-400">−{fmt(mes.saidas)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-gray-500 dark:text-gray-400">Resultado</p>
            <p className={cn("truncate font-semibold tabular-nums", mes.resultado < 0 ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white")}>
              {mes.resultado >= 0 ? "+" : "−"}{fmt(Math.abs(mes.resultado))}
            </p>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-6 p-4 lg:grid-cols-2">
          {/* Orçado x gasto */}
          <section className="min-w-0">
            <div className="flex items-baseline justify-between border-b pb-1.5 dark:border-gray-800">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Orçamento</h3>
              {mes.categorias.length > 0 && (
                <span className="text-[11px] text-gray-500 dark:text-gray-400">
                  {mes.categorias.filter((c) => c.percentual <= 100).length} de {mes.categorias.length} dentro
                </span>
              )}
            </div>
            {mes.categorias.length === 0 ? (
              <p className="py-3 text-sm text-gray-500 dark:text-gray-400">Nenhum orçamento definido (aba Orçamento).</p>
            ) : (
              <ul className="divide-y dark:divide-gray-800">
                {mes.categorias.map((c) => {
                  const situacao = situacaoOrcamento(c.percentual);
                  return (
                    <li key={c.categoria} className="py-2.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-sm font-medium text-gray-900 dark:text-white">{c.categoria}</span>
                        <span className={cn("shrink-0 text-xs font-semibold tabular-nums", COR_TEXTO[situacao])}>{c.percentual}%</span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
                        role="progressbar"
                        aria-valuenow={c.percentual}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${c.percentual}% do orçamento de ${c.categoria}`}
                      >
                        <div className={cn("h-full rounded-full", COR_BARRA[situacao])} style={{ width: `${Math.min(100, c.percentual)}%` }} />
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                        {fmt(c.gasto)} de {fmt(c.orcamento)}
                        {c.gasto > c.orcamento && <span className="text-red-600 dark:text-red-400"> · {fmt(c.gasto - c.orcamento)} acima</span>}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            {mes.categorias.length > 0 && (
              <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">Comparado com o valor daquele mês, quando foi definido um; nos outros, com o valor atual do orçamento.</p>
            )}
          </section>

          {/* Itens planejados do mês */}
          <section className="min-w-0">
            <div className="flex items-baseline justify-between border-b pb-1.5 dark:border-gray-800">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Itens planejados</h3>
              {mes.itens.length > 0 && (
                <span className="text-[11px] text-gray-500 dark:text-gray-400">{itensLancados} de {mes.itens.length} lançados</span>
              )}
            </div>
            {mes.itens.length === 0 ? (
              <p className="py-3 text-sm text-gray-500 dark:text-gray-400">Nenhum item planejado para este mês.</p>
            ) : (
              <ul className="divide-y dark:divide-gray-800">
                {mes.itens.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2.5">
                    {i.realizado
                      ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Lançado" />
                      : <CircleDashed className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-label="Não lançado" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{i.descricao}</p>
                      <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                        {i.realizado ? "Lançado" : "Não lançado: ainda conta no mês atual da projeção"}
                        {i.categoria ? ` · ${i.categoria}` : ""}
                      </p>
                    </div>
                    <span className={cn("shrink-0 text-sm font-semibold tabular-nums", i.tipo === "entrada" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
                      {i.tipo === "entrada" ? "+" : "−"}{fmt(i.valor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Card>
    </div>
  );
}
