// lib/planejamento.ts
//
// Reúne os dados do usuário e calcula a projeção dos próximos meses. A regra fica em
// utils/planejamento.ts (pura, com testes); aqui só se busca e se converte.

import { and, asc, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { cartoes, contas, faturas, planejamentoItens, recorrencias, transacoes } from "@/db/schema";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { intervaloMesUtc } from "@/utils/dateUtils";
import {
  MESES_MEDIA, projetarPlanejamento,
  type CartaoPlanejamento, type GastoVariavel, type ItemPlanejado, type RecorrenciaPlanejamento, type ResultadoPlanejamento,
} from "@/utils/planejamento";

const dia = (d: Date) => d.toISOString().slice(0, 10);

export async function calcularPlanejamento(userId: string): Promise<ResultadoPlanejamento> {
  const hoje = hojeBrt();
  const [ano, mes] = hoje.split("-").map(Number);
  // Gastos dos meses da média e do mês atual (o atual abate a estimativa do que falta)
  const { inicio, fimExclusivo } = intervaloMesUtc(ano, mes, MESES_MEDIA);

  const [contasAtivas, cartoesUsuario, faturasAbertas, recorrenciasAtivas, gastos, itens] = await Promise.all([
    db.select({ saldo: contas.saldoAtual }).from(contas).where(and(eq(contas.userId, userId), eq(contas.ativo, true))),
    db.select().from(cartoes).where(eq(cartoes.userId, userId)),
    db.select().from(faturas).where(and(eq(faturas.userId, userId), eq(faturas.paga, false))),
    db.select().from(recorrencias).where(and(eq(recorrencias.userId, userId), eq(recorrencias.ativa, true))),
    // Variáveis (gastos e receitas): sem parcelas nem recorrências (essas entram pelo valor exato)
    db.select({ tipo: transacoes.tipo, valor: transacoes.valor, data: transacoes.data, categoria: transacoes.categoria })
      .from(transacoes)
      .where(and(
        eq(transacoes.userId, userId),
        gte(transacoes.data, inicio),
        lt(transacoes.data, fimExclusivo),
        inArray(transacoes.tipo, ["saida", "estorno", "entrada"]),
        or(eq(transacoes.parcelado, false), isNull(transacoes.parcelado)),
        or(eq(transacoes.recorrente, false), isNull(transacoes.recorrente)),
        isNull(transacoes.origemRecorrenciaId),
        isNull(transacoes.recorrenciaId),
      )),
    db.select().from(planejamentoItens).where(eq(planejamentoItens.userId, userId)).orderBy(asc(planejamentoItens.mes)),
  ]);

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
    saldoAtual: contasAtivas.reduce((s, c) => s + Number(c.saldo), 0),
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
  });
}
