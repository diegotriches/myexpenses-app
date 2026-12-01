// utils/propostaMovimentacao.ts
//
// Proposta de movimentação montada pelo assistente com IA (fase de ações com
// confirmação, 30/11/2026). O modelo nunca grava: ele só propõe, o servidor confere
// e resolve os nomes (categoria, conta, cartão, estabelecimento), a tela mostra um
// cartão e só o clique do usuário em "Confirmar" grava, pelo mesmo caminho do
// formulário (buildCreateTransacoesFromForm + POST /api/transacoes). "Abrir no
// formulário" leva a proposta para o formulário completo como rascunho.

import type { CreateTransacaoDTO } from "@/types/transacao";
import { buildCreateTransacoesFromForm } from "@/utils/formMovimentacao";
import { formatarMoeda } from "@/utils/formatadores";

export interface PropostaMovimentacao {
  id: string;
  tipo: "entrada" | "saida";
  descricao: string;
  /** Valor total (numa compra parcelada, a soma das parcelas) */
  valor: number;
  data: string; // AAAA-MM-DD
  categoria: string;
  formaPagamento: "dinheiro" | "pix" | "cartao";
  contaId: string | null;
  contaNome: string | null;
  cartaoId: number | null;
  cartaoNome: string | null;
  cartaoTipo: "credito" | "debito" | null;
  /** 1 = à vista; mais que 1 só no cartão de crédito */
  parcelas: number;
  estabelecimentoId: string | null;
  estabelecimentoNome: string | null;
}

/** Valores iniciais do formulário de movimentação nova (mesmos nomes de campo do formulário) */
export interface RascunhoMovimentacao {
  tipo?: "entrada" | "saida";
  descricao?: string;
  valor?: string;
  data?: string;
  categoria?: string;
  formaPagamento?: "dinheiro" | "pix" | "cartao";
  contaId?: string;
  cartaoId?: string;
  parcelado?: boolean;
  parcelas?: number;
  estabelecimentoId?: string;
}

/** O que a API recebe, montado exatamente como o formulário monta (parcelas com distribuirValor) */
export function propostaParaTransacoes(p: PropostaMovimentacao): CreateTransacaoDTO[] {
  const parcelado = p.formaPagamento === "cartao" && p.parcelas > 1;
  const itens = buildCreateTransacoesFromForm({
    form: {
      contaId: p.contaId ?? "",
      tipo: p.tipo,
      categoria: p.categoria,
      valor: String(p.valor),
      data: p.data,
      descricao: p.descricao,
      formaPagamento: p.formaPagamento,
      cartaoId: p.cartaoId !== null ? String(p.cartaoId) : undefined,
      parcelas: parcelado ? p.parcelas : 1,
      repeticoes: 1,
      parcelado,
      recorrente: false,
    },
    contaId: p.contaId ?? "",
  });
  return itens.map((t) => ({ ...t, estabelecimentoId: p.estabelecimentoId ?? undefined }));
}

export function propostaParaRascunho(p: PropostaMovimentacao): RascunhoMovimentacao {
  const parcelado = p.formaPagamento === "cartao" && p.parcelas > 1;
  return {
    tipo: p.tipo,
    descricao: p.descricao,
    valor: String(p.valor),
    data: p.data,
    categoria: p.categoria,
    formaPagamento: p.formaPagamento,
    contaId: p.contaId ?? "",
    cartaoId: p.cartaoId !== null ? String(p.cartaoId) : "",
    parcelado,
    parcelas: parcelado ? p.parcelas : 1,
    estabelecimentoId: p.estabelecimentoId ?? "",
  };
}

/** O que o usuário fez com o cartão da proposta (só na tela) */
export type EstadoProposta = "pendente" | "salvando" | "confirmada" | "cancelada" | "formulario";

/**
 * Nota que vai junto da mensagem do assistente na próxima pergunta, para o modelo
 * saber o que aconteceu com a proposta (a conversa mandada ao servidor é só texto).
 */
export function notaDaProposta(p: PropostaMovimentacao, estado: EstadoProposta): string {
  const situacao = {
    pendente: "ainda não confirmada pelo usuário",
    salvando: "ainda não confirmada pelo usuário",
    confirmada: "confirmada e gravada pelo usuário",
    cancelada: "cancelada pelo usuário",
    formulario: "levada ao formulário completo, onde o usuário termina (não se sabe se salvou)",
  }[estado];
  return `[Tela: proposta "${p.descricao}" de ${formatarMoeda(p.valor)}${p.parcelas > 1 ? ` em ${p.parcelas}x` : ""} ${situacao}]`;
}

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export type ResultadoBusca<T> =
  | { ok: true; item: T }
  | { ok: false; motivo: "nenhum" | "varios"; opcoes: string[] };

/**
 * Acha um item do cadastro pelo nome que o modelo escreveu: igual (sem acento e sem
 * diferenciar maiúsculas) ou, se nenhum for igual, o único que contém o texto.
 * Nenhum ou mais de um: devolve as opções, para o assistente perguntar ao usuário.
 */
export function buscarPorNome<T extends { nome: string }>(texto: string, lista: T[]): ResultadoBusca<T> {
  const alvo = normalizar(texto);
  const iguais = lista.filter((i) => normalizar(i.nome) === alvo);
  if (iguais.length === 1) return { ok: true, item: iguais[0] };
  const parecidos = iguais.length > 1 ? iguais : lista.filter((i) => alvo && normalizar(i.nome).includes(alvo));
  if (parecidos.length === 1) return { ok: true, item: parecidos[0] };
  return {
    ok: false,
    motivo: parecidos.length > 1 ? "varios" : "nenhum",
    opcoes: (parecidos.length > 1 ? parecidos : lista).map((i) => i.nome),
  };
}
