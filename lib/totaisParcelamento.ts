// Total original de cada compra parcelada que aparece numa lista (as outras parcelas podem
// estar em outros meses ou faturas): soma do grupo inteiro, com as parcelas antecipadas.
// Usado pela listagem de movimentações e pela fatura do cartão.
import { and, eq, inArray, sum } from "drizzle-orm";
import { db } from "@/db";
import { antecipacoesParcela, transacoes } from "@/db/schema";
import { totalOriginalParcelamento, type AntecipacaoDoParcelamento } from "@/utils/detalhesMovimentacao";

export type TotaisParcelamento = Map<string, { total: number; parcelasAntecipadas: number }>;

export async function totaisDosParcelamentos(
  userId: string,
  linhas: { parcelamentoId: string | null }[],
): Promise<TotaisParcelamento> {
  const ids = Array.from(new Set(linhas.map((t) => t.parcelamentoId).filter((id): id is string => !!id)));
  const totais: TotaisParcelamento = new Map();
  if (ids.length === 0) return totais;

  const [somas, antecipacoes] = await Promise.all([
    db.select({ parcelamentoId: transacoes.parcelamentoId, soma: sum(transacoes.valor) }).from(transacoes)
      .where(and(eq(transacoes.userId, userId), inArray(transacoes.parcelamentoId, ids)))
      .groupBy(transacoes.parcelamentoId),
    db.select().from(antecipacoesParcela)
      .where(and(eq(antecipacoesParcela.userId, userId), inArray(antecipacoesParcela.parcelamentoId, ids))),
  ]);
  const antecipacoesPor = new Map<string, AntecipacaoDoParcelamento[]>();
  for (const a of antecipacoes) {
    const lista = antecipacoesPor.get(a.parcelamentoId) ?? [];
    lista.push({
      valorFaceAntecipado: Number(a.valorFaceAntecipado),
      valorComDesconto: Number(a.valorComDesconto),
      mesclada: a.valorOriginalTransacaoMesclada !== null,
      quantidade: a.quantidadeAntecipada,
    });
    antecipacoesPor.set(a.parcelamentoId, lista);
  }
  for (const s of somas) {
    if (!s.parcelamentoId) continue;
    totais.set(s.parcelamentoId, totalOriginalParcelamento(Number(s.soma ?? 0), antecipacoesPor.get(s.parcelamentoId) ?? []));
  }
  return totais;
}
