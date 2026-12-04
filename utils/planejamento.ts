// utils/planejamento.ts
//
// Planejamento dos próximos meses (módulo criado em 04/12/2026, decisões do Diego):
// 12 meses à frente, a partir do mês atual; gastos variáveis estimados pela média;
// cartão de crédito contado no mês do vencimento da fatura (fluxo de caixa); saldo
// inicial = todas as contas ativas.
//
// Regras para não contar nada duas vezes:
//  - Lançamento com data futura fora do cartão já saiu do saldo ao ser criado (regra do
//    app, como na Agenda do dashboard): não entra de novo.
//  - Crédito: entra pelas faturas não pagas, no mês do vencimento (parcelas futuras já
//    estão nelas); fatura atrasada conta no mês atual. Recorrência no crédito entra no
//    mês do vencimento da fatura em que a ocorrência vai cair.
//  - Recorrência fora do crédito (dinheiro, PIX, débito): em cada ocorrência, pela regra do cron.
//  - Estimativa: média por categoria dos últimos meses completos, sem parcelas nem
//    recorrências (essas entram pelo valor exato), para gastos e também para receitas
//    (salário lançado à mão todo mês, por exemplo). No mês atual, só o que falta (média
//    menos o já lançado); item planejado da mesma categoria e sentido reduz a estimativa.
//  - Item planejado: vale para o seu mês; lançado, sai da projeção (virou transação);
//    de mês passado e não lançado, conta no mês atual.

import type { RecorrenciaAgenda } from "@/utils/agendaUtils";
import { calcularDataVencimento, calcularFaturaDaTransacao } from "@/utils/faturaUtils";

export const HORIZONTE_MESES = 12;
export const MESES_MEDIA = 6;

export type Sentido = "entrada" | "saida";
export type OrigemPrevisao = "fatura" | "recorrencia" | "estimativa" | "planejado";

export interface FaturaPlanejamento {
  cartaoId: number;
  nomeCartao: string;
  mes: number;
  ano: number;
  total: number;
  diaVencimento: number | null;
}

export interface CartaoPlanejamento {
  id: number;
  nome: string;
  tipo: "credito" | "debito";
  diaFechamento: number | null;
  diaVencimento: number | null;
}

export interface RecorrenciaPlanejamento extends RecorrenciaAgenda {
  cartaoId: number | null;
}

/** Lançamento variável (sem parcelas nem recorrências), para a média por categoria */
export interface GastoVariavel {
  tipo: string; // "saida" | "estorno" | "entrada"
  valor: number;
  data: string; // AAAA-MM-DD
  categoria: string | null;
}

export interface ItemPlanejado {
  id: string;
  grupoId: string | null;
  mes: string; // AAAA-MM-01
  tipo: Sentido;
  descricao: string;
  valor: number;
  categoria: string | null;
  realizado: boolean;
}

export interface LinhaPrevisao {
  id: string;
  origem: OrigemPrevisao;
  descricao: string;
  detalhe: string | null;
  categoria: string | null;
  data: string | null; // AAAA-MM-DD, quando conhecida
  valor: number; // sempre positivo; o sentido diz se entra ou sai
  sentido: Sentido;
  /** Item planejado que gerou a linha (editar, excluir, lançar) */
  item?: ItemPlanejado;
  /** Item lançado: aparece no mês, mas não soma (já é transação) */
  realizado?: boolean;
  /** Item de mês passado ainda não lançado, contado no mês atual */
  atrasado?: boolean;
}

export interface MesPlanejamento {
  mes: string; // AAAA-MM
  saldoInicial: number;
  entradas: number;
  saidas: number;
  resultado: number;
  saldoFinal: number;
  /** Parte das saídas que é estimativa pela média */
  estimativa: number;
  /** Parte das entradas que é estimativa pela média */
  estimativaEntradas: number;
  linhas: LinhaPrevisao[];
}

export interface MediaCategoria {
  categoria: string;
  media: number;
  sentido: Sentido;
}

export interface ResultadoPlanejamento {
  hoje: string;
  saldoAtual: number;
  meses: MesPlanejamento[];
  medias: MediaCategoria[];
  mesesConsiderados: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const iso = (ano: number, mes: number, dia: number) => `${ano}-${pad(mes)}-${pad(dia)}`;

/** "AAAA-MM" somado de n meses (n pode ser negativo) */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Os meses do horizonte: do mês de hoje até HORIZONTE_MESES - 1 à frente */
export function mesesDoHorizonte(hoje: string, horizonte = HORIZONTE_MESES): string[] {
  const inicio = hoje.slice(0, 7);
  return Array.from({ length: horizonte }, (_, i) => somarMeses(inicio, i));
}

/**
 * Datas em que o cron vai gerar a recorrência, de hoje até `ateMes` (inclusive).
 * Mesma regra de proximaOcorrencia (utils/agendaUtils.ts): dia do mês limitado ao
 * último dia, uma vez por mês, nunca antes de dataInicio nem de hoje, respeitando o
 * total de repetições.
 */
export function ocorrenciasRecorrencia(r: RecorrenciaAgenda, hoje: string, ateMes: string): string[] {
  if (!r.ativa) return [];
  let restantes = r.repeticoesTotal === null ? Infinity : r.repeticoesTotal - r.repeticoesGeradas;
  const inicio = r.dataInicio.slice(0, 10);
  const datas: string[] = [];
  let mes = hoje.slice(0, 7);
  while (mes <= ateMes && restantes > 0) {
    const [ano, m] = mes.split("-").map(Number);
    const data = iso(ano, m, Math.min(r.diaDoMes, ultimoDia(ano, m)));
    const jaGerada = r.ultimaGeracaoMes === m && r.ultimaGeracaoAno === ano;
    if (!jaGerada && data >= hoje && data >= inicio) {
      datas.push(data);
      restantes -= 1;
    }
    mes = somarMeses(mes, 1);
  }
  return datas;
}

const sentidoDe = (tipo: string): Sentido => (tipo === "entrada" ? "entrada" : "saida");
/** Valor com sinal dentro do sentido: estorno abate a categoria da compra */
const valorNoSentido = (g: GastoVariavel) => (g.tipo === "estorno" ? -g.valor : g.valor);
const chaveCategoria = (sentido: Sentido, categoria: string | null) => `${sentido}|${categoria || "Sem categoria"}`;

/**
 * Média mensal por categoria (e sentido) dos lançamentos variáveis nos `meses` meses
 * completos antes do mês de hoje, contando só a partir do primeiro lançamento (como em
 * gastosUtils). Estorno abate a categoria.
 */
export function mediaPorCategoria(lancamentos: GastoVariavel[], hoje: string, meses = MESES_MEDIA): { medias: MediaCategoria[]; mesesConsiderados: number } {
  const mesAtual = hoje.slice(0, 7);
  const primeiro = lancamentos.reduce<string | null>((min, g) => {
    const m = g.data.slice(0, 7);
    return min === null || m < min ? m : min;
  }, null);
  const base = new Set(
    Array.from({ length: meses }, (_, i) => somarMeses(mesAtual, -(i + 1))).filter((m) => primeiro !== null && m >= primeiro),
  );
  const soma = new Map<string, { sentido: Sentido; categoria: string; total: number }>();
  for (const g of lancamentos) {
    if (!base.has(g.data.slice(0, 7))) continue;
    const sentido = sentidoDe(g.tipo);
    const chave = chaveCategoria(sentido, g.categoria);
    const atual = soma.get(chave) ?? { sentido, categoria: g.categoria || "Sem categoria", total: 0 };
    atual.total += valorNoSentido(g);
    soma.set(chave, atual);
  }
  const medias = [...soma.values()]
    .map(({ sentido, categoria, total }) => ({ categoria, sentido, media: base.size ? r2(total / base.size) : 0 }))
    .filter((m) => m.media > 0)
    .sort((a, b) => b.media - a.media);
  return { medias, mesesConsiderados: base.size };
}

/** Já lançado no mês atual por categoria e sentido (a estimativa considera só o que falta) */
function lancadoNoMesAtual(lancamentos: GastoVariavel[], hoje: string): Map<string, number> {
  const mesAtual = hoje.slice(0, 7);
  const soma = new Map<string, number>();
  for (const g of lancamentos) {
    if (g.data.slice(0, 7) !== mesAtual) continue;
    const chave = chaveCategoria(sentidoDe(g.tipo), g.categoria);
    soma.set(chave, (soma.get(chave) ?? 0) + valorNoSentido(g));
  }
  return soma;
}

export function projetarPlanejamento(p: {
  hoje: string;
  saldoAtual: number;
  faturas: FaturaPlanejamento[];
  cartoes: CartaoPlanejamento[];
  recorrencias: RecorrenciaPlanejamento[];
  gastosVariaveis: GastoVariavel[];
  itens: ItemPlanejado[];
  horizonte?: number;
}): ResultadoPlanejamento {
  const meses = mesesDoHorizonte(p.hoje, p.horizonte);
  const mesAtual = meses[0];
  const ultimoMes = meses[meses.length - 1];
  const linhasPorMes = new Map<string, LinhaPrevisao[]>(meses.map((m) => [m, []]));
  const adicionar = (mes: string, linha: LinhaPrevisao) => linhasPorMes.get(mes)?.push(linha);
  const cartaoPorId = new Map(p.cartoes.map((c) => [c.id, c]));

  // Faturas não pagas: no mês do vencimento; atrasada (ou de mês passado) no mês atual
  for (const f of p.faturas) {
    if (f.total <= 0) continue;
    const venc = f.diaVencimento
      ? calcularDataVencimento(f.mes, f.ano, f.diaVencimento).toISOString().slice(0, 10)
      : iso(f.ano, f.mes, ultimoDia(f.ano, f.mes));
    const mes = venc.slice(0, 7) < mesAtual ? mesAtual : venc.slice(0, 7);
    adicionar(mes, {
      id: `fatura-${f.cartaoId}-${f.ano}-${f.mes}`,
      origem: "fatura",
      descricao: `Fatura ${f.nomeCartao}`,
      detalhe: `${pad(f.mes)}/${f.ano}${venc < p.hoje ? " · atrasada" : ""}`,
      categoria: null,
      data: venc,
      valor: r2(f.total),
      sentido: "saida",
    });
  }

  // Recorrências: crédito pela fatura; o resto na data da ocorrência
  for (const r of p.recorrencias) {
    const cartao = r.formaPagamento === "cartao" && r.cartaoId !== null ? cartaoPorId.get(r.cartaoId) : undefined;
    const noCredito = cartao?.tipo === "credito";
    for (const data of ocorrenciasRecorrencia(r, p.hoje, ultimoMes)) {
      let mes = data.slice(0, 7);
      let detalhe = r.categoria && r.descricao ? r.categoria : "Recorrente";
      if (noCredito && cartao) {
        const fatura = calcularFaturaDaTransacao(data, cartao.diaFechamento || 1);
        mes = `${fatura.ano}-${pad(fatura.mes)}`;
        detalhe = `Fatura ${cartao.nome} · lançada em ${data.slice(8, 10)}/${data.slice(5, 7)}`;
      }
      if (!linhasPorMes.has(mes)) continue;
      adicionar(mes, {
        id: `recorrencia-${r.id}-${data}`,
        origem: "recorrencia",
        descricao: r.descricao || r.categoria || "Recorrência",
        detalhe,
        categoria: r.categoria,
        data,
        valor: r2(Number(r.valor)),
        sentido: r.tipo,
      });
    }
  }

  // Itens planejados
  const planejadoPorMesCategoria = new Map<string, number>();
  for (const item of p.itens) {
    const doItem = item.mes.slice(0, 7);
    const atrasado = !item.realizado && doItem < mesAtual;
    const mes = atrasado ? mesAtual : doItem;
    if (!linhasPorMes.has(mes)) continue;
    adicionar(mes, {
      id: `planejado-${item.id}`,
      origem: "planejado",
      descricao: item.descricao,
      detalhe: item.realizado ? "Lançado" : atrasado ? `Planejado para ${doItem.slice(5, 7)}/${doItem.slice(0, 4)}` : null,
      categoria: item.categoria,
      data: null,
      valor: r2(item.valor),
      sentido: item.tipo,
      item,
      realizado: item.realizado,
      atrasado,
    });
    if (!item.realizado && item.categoria) {
      const chave = `${mes}|${chaveCategoria(item.tipo, item.categoria)}`;
      planejadoPorMesCategoria.set(chave, (planejadoPorMesCategoria.get(chave) ?? 0) + item.valor);
    }
  }

  // Estimativa dos lançamentos variáveis (gastos e receitas), por categoria
  const { medias, mesesConsiderados } = mediaPorCategoria(p.gastosVariaveis, p.hoje);
  const jaLancado = lancadoNoMesAtual(p.gastosVariaveis, p.hoje);
  for (const mes of meses) {
    for (const { categoria, media, sentido } of medias) {
      const chave = chaveCategoria(sentido, categoria);
      const descontos = (mes === mesAtual ? jaLancado.get(chave) ?? 0 : 0) + (planejadoPorMesCategoria.get(`${mes}|${chave}`) ?? 0);
      const valor = r2(Math.max(0, media - descontos));
      if (valor <= 0) continue;
      adicionar(mes, {
        id: `estimativa-${mes}-${chave}`,
        origem: "estimativa",
        descricao: categoria,
        detalhe: mes === mesAtual ? "Estimativa do que falta no mês" : "Estimativa pela média",
        categoria,
        data: null,
        valor,
        sentido,
      });
    }
  }

  // Saldos mês a mês
  let saldo = r2(p.saldoAtual);
  const resultado: MesPlanejamento[] = meses.map((mes) => {
    const linhas = (linhasPorMes.get(mes) ?? []).sort((a, b) => {
      const ordem: Record<OrigemPrevisao, number> = { planejado: 0, recorrencia: 1, fatura: 2, estimativa: 3 };
      return ordem[a.origem] - ordem[b.origem] || (a.data ?? "9").localeCompare(b.data ?? "9") || b.valor - a.valor;
    });
    const contam = linhas.filter((l) => !l.realizado);
    const entradas = r2(contam.filter((l) => l.sentido === "entrada").reduce((s, l) => s + l.valor, 0));
    const saidas = r2(contam.filter((l) => l.sentido === "saida").reduce((s, l) => s + l.valor, 0));
    const somaEstimativa = (sentido: Sentido) =>
      r2(contam.filter((l) => l.origem === "estimativa" && l.sentido === sentido).reduce((s, l) => s + l.valor, 0));
    const saldoInicial = saldo;
    saldo = r2(saldo + entradas - saidas);
    return {
      mes, saldoInicial, entradas, saidas, resultado: r2(entradas - saidas), saldoFinal: saldo,
      estimativa: somaEstimativa("saida"), estimativaEntradas: somaEstimativa("entrada"), linhas,
    };
  });

  return { hoje: p.hoje, saldoAtual: r2(p.saldoAtual), meses: resultado, medias, mesesConsiderados };
}

/** Nome do mês para a tela: "dez/2026" */
export function rotuloMes(mes: string): string {
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const [ano, m] = mes.split("-").map(Number);
  return `${nomes[m - 1]}/${ano}`;
}
