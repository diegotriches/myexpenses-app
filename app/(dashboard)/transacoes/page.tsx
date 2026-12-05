"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { MdAdd } from "react-icons/md";
import { BsArrowLeftRight, BsBank } from "react-icons/bs";
import { AlertCircle, Repeat, List, Layers } from "lucide-react";

import MovimentacaoTabela from "@/components/transacoes/MovimentacaoTabela";
import ConfirmarExclusaoModal from "@/components/transacoes/ConfirmarExclusaoModal";
import { useEdicaoMovimentacao } from "@/components/transacoes/useEdicaoMovimentacao";
import FiltrosMovimentacoes, { FiltrosState } from "@/components/transacoes/FiltrosMovimentacoes";
import { contarPorTipo, passaFiltroTipo } from "@/utils/filtroMovimentacao";
import RecorrenciasTab from "@/components/transacoes/RecorrenciasTab";
import ParcelasTab from "@/components/transacoes/ParcelasTab";

import { useTransacoes, useExcluirTransacao } from "@/hooks/useTransacoes";
import { useToast } from "@/hooks/use-toast";
import { useCartoes } from "@/hooks/useCartoes";
import { useContas } from "@/hooks/useContas";
import type { Transacao, ModoEdicao } from "@/types/transacao";
import { PageHeader } from "@/components/common/PageHeader";
import { AbasSecao } from "@/components/common/AbasSecao";

export default function TransacoesPage() {
  const router = useRouter();
  const { toast } = useToast();

  const { data: transacoes = [], isLoading: loadingTransacoes } = useTransacoes();
  const { data: cartoes    = [], isLoading: loadingCartoes    } = useCartoes();
  const { data: contas     = [], isLoading: loadingContas     } = useContas();

  const excluirTransacao = useExcluirTransacao();
  const { editar: editarItem, abrirNovo: abrirFormulario, isBloqueada, criando, modais } = useEdicaoMovimentacao();

  const [modalExcluir, setModalExcluir] = useState(false);
  const [itemExcluir,  setItemExcluir]  = useState<Transacao | null>(null);

  const [abaMov, setAbaMov] = useState<"movimentacoes" | "parcelas" | "recorrencias">("movimentacoes");
  const [filtros, setFiltros] = useState<FiltrosState>({
    tipo:              "todas",
    categoria:         "",
    formaPagamento:    "",
    estabelecimentoId: "",
    busca:             "",
    valorMin:          "",
    valorMax:          "",
  });

  const temContasAtivas = useMemo(() => contas.some((c) => c.ativo), [contas]);

  // Todos os filtros menos o tipo: base da contagem do seletor Todas / Receitas / Despesas
  const filtradasSemTipo = useMemo(() => {
    return transacoes.filter((mov) => {
      if (filtros.categoria      && mov.categoria      !== filtros.categoria)      return false;
      if (filtros.formaPagamento && mov.formaPagamento !== filtros.formaPagamento) return false;
      if (filtros.estabelecimentoId && filtros.estabelecimentoId !== "all") {
        if (mov.estabelecimentoId !== filtros.estabelecimentoId) return false;
      }
      if (filtros.busca) {
        const busca     = filtros.busca.toLowerCase();
        const descricao = mov.descricao?.toLowerCase() || "";
        const categoria = mov.categoria?.toLowerCase()  || "";
        if (!descricao.includes(busca) && !categoria.includes(busca)) return false;
      }
      if (filtros.valorMin !== "") {
        const min = parseFloat(filtros.valorMin);
        if (!isNaN(min) && Math.abs(Number(mov.valor)) < min) return false;
      }
      if (filtros.valorMax !== "") {
        const max = parseFloat(filtros.valorMax);
        if (!isNaN(max) && Math.abs(Number(mov.valor)) > max) return false;
      }
      return true;
    });
  }, [transacoes, filtros.categoria, filtros.formaPagamento, filtros.estabelecimentoId, filtros.busca, filtros.valorMin, filtros.valorMax]);

  const contagemTipo = useMemo(() => contarPorTipo(filtradasSemTipo), [filtradasSemTipo]);

  const movimentacoesFiltradas = useMemo(
    () => filtradasSemTipo.filter((mov) => passaFiltroTipo(mov.tipo, filtros.tipo)),
    [filtradasSemTipo, filtros.tipo]
  );

  const categoriasUnicas = useMemo(
    () => Array.from(new Set(transacoes.map((m) => m.categoria).filter(Boolean))).sort() as string[],
    [transacoes]
  );

  const formasPagamentoUnicas = useMemo(
    () => Array.from(new Set(transacoes.map((m) => m.formaPagamento).filter(Boolean))).sort() as string[],
    [transacoes]
  );

  function abrirNovo() {
    if (!temContasAtivas) return;
    abrirFormulario();
  }

  function confirmarExclusao(mov: Transacao) {
    // Antecipação pendente também trava a exclusão
    if (isBloqueada(mov)) {
      toast({
        title: "Não é possível excluir",
        description: "Esta transação faz parte de uma antecipação pendente. Desfaça a antecipação na aba Parcelas primeiro.",
        variant: "destructive",
      });
      return;
    }
    setItemExcluir(mov);
    setModalExcluir(true);
  }

  async function handleExcluir(tipo: ModoEdicao) {
    if (!itemExcluir) return;
    try {
      await excluirTransacao.mutateAsync({ id: itemExcluir.id, tipo });
      setModalExcluir(false);
      setItemExcluir(null);
    } catch (error) {
      console.error("Erro ao excluir:", error);
    }
  }

  const renderEmptyStateNoConta = () => (
    <div className="text-center py-12 md:py-16 bg-yellow-50 dark:bg-yellow-900/10 rounded-lg border-2 border-dashed border-yellow-300 dark:border-yellow-700">
      <div className="flex justify-center mb-4">
        <div className="relative">
          <BsBank className="text-5xl md:text-6xl text-yellow-500 dark:text-yellow-400" />
          <AlertCircle className="absolute -top-2 -right-2 text-red-500 bg-white dark:bg-gray-800 rounded-full" size={20} />
        </div>
      </div>
      <h3 className="text-lg md:text-xl font-semibold text-gray-900 dark:text-white mb-2 px-4">
        Nenhuma conta cadastrada
      </h3>
      <p className="text-sm md:text-base text-gray-700 dark:text-gray-300 mb-2 max-w-md mx-auto px-4">
        Você precisa cadastrar pelo menos uma conta bancária antes de registrar movimentações.
      </p>
      <Button onClick={() => router.push("/contas")} size="lg" className="bg-blue-700 text-white hover:bg-blue-900">
        <BsBank className="mr-2 text-xl" />
        Cadastrar Primeira Conta
      </Button>
    </div>
  );

  const loading = loadingTransacoes || loadingCartoes || loadingContas;

  if (loadingContas) {
    return (
      <div className="page-container p-4 md:p-6">
        <div className="flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700" />
        </div>
      </div>
    );
  }

  return (
    <div className="page-container p-4 md:p-6 space-y-6">
      <PageHeader
        icone={BsArrowLeftRight}
        titulo="Movimentações"
        descricao={loadingTransacoes
          ? "Carregando…"
          : `${movimentacoesFiltradas.length} ${movimentacoesFiltradas.length === 1 ? "transação encontrada" : "transações encontradas"}`}
      />

      {temContasAtivas && (
        <Button
          onClick={abrirNovo}
          disabled={criando}
          className="md:hidden fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg bg-blue-700 text-white hover:bg-blue-900 z-50"
          size="icon"
        >
          <MdAdd className="text-2xl" />
        </Button>
      )}

      {!temContasAtivas ? (
        renderEmptyStateNoConta()
      ) : (
        <Tabs value={abaMov} className="space-y-4">
          <AbasSecao
            ariaLabel="Tipo de lançamento"
            abas={[
              { id: "movimentacoes", rotulo: "Movimentações", icone: List },
              { id: "parcelas", rotulo: "Parcelas", icone: Layers },
              { id: "recorrencias", rotulo: "Recorrências", icone: Repeat },
            ] as const}
            ativa={abaMov}
            onChange={setAbaMov}
          />

          <TabsContent value="movimentacoes" className="space-y-4">
            {/* Nova Movimentação fica na linha da busca, depois de Filtros; no celular o "+" flutuante faz esse papel */}
            <FiltrosMovimentacoes
              filtros={filtros}
              onFiltrosChange={setFiltros}
              categorias={categoriasUnicas}
              formasPagamento={formasPagamentoUnicas}
              contagemTipo={contagemTipo}
              carregando={loadingTransacoes}
              acoes={
                <Button
                  onClick={abrirNovo}
                  disabled={criando}
                  className="hidden md:flex items-center gap-2 bg-blue-700 hover:bg-blue-900 text-white disabled:opacity-50"
                >
                  <MdAdd className="text-xl" />
                  {criando ? "Criando..." : "Nova Movimentação"}
                </Button>
              }
            />

            {/* key: trocar Todas/Receitas/Despesas recria a lista, que entra com a mesma animação */}
            <MovimentacaoTabela
              key={filtros.tipo}
              movimentacoes={movimentacoesFiltradas}
              loading={loading}
              cartoes={cartoes}
              onEditar={editarItem}
              onExcluir={confirmarExclusao}
              isBloqueada={isBloqueada}
            />
          </TabsContent>

          <TabsContent value="parcelas">
            <ParcelasTab onEditar={editarItem} onExcluir={confirmarExclusao} />
          </TabsContent>

          <TabsContent value="recorrencias">
            <RecorrenciasTab contas={contas} cartoes={cartoes} />
          </TabsContent>
        </Tabs>
      )}

      {/* Modais */}
      {modais}

      <ConfirmarExclusaoModal
        open={modalExcluir}
        onClose={() => { setModalExcluir(false); setItemExcluir(null); }}
        transacao={itemExcluir}
        onConfirmar={handleExcluir}
        loading={excluirTransacao.isPending}
      />
    </div>
  );
}