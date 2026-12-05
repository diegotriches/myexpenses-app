"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CreditCard, Calendar, Tag, TrendingDown, Undo2, Trash2, Pencil } from "lucide-react";
import type { KeyboardEvent, MouseEvent } from "react";
import type { Cartao, TransacaoFatura } from "@/types/cartao";
import MovimentacaoDetalhes from "@/components/transacoes/MovimentacaoDetalhes";
import { useEstabelecimentos } from "@/hooks/useEstabelecimentos";
import { formatarDataCurta } from "@/utils/dateUtils";
import { iconOptions } from "@/utils/iconOptions";
import { useCategorias } from "@/hooks/useCategorias";
import { useMoeda } from "@/hooks/useMoeda";

interface Props {
  transacao: TransacaoFatura;
  /** Clicar no item abre os detalhes logo abaixo, como em Movimentações (um aberto por vez) */
  aberta?: boolean;
  onAlternar?: () => void;
  /** Para os detalhes: o cartão da fatura e as linhas dela (ligam estorno e compra) */
  cartao?: Cartao | null;
  movimentacoes?: TransacaoFatura[];
  onEditar?: () => void;
  /** Motivo de a edição estar travada (antecipação pendente): o botão fica apagado, mostra o motivo ao passar o mouse e, no clique, o aviso explica */
  motivoEdicaoBloqueada?: string;
  onEstornar?: () => void;
  onExcluirEstorno?: () => void;
}

const pararPropagacao = (e: MouseEvent | KeyboardEvent) => e.stopPropagation();

export default function FaturaItem({
  transacao, aberta = false, onAlternar, cartao = null, movimentacoes = [],
  onEditar, motivoEdicaoBloqueada, onEstornar, onExcluirEstorno,
}: Props) {
  const { data: categorias = [] } = useCategorias();
  const { data: estabelecimentos = [] } = useEstabelecimentos();

  const fmt = useMoeda();

  const valorNum =
    typeof transacao.valor === "string"
      ? parseFloat(transacao.valor)
      : transacao.valor;

  const isEstorno    = transacao.tipo === "estorno";
  const isParcelado  = transacao.parcelas && transacao.parcelas > 1;
  const valorParcela = valorNum;

  const categoriaObj = categorias.find(
    (c) => c.nome.toLowerCase() === transacao.categoria?.toLowerCase()
  );

  const IconeCategoria = categoriaObj?.icone
    ? iconOptions.find((i) => i.name === categoriaObj.icone)?.component ?? null
    : null;

  const gradiente = (() => {
    switch (categoriaObj?.tipo) {
      case "entrada": return "from-green-500 to-green-600";
      case "saida":   return "from-red-500 to-red-600";
      default:        return "from-gray-400 to-gray-500";
    }
  })();

  const estabelecimento = transacao.estabelecimentoId
    ? estabelecimentos.find((e) => e.id === transacao.estabelecimentoId) ?? null
    : null;

  const alternarPorTeclado = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    onAlternar?.();
  };
  const propsClicavel = onAlternar
    ? { onClick: onAlternar, onKeyDown: alternarPorTeclado, tabIndex: 0, "aria-expanded": aberta }
    : {};

  return (
    <div
      {...propsClicavel}
      className={`group p-4 rounded-lg border bg-white dark:bg-gray-800 hover:shadow-md transition-all duration-200 ${
        onAlternar ? "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" : ""
      } ${
        aberta
          ? "border-blue-300 dark:border-blue-800"
          : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
      }`}
    >
      <div className="flex items-start justify-between gap-4">

        {/* LEFT */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 bg-gradient-to-br ${gradiente}`}>
            {IconeCategoria
              ? <IconeCategoria size={18} className="text-white" />
              : <Tag size={18} className="text-white" />
            }
          </div>

          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`font-semibold truncate ${transacao.totalmenteEstornada ? "line-through text-gray-400 dark:text-gray-500" : "text-gray-900 dark:text-white"}`}>
                {transacao.descricao || "Sem descrição"}
              </span>
              {isParcelado && (
                <Badge
                  variant="outline"
                  className="text-xs bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950 dark:text-purple-300 dark:border-purple-900"
                >
                  <CreditCard size={10} className="mr-1" />
                  {transacao.parcelaAtual}/{transacao.parcelas}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 flex-wrap">
              {transacao.categoria && (
                <div className="flex items-center gap-1">
                  <Tag size={11} />
                  <span>{transacao.categoria}</span>
                </div>
              )}
              {transacao.data && (
                <div className="flex items-center gap-1">
                  <Calendar size={11} />
                  <span>{formatarDataCurta(transacao.data)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT */}
        <div className="flex flex-col items-end gap-1 flex-shrink-0" onClick={pararPropagacao} onKeyDown={pararPropagacao}>
          <div className="flex items-center gap-1">
            {!isEstorno && <TrendingDown size={15} className="text-red-500 dark:text-red-400" />}
            <span className={`font-bold text-base ${isEstorno ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
              {isEstorno ? "− " : ""}{fmt(valorParcela)}
            </span>
          </div>
          {/* No celular, só os ícones: com o texto, a descrição ficava reduzida a poucas letras */}
          {(!isEstorno && (onEditar || onEstornar)) && (
            <div className="flex items-center gap-1">
              {onEditar && (
                <Button
                  type="button" size="sm" variant="ghost"
                  className={`h-7 px-2 text-xs ${motivoEdicaoBloqueada ? "text-gray-400 dark:text-gray-500" : ""}`}
                  onClick={onEditar}
                  title={motivoEdicaoBloqueada ?? "Editar"}
                  aria-label="Editar"
                >
                  <Pencil size={13} className="sm:mr-1" /><span className="hidden sm:inline">Editar</span>
                </Button>
              )}
              {onEstornar && (
                <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onEstornar} title="Estornar" aria-label="Estornar">
                  <Undo2 size={13} className="sm:mr-1" /><span className="hidden sm:inline">Estornar</span>
                </Button>
              )}
            </div>
          )}
          {isEstorno && <Badge variant="outline" className="text-[10px] bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800">Estorno</Badge>}
          {isEstorno && onExcluirEstorno && (
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs text-red-600 dark:text-red-400" onClick={onExcluirEstorno}>
              <Trash2 size={13} className="mr-1" />Excluir
            </Button>
          )}
          {isParcelado && (
            <span className="text-xs text-gray-400 dark:text-gray-500">
              {transacao.parcelas}x de {fmt(valorParcela)}
            </span>
          )}
        </div>
      </div>

      {/* Rodapé parcelamento (com os detalhes abertos, a linha Parcelamento já diz isso) */}
      {isParcelado && !aberta && (
        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>Parcela {transacao.parcelaAtual} de {transacao.parcelas}</span>
            <span className="font-semibold">{fmt(valorParcela)} / parcela</span>
          </div>
        </div>
      )}

      {aberta && onAlternar && (
        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 cursor-auto" onClick={pararPropagacao} onKeyDown={pararPropagacao}>
          <MovimentacaoDetalhes
            mov={transacao}
            cartao={cartao}
            estabelecimento={estabelecimento}
            movimentacoes={movimentacoes}
            rotuloPagamento="Cartão"
            nomeContaOuCartao={cartao?.nome ?? null}
            bloqueada={!!motivoEdicaoBloqueada}
            origemForaDaLista="Compra de outra fatura"
            classeGrade="grid-cols-2 sm:grid-cols-3"
          />
        </div>
      )}
    </div>
  );
}
