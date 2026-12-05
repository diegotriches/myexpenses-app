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
//  - Orçamento (etapa 2, 04/12/2026): teto mensal por categoria de despesa, o mesmo todo mês,
//    contando tudo da categoria pela data da compra (à vista, cartão, parcelas, recorrências).
//    Categoria com orçamento troca a média por "orçamento menos o que já se sabe" no mês:
//    lançamentos com data no mês (inclui parcelas futuras e o já gasto no mês atual),
//    recorrências que ainda vão ocorrer no mês e itens planejados.
//    Valor por mês (05/12/2026): o orçamento continua com um valor base, e meses
//    específicos podem ter outro valor (`valoresMes`, ex.: Presentes maior em dezembro);
//    vale na projeção, no acompanhamento do mês atual e no realizado dos meses passados.
//  - Simulação de compra (etapa 3): parcelas divididas como na gravação (distribuirValor),
//    uma por mês a partir da data; no crédito, cada uma no mês do vencimento da fatura em
//    que cai; na conta, no mês da data. Soma por cima de tudo, sem mexer nas estimativas
//    ("e se eu comprar isto além do normal?"), e nada é gravado.
//  - Categorias fora da estimativa (05/12/2026): o usuário tira da média categorias
//    esporádicas (receita de Investimentos, compra pontual de Utensílios). Elas deixam de
//    ter linha de estimativa; o que já se sabe delas (recorrências, parcelas, itens
//    planejados) continua contando. Categoria com orçamento segue pelo orçamento.
//  - Metas de economia (05/12/2026): cada meta aponta para contas e aplicações onde o
//    dinheiro fica guardado; o progresso é o saldo real delas. As contas ativas das metas
//    saem do saldo da projeção (dinheiro separado, não disponível), e o que falta é
//    dividido pelos meses até o prazo (mês atual incluído) e entra como saída mensal
//    ("reserva"). O plano não cabe se o saldo disponível fica negativo até o prazo.
//  - Planejado x realizado (etapa 3): últimos meses completos, sem foto da projeção:
//    entradas e gastos reais pela data da compra, orçado x gasto nas categorias com
//    orçamento (o orçamento não tem histórico: vale o valor atual) e os itens planejados
//    de cada mês, lançados ou não.

import type { RecorrenciaAgenda } from "@/utils/agendaUtils";
import { calcularDataVencimento, calcularFaturaDaTransacao, distribuirValor } from "@/utils/faturaUtils";
import { adicionarMeses } from "@/utils/dateUtils";
import { formatarMoeda } from "@/utils/formatadores";

export const HORIZONTE_MESES = 12;
export const MESES_MEDIA = 6;

export type Sentido = "entrada" | "saida";
export type OrigemPrevisao = "fatura" | "recorrencia" | "estimativa" | "planejado" | "simulacao" | "meta";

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

/** Lançamento registrado, para as médias por categoria e o acompanhamento do orçamento */
export interface GastoVariavel {
  tipo: string; // "saida" | "estorno" | "entrada"
  valor: number;
  data: string; // AAAA-MM-DD
  categoria: string | null;
  /** Parcela ou recorrência: conta no orçamento, mas não na média (entra pelo valor exato) */
  fixo?: boolean;
}

/** Compra simulada na projeção: nada é gravado */
export interface SimulacaoCompra {
  descricao: string;
  /** Valor total (parcelado: a soma das parcelas) */
  valor: number;
  parcelas: number;
  /** Data da compra (a primeira parcela), AAAA-MM-DD */
  data: string;
  /** credito: parcelas pelas faturas do cartão; conta: à vista ou parcelas debitadas da conta */
  forma: "credito" | "conta";
  cartaoId: number | null;
  categoria: string | null;
}

export interface ParcelaSimulada {
  parcela: number;
  /** Data da parcela (compra + n meses) */
  data: string;
  /** Mês em que o dinheiro sai: vencimento da fatura no crédito; o da data na conta */
  mes: string;
  valor: number;
}

/** Teto mensal de uma categoria de despesa: valor base e, se houver, outro valor em meses específicos */
export interface Orcamento {
  categoria: string;
  valor: number;
  /** "AAAA-MM" → valor daquele mês, no lugar do base */
  valoresMes?: Record<string, number>;
}

/** Orçamento que vale no mês ("AAAA-MM"): o do mês, se houver, senão o base */
export function valorOrcamentoNoMes(o: Orcamento, mes: string): number {
  const doMes = o.valoresMes?.[mes];
  return doMes !== undefined && doMes > 0 ? doMes : o.valor;
}

/** Orçamento no mês atual: quanto já foi gasto e quanto já está previsto até o fim do mês */
export interface AcompanhamentoOrcamento {
  categoria: string;
  /** Orçamento que vale no mês atual (o do mês, se houver, senão o base) */
  orcamento: number;
  /** Valor base, dos meses sem valor próprio */
  padrao: number;
  /** Meses com valor próprio ("AAAA-MM" → valor), inclusive passados */
  valoresMes: Record<string, number>;
  gasto: number;
  /** Gasto + recorrências que ainda vão ocorrer no mês + itens planejados */
  previsto: number;
  /** gasto ÷ orçamento × 100 */
  percentual: number;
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
  /** Estimativa pelo orçamento da categoria (no lugar da média) */
  porOrcamento?: boolean;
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
  /** Tirada da estimativa pelo usuário (a média aparece, mas não entra na projeção) */
  fora?: boolean;
}

/** Categoria que o usuário tirou da estimativa pela média, num sentido */
export interface ForaDaEstimativa {
  categoria: string;
  sentido: Sentido;
}

/** Categoria com orçamento num mês que já passou */
export interface CategoriaRealizada {
  categoria: string;
  /** Orçamento do mês: o valor daquele mês, se houver, senão o base atual (não há histórico do base) */
  orcamento: number;
  gasto: number;
  percentual: number;
}

/** Um mês completo: o que de fato entrou e saiu, contra o orçamento e os itens planejados */
export interface MesRealizado {
  mes: string; // AAAA-MM
  /** Receitas lançadas no mês */
  entradas: number;
  /** Gastos do mês pela data da compra (estorno abate), inclusive cartão e parcelas */
  saidas: number;
  resultado: number;
  categorias: CategoriaRealizada[];
  itens: ItemPlanejado[];
}

/** Meta de economia com o que já está guardado nas contas e aplicações dela */
export interface MetaEconomia {
  id: string;
  nome: string;
  valorAlvo: number;
  prazo: string; // AAAA-MM
  /** Saldo das contas ativas da meta: já está no saldo das contas e sai do disponível */
  guardadoEmContas: number;
  /** Aplicações não resgatadas e contas inativas da meta: fora do saldo das contas */
  guardadoFora: number;
  contaIds: string[];
  aplicacaoIds: string[];
}

export type StatusMeta = "atingida" | "no_caminho" | "apertado" | "vencida";

export interface SituacaoMeta extends MetaEconomia {
  guardado: number;
  falta: number;
  /** guardado ÷ alvo × 100, até 100 */
  percentual: number;
  /** Meses do atual até o prazo, os dois incluídos (0 se o prazo já passou) */
  mesesRestantes: number;
  /** Quanto guardar por mês até o prazo (o maior valor, se a divisão não for exata) */
  aporteMensal: number;
  status: StatusMeta;
  /** Primeiro mês, até o prazo, em que o saldo disponível fica negativo */
  mesNegativo: string | null;
}

export interface ResultadoPlanejamento {
  hoje: string;
  /** Saldo das contas ativas, sem as contas das metas */
  saldoAtual: number;
  /** Saldo das contas ativas das metas, tirado do saldo da projeção */
  reservadoMetas: number;
  metas: SituacaoMeta[];
  meses: MesPlanejamento[];
  medias: MediaCategoria[];
  mesesConsiderados: number;
  /** Orçamentos no mês atual, do mais gasto (percentual) para o menos */
  orcamentos: AcompanhamentoOrcamento[];
  /** Média de tudo o que se gastou por categoria (inclui parcelas e recorrências): sugestão de orçamento */
  mediasTotais: MediaCategoria[];
  /** Últimos meses completos, do mais recente para o mais antigo (planejado x realizado) */
  historico: MesRealizado[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const iso = (ano: number, mes: number, dia: number) => `${ano}-${pad(mes)}-${pad(dia)}`;

/** Quantos meses de `de` até `ate` ("AAAA-MM"; negativo se `ate` vem antes) */
export function mesesEntre(de: string, ate: string): number {
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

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
export function mediaPorCategoria(
  todos: GastoVariavel[],
  hoje: string,
  meses = MESES_MEDIA,
  incluirFixos = false,
): { medias: MediaCategoria[]; mesesConsiderados: number } {
  const lancamentos = incluirFixos ? todos : todos.filter((g) => !g.fixo);
  const mesAtual = hoje.slice(0, 7);
  // Os meses contam desde o primeiro lançamento de qualquer tipo (quando o app começou a ser usado)
  const primeiro = todos.reduce<string | null>((min, g) => {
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
    if (g.fixo || g.data.slice(0, 7) !== mesAtual) continue;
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
  orcamentos?: Orcamento[];
  foraDaEstimativa?: ForaDaEstimativa[];
  simulacao?: SimulacaoCompra | null;
  metas?: MetaEconomia[];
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

  // Recorrências: crédito pela fatura; o resto na data da ocorrência. Para o orçamento,
  // a ocorrência conta no mês da data (como uma compra), mesmo no crédito
  const recorrenciaPorMesCategoria = new Map<string, number>();
  for (const r of p.recorrencias) {
    const cartao = r.formaPagamento === "cartao" && r.cartaoId !== null ? cartaoPorId.get(r.cartaoId) : undefined;
    const noCredito = cartao?.tipo === "credito";
    for (const data of ocorrenciasRecorrencia(r, p.hoje, ultimoMes)) {
      if (r.tipo === "saida") {
        const chaveOrc = `${data.slice(0, 7)}|${chaveCategoria("saida", r.categoria)}`;
        recorrenciaPorMesCategoria.set(chaveOrc, (recorrenciaPorMesCategoria.get(chaveOrc) ?? 0) + Number(r.valor));
      }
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

  // Lançamentos já registrados por mês e categoria (todos, inclusive parcelas futuras)
  const lancadoPorMesCategoria = new Map<string, number>();
  for (const g of p.gastosVariaveis) {
    if (sentidoDe(g.tipo) !== "saida" || g.data.slice(0, 7) < mesAtual) continue;
    const chave = `${g.data.slice(0, 7)}|${chaveCategoria("saida", g.categoria)}`;
    lancadoPorMesCategoria.set(chave, (lancadoPorMesCategoria.get(chave) ?? 0) + valorNoSentido(g));
  }
  const orcamentoPorChave = new Map((p.orcamentos ?? []).filter((o) => o.valor > 0).map((o) => [chaveCategoria("saida", o.categoria), o]));
  /** O que já se sabe de uma categoria num mês: lançado + recorrências que faltam + planejado */
  const conhecido = (mes: string, chave: string) => ({
    lancado: lancadoPorMesCategoria.get(`${mes}|${chave}`) ?? 0,
    recorrencias: recorrenciaPorMesCategoria.get(`${mes}|${chave}`) ?? 0,
    planejado: planejadoPorMesCategoria.get(`${mes}|${chave}`) ?? 0,
  });

  // Estimativa: categoria com orçamento usa o orçamento; as demais, a média
  const foraDaMedia = new Set((p.foraDaEstimativa ?? []).map((f) => chaveCategoria(f.sentido, f.categoria)));
  const { medias: mediasCalculadas, mesesConsiderados } = mediaPorCategoria(p.gastosVariaveis, p.hoje);
  // As fora da estimativa continuam na lista (a tela mostra a média), marcadas
  const medias = mediasCalculadas.map((m) => (foraDaMedia.has(chaveCategoria(m.sentido, m.categoria)) ? { ...m, fora: true } : m));
  const jaLancado = lancadoNoMesAtual(p.gastosVariaveis, p.hoje);
  for (const mes of meses) {
    for (const [chave, o] of orcamentoPorChave) {
      const c = conhecido(mes, chave);
      const teto = valorOrcamentoNoMes(o, mes);
      const valor = r2(Math.max(0, teto - c.lancado - c.recorrencias - c.planejado));
      if (valor <= 0) continue;
      adicionar(mes, {
        id: `orcamento-${mes}-${chave}`,
        origem: "estimativa",
        descricao: o.categoria,
        detalhe: `Restante do orçamento de ${formatarMoeda(teto)}${teto !== o.valor ? " (valor deste mês)" : ""}`,
        categoria: o.categoria,
        data: null,
        valor,
        sentido: "saida",
        porOrcamento: true,
      });
    }
    for (const { categoria, media, sentido, fora } of medias) {
      const chave = chaveCategoria(sentido, categoria);
      if (fora || orcamentoPorChave.has(chave)) continue;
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

  // Compra simulada: soma por cima de tudo, sem mexer nas estimativas
  if (p.simulacao) {
    const sim = p.simulacao;
    const cartao = sim.forma === "credito" ? p.cartoes.find((c) => c.id === sim.cartaoId) : undefined;
    const lista = parcelasSimuladas(sim, p.cartoes);
    for (const parcela of lista) {
      if (!linhasPorMes.has(parcela.mes)) continue;
      const partes = [
        lista.length > 1 ? `parcela ${parcela.parcela}/${lista.length}` : "à vista",
        cartao ? `fatura ${cartao.nome}` : "conta",
      ];
      adicionar(parcela.mes, {
        id: `simulacao-${parcela.parcela}`,
        origem: "simulacao",
        descricao: sim.descricao || "Compra simulada",
        detalhe: partes.join(" · "),
        categoria: sim.categoria,
        data: parcela.data,
        valor: parcela.valor,
        sentido: "saida",
      });
    }
  }

  // Metas: o que falta, dividido pelos meses até o prazo (mês atual incluído), sai como reserva
  const metasCalculadas = (p.metas ?? []).map((m) => {
    const guardado = r2(m.guardadoEmContas + m.guardadoFora);
    const falta = r2(Math.max(0, m.valorAlvo - guardado));
    const mesesRestantes = m.prazo >= mesAtual ? mesesEntre(mesAtual, m.prazo) + 1 : 0;
    const aportes = falta > 0 && mesesRestantes > 0 ? distribuirValor(Math.round(falta * 100), mesesRestantes).map(Number) : [];
    aportes.forEach((valor, i) => {
      const mes = somarMeses(mesAtual, i);
      if (!linhasPorMes.has(mes) || valor <= 0) return;
      adicionar(mes, {
        id: `meta-${m.id}-${i}`,
        origem: "meta",
        descricao: m.nome,
        detalhe: aportes.length > 1 ? `${i + 1}/${aportes.length}` : null,
        categoria: null,
        data: null,
        valor,
        sentido: "saida",
      });
    });
    return { m, guardado, falta, mesesRestantes, aporteMensal: aportes[0] ?? 0 };
  });
  const reservadoMetas = r2((p.metas ?? []).reduce((s, m) => s + m.guardadoEmContas, 0));

  // Saldos mês a mês (as contas das metas ficam de fora: é dinheiro separado)
  let saldo = r2(p.saldoAtual - reservadoMetas);
  const resultado: MesPlanejamento[] = meses.map((mes) => {
    const linhas = (linhasPorMes.get(mes) ?? []).sort((a, b) => {
      const ordem: Record<OrigemPrevisao, number> = { simulacao: -1, planejado: 0, meta: 1, recorrencia: 2, fatura: 3, estimativa: 4 };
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

  // Acompanhamento do mês atual
  const orcamentos: AcompanhamentoOrcamento[] = [...orcamentoPorChave].map(([chave, o]) => {
    const c = conhecido(mesAtual, chave);
    const gasto = r2(c.lancado);
    const teto = valorOrcamentoNoMes(o, mesAtual);
    return {
      categoria: o.categoria,
      orcamento: r2(teto),
      padrao: r2(o.valor),
      valoresMes: o.valoresMes ?? {},
      gasto,
      previsto: r2(gasto + c.recorrencias + c.planejado),
      percentual: teto > 0 ? Math.round((gasto / teto) * 100) : 0,
    };
  }).sort((a, b) => b.percentual - a.percentual || a.categoria.localeCompare(b.categoria));

  const mediasTotais = mediaPorCategoria(p.gastosVariaveis, p.hoje, MESES_MEDIA, true).medias.filter((m) => m.sentido === "saida");

  const historico = realizadoPorMes(p.gastosVariaveis, p.orcamentos ?? [], p.itens, p.hoje);

  const metas: SituacaoMeta[] = metasCalculadas.map(({ m, guardado, falta, mesesRestantes, aporteMensal }) => {
    const mesNegativo = falta > 0 && mesesRestantes > 0
      ? resultado.find((r) => r.mes <= m.prazo && r.saldoFinal < 0)?.mes ?? null
      : null;
    const status: StatusMeta = falta <= 0 ? "atingida" : mesesRestantes === 0 ? "vencida" : mesNegativo ? "apertado" : "no_caminho";
    return {
      ...m,
      guardado,
      falta,
      percentual: m.valorAlvo > 0 ? Math.min(100, Math.floor((guardado / m.valorAlvo) * 100)) : 0,
      mesesRestantes,
      aporteMensal,
      status,
      mesNegativo,
    };
  }).sort((a, b) => a.prazo.localeCompare(b.prazo) || a.nome.localeCompare(b.nome));

  return {
    hoje: p.hoje, saldoAtual: r2(p.saldoAtual - reservadoMetas), reservadoMetas, metas,
    meses: resultado, medias, mesesConsiderados, orcamentos, mediasTotais, historico,
  };
}

/**
 * Planejado x realizado dos `meses` meses completos antes do mês de hoje, do mais recente
 * para o mais antigo. Não usa foto da projeção: compara com o orçamento (o valor do mês, se houver, senão o base atual) e com
 * os itens planejados de cada mês.
 */
export function realizadoPorMes(
  lancamentos: GastoVariavel[],
  orcamentos: Orcamento[],
  itens: ItemPlanejado[],
  hoje: string,
  meses = MESES_MEDIA,
): MesRealizado[] {
  const mesAtual = hoje.slice(0, 7);
  const tetos = orcamentos.filter((o) => o.valor > 0);
  return Array.from({ length: meses }, (_, i) => somarMeses(mesAtual, -(i + 1))).map((mes) => {
    const doMes = lancamentos.filter((g) => g.data.slice(0, 7) === mes);
    const entradas = r2(doMes.filter((g) => g.tipo === "entrada").reduce((s, g) => s + g.valor, 0));
    const saidas = r2(doMes.filter((g) => g.tipo !== "entrada").reduce((s, g) => s + valorNoSentido(g), 0));
    const categorias = tetos.map((o) => {
      const gasto = r2(doMes
        .filter((g) => g.tipo !== "entrada" && (g.categoria || "Sem categoria") === o.categoria)
        .reduce((s, g) => s + valorNoSentido(g), 0));
      const teto = valorOrcamentoNoMes(o, mes);
      return { categoria: o.categoria, orcamento: r2(teto), gasto, percentual: Math.round((gasto / teto) * 100) };
    }).sort((a, b) => b.percentual - a.percentual || a.categoria.localeCompare(b.categoria));
    return {
      mes,
      entradas,
      saidas,
      resultado: r2(entradas - saidas),
      categorias,
      itens: itens.filter((it) => it.mes.slice(0, 7) === mes),
    };
  });
}

/** Parcelas da compra simulada, com o mês em que cada uma sai do caixa */
export function parcelasSimuladas(sim: SimulacaoCompra, cartoes: CartaoPlanejamento[]): ParcelaSimulada[] {
  const parcelas = Math.max(1, Math.trunc(sim.parcelas));
  const valores = distribuirValor(Math.round(sim.valor * 100), parcelas).map(Number);
  const cartao = sim.forma === "credito" && sim.cartaoId !== null ? cartoes.find((c) => c.id === sim.cartaoId) : undefined;
  return valores.map((valor, i) => {
    const data = adicionarMeses(new Date(`${sim.data}T00:00:00Z`), i).toISOString().slice(0, 10);
    let mes = data.slice(0, 7);
    if (cartao) {
      const fatura = calcularFaturaDaTransacao(data, cartao.diaFechamento || 1);
      mes = `${fatura.ano}-${pad(fatura.mes)}`;
    }
    return { parcela: i + 1, data, mes, valor };
  });
}

/** Situação de um orçamento pelo percentual gasto: aviso a partir de 80%, estourado acima de 100% */
export function situacaoOrcamento(percentual: number): "ok" | "atencao" | "estourado" {
  if (percentual > 100) return "estourado";
  if (percentual >= 80) return "atencao";
  return "ok";
}

/** Nome do mês para a tela: "dez/2026" */
export function rotuloMes(mes: string): string {
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const [ano, m] = mes.split("-").map(Number);
  return `${nomes[m - 1]}/${ano}`;
}
