"use client";

import { Fragment, useState, type ReactNode } from "react";
import {
  CalendarClock, ChevronDown, CreditCard, Edit, FlaskConical, MoreVertical, PenLine, PiggyBank, Plus, Repeat, Send, Trash2, TrendingDown, TrendingUp, Undo2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMoeda } from "@/hooks/useMoeda";
import type { ItemPlanejado, LinhaPrevisao, MesPlanejamento, OrigemPrevisao, Sentido } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

interface Props {
  mes: MesPlanejamento;
  /** Mês atual (AAAA-MM): só nele, e em atrasados, um item pode ser lançado */
  mesAtual: string;
  onPlanejar: (mes: string) => void;
  onEditar: (item: ItemPlanejado) => void;
  onExcluir: (item: ItemPlanejado) => void;
  onLancar: (item: ItemPlanejado) => void;
  onDesfazer: (item: ItemPlanejado) => void;
}

const ICONE: Record<OrigemPrevisao, typeof Repeat> = {
  planejado: PenLine,
  recorrencia: Repeat,
  fatura: CreditCard,
  estimativa: TrendingDown,
  simulacao: FlaskConical,
  meta: PiggyBank,
};

const ROTULO_ORIGEM: Record<OrigemPrevisao, string> = {
  planejado: "Planejado",
  recorrencia: "Recorrente",
  fatura: "Fatura",
  estimativa: "Estimativa",
  simulacao: "Simulação",
  meta: "Reserva para meta",
};

export function nomeMesExtenso(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  const texto = new Date(Date.UTC(ano, m - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Linhas de um mês: entradas e saídas previstas, com as ações dos itens planejados */
export default function DetalheMesPlanejamento({ mes, mesAtual, onPlanejar, onEditar, onExcluir, onLancar, onDesfazer }: Props) {
  const fmt = useMoeda();
  // Blocos de estimativa abertos (receitas e gastos variáveis)
  const [abertos, setAbertos] = useState<Record<Sentido, boolean>>({ entrada: false, saida: false });

  const exatas = (sentido: Sentido) => mes.linhas.filter((l) => l.sentido === sentido && l.origem !== "estimativa");
  const estimadas = (sentido: Sentido) => mes.linhas.filter((l) => l.sentido === sentido && l.origem === "estimativa");

  const renderAcoes = (item: ItemPlanejado, l: LinhaPrevisao) => {
    const podeLancar = !item.realizado && (mes.mes === mesAtual || l.atrasado);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Ações de ${item.descricao}`}>
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="dark:bg-gray-800 dark:border-gray-700">
          {podeLancar && (
            <DropdownMenuItem onClick={() => onLancar(item)} className="cursor-pointer">
              <Send className="mr-2 h-4 w-4" />Lançar agora
            </DropdownMenuItem>
          )}
          {item.realizado ? (
            <DropdownMenuItem onClick={() => onDesfazer(item)} className="cursor-pointer">
              <Undo2 className="mr-2 h-4 w-4" />Voltar a planejado
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => onEditar(item)} className="cursor-pointer">
              <Edit className="mr-2 h-4 w-4" />Editar
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => onExcluir(item)} className="cursor-pointer text-red-600 focus:text-red-600 dark:text-red-400">
            <Trash2 className="mr-2 h-4 w-4" />Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const renderLinha = (l: LinhaPrevisao) => {
    const Icone = ICONE[l.origem];
    const entrada = l.sentido === "entrada";
    return (
      <li key={l.id} className={cn("flex items-center gap-3 py-2.5", l.realizado && "opacity-60", l.origem === "simulacao" && "-mx-2 rounded-md bg-violet-50/70 px-2 dark:bg-violet-950/20")}>
        <span className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          l.origem === "simulacao"
            ? "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
            : entrada ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" : "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400",
        )}>
          <Icone className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-sm font-medium text-gray-900 dark:text-white", l.realizado && "line-through")}>{l.descricao}</p>
          <p className="truncate text-xs text-gray-500 dark:text-gray-400">
            {[ROTULO_ORIGEM[l.origem], l.detalhe, l.data && l.origem !== "fatura" ? `dia ${l.data.slice(8, 10)}` : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className={cn("shrink-0 text-sm font-semibold tabular-nums", entrada ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
          {entrada ? "+" : "−"}{fmt(l.valor)}
        </span>
        {l.item ? renderAcoes(l.item, l) : <span className="w-8 shrink-0" aria-hidden />}
      </li>
    );
  };

  // min-w-0: item de grade cresce com o texto e estourava a largura no celular
  const renderGrupo = (titulo: string, linhas: LinhaPrevisao[], total: number, entrada: boolean, extra?: ReactNode) => (
    <section className="min-w-0">
      <div className="flex items-center justify-between border-b pb-1.5 dark:border-gray-800">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{titulo}</h3>
        <span className={cn("text-xs font-semibold tabular-nums", entrada ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
          {entrada ? "+" : "−"}{fmt(total)}
        </span>
      </div>
      {linhas.length === 0 && !extra ? (
        <p className="py-3 text-sm text-gray-500 dark:text-gray-400">Nada previsto.</p>
      ) : (
        <ul className="divide-y dark:divide-gray-800">
          {linhas.map((l) => <Fragment key={l.id}>{renderLinha(l)}</Fragment>)}
          {extra}
        </ul>
      )}
    </section>
  );

  const renderEstimativas = (sentido: Sentido) => {
    const linhas = estimadas(sentido);
    if (linhas.length === 0) return undefined;
    const entrada = sentido === "entrada";
    const aberto = abertos[sentido];
    const total = linhas.reduce((s, l) => s + l.valor, 0);
    const sinal = entrada ? "+" : "−";
    return (
      <li className="py-1">
        <button
          type="button"
          onClick={() => setAbertos((a) => ({ ...a, [sentido]: !a[sentido] }))}
          aria-expanded={aberto}
          className="flex w-full items-center gap-3 rounded-md py-1.5 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
            {entrada ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-gray-900 dark:text-white">{entrada ? "Receitas variáveis" : "Gastos variáveis"} (estimativa)</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {linhas.length} {linhas.length === 1 ? "categoria" : "categorias"} · {linhas.some((l) => l.porOrcamento) ? "média e orçamentos" : "média dos últimos meses"}
            </p>
          </div>
          <span className={cn("shrink-0 text-sm font-semibold tabular-nums", entrada ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
            {sinal}{fmt(total)}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-gray-400 transition-transform", aberto && "rotate-180")} />
        </button>
        {aberto && (
          <ul className="ml-11 divide-y border-l pl-3 dark:divide-gray-800 dark:border-gray-800">
            {linhas.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-gray-700 dark:text-gray-300">{l.descricao}</span>
                  {l.porOrcamento && (
                    <span className="shrink-0 rounded bg-blue-50 px-1.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300" title={l.detalhe ?? undefined}>
                      orçamento
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-gray-600 dark:text-gray-400">{sinal}{fmt(l.valor)}</span>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <Card className="gap-0 py-0 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 dark:border-gray-800">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white">
            <CalendarClock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            {nomeMesExtenso(mes.mes)}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Saldo {fmt(mes.saldoInicial)} → <span className={cn("font-medium", mes.saldoFinal < 0 ? "text-red-600 dark:text-red-400" : "text-gray-700 dark:text-gray-200")}>{fmt(mes.saldoFinal)}</span>
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onPlanejar(mes.mes)}>
          <Plus className="h-4 w-4" />Planejar neste mês
        </Button>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-6 p-4 lg:grid-cols-2">
        {renderGrupo("Entradas", exatas("entrada"), mes.entradas, true, renderEstimativas("entrada"))}
        {renderGrupo("Saídas", exatas("saida"), mes.saidas, false, renderEstimativas("saida"))}
      </div>
    </Card>
  );
}
