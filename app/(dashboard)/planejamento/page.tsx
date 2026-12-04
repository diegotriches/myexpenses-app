"use client";

import { useState } from "react";
import { BsCalendar3 } from "react-icons/bs";
import { AlertTriangle, ArrowDownUp, Landmark, Plus, TrendingDown, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/PageHeader";
import { KpiCard } from "@/components/common/KpiCard";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import ItemPlanejadoModal from "@/components/planejamento/ItemPlanejadoModal";
import DetalheMesPlanejamento, { nomeMesExtenso } from "@/components/planejamento/DetalheMesPlanejamento";
import { useExcluirItemPlanejado, useMarcarItemRealizado, usePlanejamento } from "@/hooks/usePlanejamento";
import { useMoeda } from "@/hooks/useMoeda";
import { useNovaMovimentacao } from "@/contexts/NovaMovimentacaoContext";
import { mensagemDoErro } from "@/services/http";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { rotuloMes, type ItemPlanejado } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

/**
 * Planejamento dos próximos 12 meses: entradas, saídas e saldo projetado, a partir do
 * saldo das contas, faturas, recorrências, médias de gastos e itens planejados à mão.
 * Regras em utils/planejamento.ts.
 */
export default function PlanejamentoPage() {
  const { data, isLoading, error, refetch } = usePlanejamento();
  const fmt = useMoeda();
  const { abrirNovaMovimentacao } = useNovaMovimentacao();
  const marcarRealizado = useMarcarItemRealizado();
  const excluir = useExcluirItemPlanejado();

  const [mesSelecionado, setMesSelecionado] = useState<string | null>(null);
  const [modal, setModal] = useState<{ aberto: boolean; item: ItemPlanejado | null; mes?: string }>({ aberto: false, item: null });
  const [aExcluir, setAExcluir] = useState<ItemPlanejado | null>(null);
  const [excluirProximos, setExcluirProximos] = useState(false);

  if (isLoading) {
    return (
      <div className="page-container space-y-6 p-4 md:p-6">
        <Skeleton className="h-12 w-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page-container p-4 md:p-6">
        <Card className="border-red-200 bg-red-50 p-8 text-center dark:border-red-900 dark:bg-red-900/20">
          <p className="mb-2 font-medium text-red-600 dark:text-red-400">Não foi possível carregar o planejamento</p>
          <p className="mb-4 text-sm text-red-500">{mensagemDoErro(error, "Sem conexão com o servidor.")}</p>
          <Button variant="outline" onClick={() => refetch()}>Tentar novamente</Button>
        </Card>
      </div>
    );
  }

  const meses = data.meses;
  const mesAtual = meses[0].mes;
  const selecionado = meses.find((m) => m.mes === mesSelecionado) ?? meses[0];
  const ultimo = meses[meses.length - 1];
  const menor = meses.reduce((min, m) => (m.saldoFinal < min.saldoFinal ? m : min), meses[0]);
  const resultado12 = meses.reduce((s, m) => s + m.resultado, 0);

  function lancar(item: ItemPlanejado) {
    abrirNovaMovimentacao(
      {
        tipo: item.tipo,
        descricao: item.descricao,
        valor: item.valor.toFixed(2),
        categoria: item.categoria ?? undefined,
        data: hojeBrt(),
      },
      (fim) => { if (fim === "salva") marcarRealizado.mutate({ id: item.id, realizado: true }); },
    );
  }

  async function confirmarExclusao() {
    if (!aExcluir) return;
    try {
      await excluir.mutateAsync({ id: aExcluir.id, proximos: excluirProximos });
      setAExcluir(null);
    } catch {
      // O aviso de erro já aparece pelo hook
    }
  }

  return (
    <div className="page-container space-y-6 p-4 md:p-6">
      <PageHeader
        icone={BsCalendar3}
        titulo="Planejamento"
        descricao="Próximos 12 meses: o que deve entrar, o que deve sair e com quanto você fica"
        acoes={
          <Button className="bg-blue-700 text-white hover:bg-blue-800" onClick={() => setModal({ aberto: true, item: null, mes: selecionado.mes })}>
            <Plus className="h-4 w-4" />Novo item planejado
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Saldo hoje" valor={fmt(data.saldoAtual)} icone={Wallet} tom="azul" detalhe="Contas ativas" />
        <KpiCard
          titulo={`Saldo em ${rotuloMes(ultimo.mes)}`}
          valor={fmt(ultimo.saldoFinal)}
          icone={Landmark}
          tom="roxo"
          tomValor={ultimo.saldoFinal < 0 ? "negativo" : "neutro"}
          detalhe="Projetado"
        />
        <KpiCard
          titulo="Menor saldo projetado"
          valor={fmt(menor.saldoFinal)}
          icone={AlertTriangle}
          tom="ambar"
          tomValor={menor.saldoFinal < 0 ? "negativo" : "neutro"}
          detalhe={rotuloMes(menor.mes)}
        />
        <KpiCard
          titulo="Resultado em 12 meses"
          valor={`${resultado12 >= 0 ? "+" : "−"}${fmt(Math.abs(resultado12))}`}
          icone={ArrowDownUp}
          tom="verde"
          tomValor={resultado12 < 0 ? "negativo" : "positivo"}
          detalhe="Entradas menos saídas"
        />
      </div>

      {/* Os 12 meses: clique para ver o detalhe */}
      <div className="motion-safe:animate-conteudo-in grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {meses.map((m) => {
          const ativo = m.mes === selecionado.mes;
          return (
            <button
              key={m.mes}
              type="button"
              onClick={() => setMesSelecionado(m.mes)}
              aria-pressed={ativo}
              className={cn(
                "rounded-xl border bg-white p-3 text-left transition-colors dark:bg-gray-900",
                ativo ? "border-blue-500 ring-1 ring-blue-500 dark:border-blue-500" : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold capitalize text-gray-900 dark:text-white">{rotuloMes(m.mes)}</p>
                {m.mes === mesAtual && <span className="rounded bg-blue-50 px-1.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">Atual</span>}
              </div>
              <p className="mt-2 text-xs tabular-nums text-emerald-600 dark:text-emerald-400">+{fmt(m.entradas)}</p>
              <p className="text-xs tabular-nums text-red-600 dark:text-red-400">−{fmt(m.saidas)}</p>
              <p className={cn("mt-1.5 truncate text-sm font-semibold tabular-nums", m.saldoFinal < 0 ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white")}>
                {fmt(m.saldoFinal)}
              </p>
            </button>
          );
        })}
      </div>

      <DetalheMesPlanejamento
        key={selecionado.mes}
        mes={selecionado}
        mesAtual={mesAtual}
        onPlanejar={(mes) => setModal({ aberto: true, item: null, mes })}
        onEditar={(item) => setModal({ aberto: true, item })}
        onExcluir={(item) => { setExcluirProximos(false); setAExcluir(item); }}
        onLancar={lancar}
        onDesfazer={(item) => marcarRealizado.mutate({ id: item.id, realizado: false })}
      />

      <p className="flex items-start gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        <TrendingDown className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {data.mesesConsiderados > 0
          ? `Receitas e gastos sem recorrência estimados pela média de ${data.mesesConsiderados} ${data.mesesConsiderados === 1 ? "mês" : "meses"} por categoria (no mês atual, só o que falta). Parcelas, recorrências e faturas entram pelo valor exato; o cartão de crédito conta no mês do vencimento da fatura. Um item planejado na mesma categoria desconta da estimativa.`
          : "Ainda não há meses completos para estimar receitas e gastos pela média. Parcelas, recorrências e faturas entram pelo valor exato; o cartão de crédito conta no mês do vencimento da fatura."}
      </p>

      <ItemPlanejadoModal
        aberto={modal.aberto}
        onFechar={() => setModal((m) => ({ ...m, aberto: false }))}
        meses={meses.map((m) => m.mes)}
        mesInicial={modal.mes}
        item={modal.item}
      />

      <ConfirmDialog
        aberto={aExcluir !== null}
        onFechar={() => setAExcluir(null)}
        titulo="Excluir item planejado"
        onConfirmar={confirmarExclusao}
        textoConfirmar="Excluir"
        carregando={excluir.isPending}
      >
        {aExcluir && (
          <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
            <p>
              Excluir <strong>{aExcluir.descricao}</strong> de {nomeMesExtenso(aExcluir.mes.slice(0, 7)).toLowerCase()}?
              {aExcluir.realizado && " A movimentação já lançada continua em Movimentações."}
            </p>
            {aExcluir.grupoId && (
              <div className="space-y-1.5">
                {[false, true].map((proximos) => (
                  <label key={String(proximos)} className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="excluir-proximos" checked={excluirProximos === proximos} onChange={() => setExcluirProximos(proximos)} />
                    {proximos ? "Este e os próximos meses (ainda não lançados)" : "Só este mês"}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
