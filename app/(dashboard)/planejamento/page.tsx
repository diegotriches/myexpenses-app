"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BsCalendar3 } from "react-icons/bs";
import { AlertTriangle, ArrowDownUp, CalendarRange, FlaskConical, History, Landmark, Loader2, PiggyBank, Plus, Save, SlidersHorizontal, Target, TrendingDown, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/PageHeader";
import { KpiCard } from "@/components/common/KpiCard";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { AbasSecao } from "@/components/common/AbasSecao";
import OrcamentoAba from "@/components/planejamento/OrcamentoAba";
import OrcamentoModal from "@/components/planejamento/OrcamentoModal";
import SimulacaoModal from "@/components/planejamento/SimulacaoModal";
import EstimativaModal from "@/components/planejamento/EstimativaModal";
import RealizadoAba from "@/components/planejamento/RealizadoAba";
import MetasAba from "@/components/planejamento/MetasAba";
import MetaModal from "@/components/planejamento/MetaModal";
import ItemPlanejadoModal from "@/components/planejamento/ItemPlanejadoModal";
import DetalheMesPlanejamento, { nomeMesExtenso } from "@/components/planejamento/DetalheMesPlanejamento";
import {
  useExcluirItemPlanejado, useExcluirMeta, useMarcarItemRealizado, usePlanejamento, useRemoverOrcamento, useSalvarSimulacao, useSimularCompra,
} from "@/hooks/usePlanejamento";
import { useCategorias } from "@/hooks/useCategorias";
import { useMoeda } from "@/hooks/useMoeda";
import { useNovaMovimentacao } from "@/contexts/NovaMovimentacaoContext";
import { mensagemDoErro } from "@/services/http";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { rotuloMes, type AcompanhamentoOrcamento, type ItemPlanejado, type ResultadoPlanejamento, type SimulacaoCompra, type SituacaoMeta } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

type Aba = "projecao" | "orcamento" | "realizado" | "metas";
const ABAS = [
  { id: "projecao", rotulo: "Projeção", icone: CalendarRange },
  { id: "orcamento", rotulo: "Orçamento", icone: Target },
  { id: "realizado", rotulo: "Realizado", icone: History },
  { id: "metas", rotulo: "Metas", icone: PiggyBank },
] as const;
const abaDoParametro = (p: string | null): Aba => (p === "orcamento" || p === "realizado" || p === "metas" ? p : "projecao");

/**
 * Planejamento dos próximos 12 meses: entradas, saídas e saldo projetado, a partir do
 * saldo das contas, faturas, recorrências, médias de gastos e itens planejados à mão; e o
 * orçamento por categoria (aba própria, ?aba=orcamento). Regras em utils/planejamento.ts.
 *
 * useSearchParams() fica no componente interno, dentro de <Suspense> (o build pré-renderiza a página).
 */
export default function PlanejamentoPage() {
  return (
    <Suspense fallback={<div className="page-container p-4 md:p-6"><Skeleton className="h-12 w-64" /></div>}>
      <PlanejamentoConteudo />
    </Suspense>
  );
}

function PlanejamentoConteudo() {
  const { data, isLoading, error, refetch } = usePlanejamento();
  const { data: categorias = [] } = useCategorias();
  const removerOrcamento = useRemoverOrcamento();
  const searchParams = useSearchParams();
  const parametroAba = searchParams.get("aba");
  const [aba, setAba] = useState<Aba>(abaDoParametro(parametroAba));
  // Outro ?aba= com a página aberta (ex.: clicar num aviso de orçamento): ajusta durante o render
  const [parametroAnterior, setParametroAnterior] = useState(parametroAba);
  if (parametroAba !== parametroAnterior) {
    setParametroAnterior(parametroAba);
    setAba(abaDoParametro(parametroAba));
  }
  const [modalOrcamento, setModalOrcamento] = useState<{
    aberto: boolean;
    inicial: { categoria: string; valor: number; valoresMes?: Record<string, number> } | null;
    /** Sugestão clicada: já escolhe a categoria e o valor, mas é um orçamento novo */
    sugerida?: { categoria: string; valor?: number };
  }>({ aberto: false, inicial: null });
  const [orcamentoARemover, setOrcamentoARemover] = useState<AcompanhamentoOrcamento | null>(null);
  const fmt = useMoeda();
  const { abrirNovaMovimentacao } = useNovaMovimentacao();
  const marcarRealizado = useMarcarItemRealizado();
  const excluir = useExcluirItemPlanejado();

  // Compra simulada: a projeção exibida passa a ser a com a compra (nada é gravado)
  const simular = useSimularCompra();
  const salvarSimulacao = useSalvarSimulacao();
  const [simulacao, setSimulacao] = useState<{ dados: SimulacaoCompra; resultado: ResultadoPlanejamento } | null>(null);
  const [modalSimulacao, setModalSimulacao] = useState(false);
  const [modalEstimativa, setModalEstimativa] = useState(false);
  const [modalMeta, setModalMeta] = useState<{ aberto: boolean; meta: SituacaoMeta | null }>({ aberto: false, meta: null });
  const [metaAExcluir, setMetaAExcluir] = useState<SituacaoMeta | null>(null);
  const excluirMeta = useExcluirMeta();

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

  // Com simulação, a aba Projeção e os indicadores mostram a projeção com a compra
  const exibido = simulacao?.resultado ?? data;
  const meses = exibido.meses;
  const mesAtual = meses[0].mes;
  const selecionado = meses.find((m) => m.mes === mesSelecionado) ?? meses[0];
  const ultimo = meses[meses.length - 1];
  const menor = meses.reduce((min, m) => (m.saldoFinal < min.saldoFinal ? m : min), meses[0]);
  const resultado12 = meses.reduce((s, m) => s + m.resultado, 0);
  const baseUltimo = data.meses[data.meses.length - 1];
  const doMesSimulado = (m: (typeof meses)[number]) => m.linhas.filter((l) => l.origem === "simulacao").reduce((s, l) => s + l.valor, 0);
  const totalSimuladoNoHorizonte = meses.reduce((s, m) => s + doMesSimulado(m), 0);
  const primeiroNegativo = simulacao ? meses.find((m) => m.saldoFinal < 0) : undefined;

  const categoriasDespesa = categorias.filter((c) => c.tipo === "saida" || c.tipo === "ambos").map((c) => c.nome);
  const comOrcamento = new Set(data.orcamentos.map((o) => o.categoria));
  // Sugestões só de categorias de despesa que existem (o histórico pode ter nome de categoria excluída)
  const sugestoesOrcamento = data.mediasTotais.filter((s) => categoriasDespesa.includes(s.categoria));
  const categoriasSemOrcamento = Array.from(new Set(categoriasDespesa)).filter((c) => !comOrcamento.has(c)).sort((a, b) => a.localeCompare(b));

  async function executarSimulacao(dados: SimulacaoCompra) {
    try {
      const resultado = await simular.mutateAsync(dados);
      setSimulacao({ dados, resultado });
      setModalSimulacao(false);
    } catch {
      // O aviso de erro já aparece pelo hook; o formulário fica aberto
    }
  }

  async function salvarSimulacaoNoPlanejamento() {
    if (!simulacao) return;
    const parcelas = meses.flatMap((m) => m.linhas.filter((l) => l.origem === "simulacao").map((l) => ({ mes: m.mes, valor: l.valor })));
    if (parcelas.length === 0) return;
    try {
      await salvarSimulacao.mutateAsync({
        descricao: simulacao.dados.descricao || "Compra simulada",
        tipo: "saida",
        categoria: simulacao.dados.categoria,
        parcelas,
      });
      setSimulacao(null);
    } catch {
      // O aviso de erro já aparece pelo hook
    }
  }

  function trocarAba(nova: Aba) {
    setAba(nova);
    // Mantém a aba no endereço sem navegar (voltar e recarregar abrem na mesma aba)
    const url = new URL(window.location.href);
    if (nova !== "projecao") url.searchParams.set("aba", nova);
    else url.searchParams.delete("aba");
    window.history.replaceState(null, "", url.toString());
  }

  async function confirmarRemocaoOrcamento() {
    if (!orcamentoARemover) return;
    try {
      await removerOrcamento.mutateAsync(orcamentoARemover.categoria);
      setOrcamentoARemover(null);
    } catch {
      // O aviso de erro já aparece pelo hook
    }
  }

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

  async function confirmarExclusaoMeta() {
    if (!metaAExcluir) return;
    try {
      await excluirMeta.mutateAsync(metaAExcluir.id);
      setMetaAExcluir(null);
    } catch {
      // O aviso de erro já aparece pelo hook
    }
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
          aba === "projecao" ? (
            <Button className="bg-blue-700 text-white hover:bg-blue-800" onClick={() => setModal({ aberto: true, item: null, mes: selecionado.mes })}>
              <Plus className="h-4 w-4" />Novo item planejado
            </Button>
          ) : aba === "orcamento" ? (
            <Button className="bg-blue-700 text-white hover:bg-blue-800" onClick={() => setModalOrcamento({ aberto: true, inicial: null })}>
              <Plus className="h-4 w-4" />Novo orçamento
            </Button>
          ) : aba === "metas" ? (
            <Button className="bg-blue-700 text-white hover:bg-blue-800" onClick={() => setModalMeta({ aberto: true, meta: null })}>
              <Plus className="h-4 w-4" />Nova meta
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard titulo="Saldo hoje" valor={fmt(data.saldoAtual)} icone={Wallet} tom="azul" detalhe={data.reservadoMetas > 0 ? `Sem ${fmt(data.reservadoMetas)} das metas` : "Contas ativas"} />
        <KpiCard
          titulo={`Saldo em ${rotuloMes(ultimo.mes)}`}
          valor={fmt(ultimo.saldoFinal)}
          icone={Landmark}
          tom="roxo"
          tomValor={ultimo.saldoFinal < 0 ? "negativo" : "neutro"}
          detalhe={simulacao ? `Com a compra: ${ultimo.saldoFinal - baseUltimo.saldoFinal >= 0 ? "+" : "−"}${fmt(Math.abs(ultimo.saldoFinal - baseUltimo.saldoFinal))}` : "Projetado"}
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

      <AbasSecao abas={ABAS} ativa={aba} onChange={trocarAba} ariaLabel="Seções do planejamento" />

      {aba === "metas" ? (
        <div key="metas" className="animate-conteudo-in">
          <MetasAba
            metas={data.metas}
            reservado={data.reservadoMetas}
            onNova={() => setModalMeta({ aberto: true, meta: null })}
            onEditar={(m) => setModalMeta({ aberto: true, meta: m })}
            onExcluir={setMetaAExcluir}
          />
        </div>
      ) : aba === "realizado" ? (
        <div key="realizado" className="animate-conteudo-in">
          <RealizadoAba historico={data.historico} />
        </div>
      ) : aba === "orcamento" ? (
        <div key="orcamento" className="animate-conteudo-in">
          <OrcamentoAba
            orcamentos={data.orcamentos}
            mesAtual={mesAtual}
            sugestoes={sugestoesOrcamento}
            nomeMes={nomeMesExtenso(mesAtual)}
            onNovo={(categoria, valor) => setModalOrcamento({ aberto: true, inicial: null, ...(categoria ? { sugerida: { categoria, valor } } : {}) })}
            onEditar={(o) => setModalOrcamento({ aberto: true, inicial: { categoria: o.categoria, valor: o.padrao, valoresMes: o.valoresMes } })}
            onRemover={setOrcamentoARemover}
          />
        </div>
      ) : (
      <div key="projecao" className="animate-conteudo-in space-y-6">
      {simulacao ? (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 dark:border-violet-900 dark:bg-violet-950/30" role="status">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-violet-900 dark:text-violet-200">
                <FlaskConical className="h-4 w-4 shrink-0" />
                Simulando: {simulacao.dados.descricao || "compra"} de {fmt(simulacao.dados.valor)}
                {simulacao.dados.parcelas > 1 ? ` em ${simulacao.dados.parcelas}x` : " à vista"}
              </p>
              <p className="text-xs text-violet-800 dark:text-violet-300">
                Nos próximos 12 meses saem {fmt(totalSimuladoNoHorizonte)}
                {totalSimuladoNoHorizonte + 0.005 < simulacao.dados.valor && ` (o restante cai depois de ${rotuloMes(ultimo.mes)})`}.
                {" "}Menor saldo: {fmt(menor.saldoFinal)} em {rotuloMes(menor.mes)}.
              </p>
              {primeiroNegativo && (
                <p className="text-xs font-medium text-red-700 dark:text-red-400">Com a compra, o saldo fica negativo em {rotuloMes(primeiroNegativo.mes)}.</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setModalSimulacao(true)}><SlidersHorizontal className="h-4 w-4" />Ajustar</Button>
              <Button size="sm" variant="outline" onClick={salvarSimulacaoNoPlanejamento} disabled={salvarSimulacao.isPending}>
                {salvarSimulacao.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Salvar no planejamento
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSimulacao(null)}><X className="h-4 w-4" />Encerrar</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setModalEstimativa(true)}>
            <SlidersHorizontal className="h-4 w-4" />Ajustar estimativa
          </Button>
          <Button variant="outline" size="sm" onClick={() => setModalSimulacao(true)}>
            <FlaskConical className="h-4 w-4" />Simular compra
          </Button>
        </div>
      )}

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
              {data.metas.filter((meta) => meta.prazo === m.mes).map((meta) => (
                <p key={meta.id} className="truncate text-[11px] text-emerald-700 dark:text-emerald-400">Prazo: {meta.nome}</p>
              ))}
              {simulacao && doMesSimulado(m) > 0 && (
                <p className="text-[11px] tabular-nums text-violet-700 dark:text-violet-300">inclui {fmt(doMesSimulado(m))} da compra</p>
              )}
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
        {data.orcamentos.length > 0 && " Categorias com orçamento usam o orçamento no lugar da média."}
        {data.metas.some((m) => m.aporteMensal > 0) && " O que falta para cada meta sai todo mês como reserva, até o prazo."}
        {data.medias.some((m) => m.fora) && ` ${data.medias.filter((m) => m.fora).length === 1 ? "Uma categoria está fora" : `${data.medias.filter((m) => m.fora).length} categorias estão fora`} da estimativa (Ajustar estimativa).`}
      </p>
      </div>
      )}

      <ItemPlanejadoModal
        aberto={modal.aberto}
        onFechar={() => setModal((m) => ({ ...m, aberto: false }))}
        meses={meses.map((m) => m.mes)}
        mesInicial={modal.mes}
        item={modal.item}
      />

      <SimulacaoModal
        aberto={modalSimulacao}
        onFechar={() => setModalSimulacao(false)}
        inicial={simulacao?.dados ?? null}
        onSimular={executarSimulacao}
        carregando={simular.isPending}
      />

      <EstimativaModal
        aberto={modalEstimativa}
        onFechar={() => setModalEstimativa(false)}
        medias={data.medias}
        comOrcamento={comOrcamento}
        mesesConsiderados={data.mesesConsiderados}
      />

      <MetaModal
        aberto={modalMeta.aberto}
        onFechar={() => setModalMeta((m) => ({ ...m, aberto: false }))}
        inicial={modalMeta.meta}
        metas={data.metas}
        mesAtual={mesAtual}
      />

      <ConfirmDialog
        aberto={metaAExcluir !== null}
        onFechar={() => setMetaAExcluir(null)}
        titulo="Excluir meta"
        onConfirmar={confirmarExclusaoMeta}
        textoConfirmar="Excluir"
        carregando={excluirMeta.isPending}
      >
        {metaAExcluir && (
          <p className="text-sm text-gray-700 dark:text-gray-300">
            Excluir a meta <strong>{metaAExcluir.nome}</strong>? As contas e aplicações não mudam: só deixam de ser da meta e voltam ao saldo da projeção.
          </p>
        )}
      </ConfirmDialog>

      <OrcamentoModal
        aberto={modalOrcamento.aberto}
        onFechar={() => setModalOrcamento((m) => ({ ...m, aberto: false }))}
        categorias={categoriasSemOrcamento}
        sugestoes={sugestoesOrcamento}
        inicial={modalOrcamento.inicial}
        meses={data.meses.map((m) => m.mes)}
        categoriaSugerida={modalOrcamento.sugerida}
      />

      <ConfirmDialog
        aberto={orcamentoARemover !== null}
        onFechar={() => setOrcamentoARemover(null)}
        titulo="Remover orçamento"
        onConfirmar={confirmarRemocaoOrcamento}
        textoConfirmar="Remover"
        carregando={removerOrcamento.isPending}
      >
        {orcamentoARemover && (
          <p className="text-sm text-gray-700 dark:text-gray-300">
            Remover o orçamento de <strong>{orcamentoARemover.categoria}</strong>? A categoria volta a ser estimada pela média na projeção.
          </p>
        )}
      </ConfirmDialog>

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
