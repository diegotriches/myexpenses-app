"use client";

import { AlertCircle, Ban, Check, CreditCard, ExternalLink, Loader2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMoeda } from "@/hooks/useMoeda";
import { formatarDataParaExibicao } from "@/utils/dateUtils";
import type { PropostaMovimentacao } from "@/utils/propostaMovimentacao";
import type { SituacaoProposta } from "@/hooks/useConversaAssistente";
import { cn } from "@/lib/utils";

interface Props {
  proposta: PropostaMovimentacao;
  situacao: SituacaoProposta;
  /** Ainda chegando na resposta: mostra sem os botões */
  provisoria?: boolean;
  onConfirmar: () => void;
  onAbrirFormulario: () => void;
  onCancelar: () => void;
}

const FORMA: Record<PropostaMovimentacao["formaPagamento"], string> = { dinheiro: "Dinheiro", pix: "PIX", cartao: "Cartão" };

/**
 * Movimentação preparada pelo assistente. Nada é gravado até o usuário clicar em
 * Confirmar; "Abrir no formulário" leva os dados ao formulário completo.
 */
export default function CartaoProposta({ proposta: p, situacao, provisoria, onConfirmar, onAbrirFormulario, onCancelar }: Props) {
  const fmt = useMoeda();
  const { estado, erro } = situacao;
  const saida = p.tipo === "saida";
  const parcelado = p.parcelas > 1;
  const pagamento = p.formaPagamento === "cartao"
    ? `${p.cartaoTipo === "debito" ? "Débito" : "Crédito"} · ${p.cartaoNome ?? ""}${parcelado ? ` · ${p.parcelas}x` : ""}`
    : `${FORMA[p.formaPagamento]} · ${p.contaNome ?? ""}`;
  const encerrada = estado === "confirmada" || estado === "cancelada" || estado === "formulario";

  const linhas: [string, string][] = [
    ["Data", formatarDataParaExibicao(p.data)],
    ["Categoria", p.categoria],
    ["Pagamento", pagamento],
    ...(p.estabelecimentoNome ? [["Estabelecimento", p.estabelecimentoNome] as [string, string]] : []),
  ];

  return (
    <div
      className={cn(
        "w-full max-w-sm rounded-xl border bg-white p-3 shadow-sm dark:bg-gray-900",
        estado === "confirmada" ? "border-emerald-300 dark:border-emerald-800"
          : estado === "cancelada" ? "border-gray-200 opacity-70 dark:border-gray-800"
            : "border-violet-200 dark:border-violet-900",
      )}
      aria-label={`${saida ? "Despesa" : "Receita"} proposta: ${p.descricao}`}
    >
      <div className="flex items-start gap-2.5">
        <div className={cn("rounded-full p-1.5", saida ? "bg-red-50 dark:bg-red-950/40" : "bg-emerald-50 dark:bg-emerald-950/40")}>
          {p.formaPagamento === "cartao"
            ? <CreditCard className={cn("h-4 w-4", saida ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400")} />
            : <Wallet className={cn("h-4 w-4", saida ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400")} />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            {saida ? "Despesa" : "Receita"} para confirmar
          </p>
          <p className="truncate font-medium text-gray-900 dark:text-white">{p.descricao}</p>
        </div>
        <div className="text-right">
          <p className={cn("font-semibold tabular-nums", saida ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400")}>
            {saida ? "−" : "+"}{fmt(p.valor)}
          </p>
          {parcelado && <p className="text-[11px] text-gray-500 dark:text-gray-400">{p.parcelas}x de ~{fmt(p.valor / p.parcelas)}</p>}
        </div>
      </div>

      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="contents">
            <dt className="text-gray-500 dark:text-gray-400">{rotulo}</dt>
            <dd className="min-w-0 truncate text-gray-800 dark:text-gray-200">{valor}</dd>
          </div>
        ))}
      </dl>

      {erro && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300" role="alert">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          {erro}
        </p>
      )}

      {encerrada ? (
        <p className={cn(
          "mt-2.5 flex items-center gap-1.5 text-xs font-medium",
          estado === "confirmada" ? "text-emerald-700 dark:text-emerald-400" : "text-gray-500 dark:text-gray-400",
        )}>
          {estado === "confirmada" && <><Check className="h-3.5 w-3.5" /> Lançamento salvo</>}
          {estado === "cancelada" && <><Ban className="h-3.5 w-3.5" /> Cancelado</>}
          {estado === "formulario" && <><ExternalLink className="h-3.5 w-3.5" /> Aberto no formulário</>}
        </p>
      ) : !provisoria && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            className="bg-blue-700 text-white hover:bg-blue-800"
            onClick={onConfirmar}
            disabled={estado === "salvando"}
          >
            {estado === "salvando" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Confirmar
          </Button>
          <Button size="sm" variant="outline" onClick={onAbrirFormulario} disabled={estado === "salvando"} aria-label="Abrir no formulário">
            <span className="sm:hidden">Formulário</span>
            <span className="hidden sm:inline">Abrir no formulário</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancelar} disabled={estado === "salvando"}>
            Cancelar
          </Button>
        </div>
      )}
    </div>
  );
}
