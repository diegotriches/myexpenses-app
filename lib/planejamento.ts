// lib/planejamento.ts
//
// Reúne os dados do usuário e calcula a projeção dos próximos meses. A regra fica em
// utils/planejamento.ts (pura, com testes); aqui só se busca e se converte.

import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  aplicacoes, cartoes, contas, estimativaExclusoes, faturas, metasEconomia, metasEconomiaVinculos, orcamentos, planejamentoItens, recorrencias, transacoes,
} from "@/db/schema";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { intervaloMesUtc } from "@/utils/dateUtils";
import {
  HORIZONTE_MESES, MESES_MEDIA, projetarPlanejamento,
  type CartaoPlanejamento, type GastoVariavel, type ItemPlanejado, type RecorrenciaPlanejamento, type ResultadoPlanejamento,
  type MetaEconomia, type SimulacaoCompra,
} from "@/utils/planejamento";

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Projeção dos próximos meses; com `simulacao`, inclui a compra simulada (nada é gravado) */
export async function calcularPlanejamento(userId: string, simulacao?: SimulacaoCompra | null): Promise<ResultadoPlanejamento> {
  const hoje = hojeBrt();
  const [ano, mes] = hoje.split("-").map(Number);
  // Lançamentos dos meses da média até o fim do horizonte: a média usa os meses passados;
  // o mês atual e os futuros (parcelas já lançadas) entram no orçamento
  const { inicio } = intervaloMesUtc(ano, mes, MESES_MEDIA);
  const { fimExclusivo } = intervaloMesUtc(ano, mes + HORIZONTE_MESES - 1);

  const [contasUsuario, cartoesUsuario, faturasAbertas, recorrenciasAtivas, gastos, itens, tetos, exclusoes, metas, vinculos, aplicacoesAtivas] = await Promise.all([
    db.select({ id: contas.id, saldo: contas.saldoAtual, ativo: contas.ativo }).from(contas).where(eq(contas.userId, userId)),
    db.select().from(cartoes).where(eq(cartoes.userId, userId)),
    db.select().from(faturas).where(and(eq(faturas.userId, userId), eq(faturas.paga, false))),
    db.select().from(recorrencias).where(and(eq(recorrencias.userId, userId), eq(recorrencias.ativa, true))),
    // Gastos e receitas; parcela e recorrência ficam marcadas como fixas (contam no orçamento,
    // não na média, porque entram na projeção pelo valor exato)
    db.select({
      tipo: transacoes.tipo, valor: transacoes.valor, data: transacoes.data, categoria: transacoes.categoria,
      parcelado: transacoes.parcelado, recorrente: transacoes.recorrente,
      origemRecorrenciaId: transacoes.origemRecorrenciaId, recorrenciaId: transacoes.recorrenciaId,
    })
      .from(transacoes)
      .where(and(
        eq(transacoes.userId, userId),
        gte(transacoes.data, inicio),
        lt(transacoes.data, fimExclusivo),
        inArray(transacoes.tipo, ["saida", "estorno", "entrada"]),
      )),
    db.select().from(planejamentoItens).where(eq(planejamentoItens.userId, userId)).orderBy(asc(planejamentoItens.mes)),
    db.select({ categoria: orcamentos.categoria, valor: orcamentos.valor, valoresMes: orcamentos.valoresMes }).from(orcamentos).where(eq(orcamentos.userId, userId)),
    db.select({ categoria: estimativaExclusoes.categoria, sentido: estimativaExclusoes.sentido }).from(estimativaExclusoes).where(eq(estimativaExclusoes.userId, userId)),
    db.select().from(metasEconomia).where(eq(metasEconomia.userId, userId)),
    db.select().from(metasEconomiaVinculos).where(eq(metasEconomiaVinculos.userId, userId)),
    db.select({ id: aplicacoes.id, valorAtual: aplicacoes.valorAtual }).from(aplicacoes)
      .where(and(eq(aplicacoes.userId, userId), eq(aplicacoes.resgatada, false))),
  ]);

  // Metas: contas ativas vinculadas saem do disponível; aplicações e contas inativas já estão fora
  const contaPorId = new Map(contasUsuario.map((c) => [c.id, c]));
  const aplicacaoPorId = new Map(aplicacoesAtivas.map((a) => [a.id, Number(a.valorAtual)]));
  const listaMetas: MetaEconomia[] = metas.map((m) => {
    const daMeta = vinculos.filter((v) => v.metaId === m.id);
    const contaIds = daMeta.flatMap((v) => (v.contaId ? [v.contaId] : []));
    const aplicacaoIds = daMeta.flatMap((v) => (v.aplicacaoId ? [v.aplicacaoId] : []));
    let guardadoEmContas = 0;
    let guardadoFora = 0;
    for (const id of contaIds) {
      const c = contaPorId.get(id);
      if (!c) continue;
      if (c.ativo) guardadoEmContas += Number(c.saldo); else guardadoFora += Number(c.saldo);
    }
    // Aplicação resgatada não conta: o dinheiro voltou para a conta
    for (const id of aplicacaoIds) guardadoFora += aplicacaoPorId.get(id) ?? 0;
    return {
      id: m.id, nome: m.nome, valorAlvo: Number(m.valorAlvo), prazo: m.prazo.slice(0, 7),
      guardadoEmContas, guardadoFora, contaIds, aplicacaoIds,
    };
  });

  const cartaoPorId = new Map(cartoesUsuario.map((c) => [c.id, c]));
  const listaCartoes: CartaoPlanejamento[] = cartoesUsuario.map((c) => ({
    id: c.id,
    nome: c.nome,
    tipo: c.tipo === "debito" ? "debito" : "credito",
    diaFechamento: c.diaFechamento,
    diaVencimento: c.diaVencimento,
  }));

  const listaRecorrencias: RecorrenciaPlanejamento[] = recorrenciasAtivas.map((r) => ({
    id: r.id,
    descricao: r.descricao,
    categoria: r.categoria,
    valor: Number(r.valor),
    tipo: r.tipo === "entrada" ? "entrada" : "saida",
    formaPagamento: r.formaPagamento === "cartao" ? "cartao" : r.formaPagamento === "pix" ? "pix" : "dinheiro",
    diaDoMes: r.diaDoMes,
    dataInicio: dia(r.dataInicio),
    ativa: r.ativa,
    repeticoesTotal: r.repeticoesTotal,
    repeticoesGeradas: r.repeticoesGeradas,
    ultimaGeracaoMes: r.ultimaGeracaoMes,
    ultimaGeracaoAno: r.ultimaGeracaoAno,
    cartaoId: r.cartaoId,
  }));

  const listaGastos: GastoVariavel[] = gastos.map((g) => ({
    tipo: g.tipo,
    valor: Number(g.valor),
    data: dia(g.data),
    categoria: g.categoria,
    fixo: !!g.parcelado || !!g.recorrente || g.origemRecorrenciaId !== null || g.recorrenciaId !== null,
  }));

  const listaItens: ItemPlanejado[] = itens.map((i) => ({
    id: i.id,
    grupoId: i.grupoId,
    mes: i.mes,
    tipo: i.tipo,
    descricao: i.descricao,
    valor: Number(i.valor),
    categoria: i.categoria,
    realizado: i.realizado,
  }));

  return projetarPlanejamento({
    hoje,
    saldoAtual: contasUsuario.filter((c) => c.ativo).reduce((s, c) => s + Number(c.saldo), 0),
    faturas: faturasAbertas.map((f) => {
      const cartao = cartaoPorId.get(f.cartaoId);
      return {
        cartaoId: f.cartaoId,
        nomeCartao: cartao?.nome ?? "Cartão",
        mes: f.mes,
        ano: f.ano,
        total: Number(f.total),
        diaVencimento: cartao?.diaVencimento ?? null,
      };
    }),
    cartoes: listaCartoes,
    recorrencias: listaRecorrencias,
    gastosVariaveis: listaGastos,
    itens: listaItens,
    orcamentos: tetos.map((t) => ({ categoria: t.categoria, valor: Number(t.valor), valoresMes: t.valoresMes ?? {} })),
    foraDaEstimativa: exclusoes,
    simulacao: simulacao ?? null,
    metas: listaMetas,
  });
}
