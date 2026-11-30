// lib/cotacoes/cotacoesDoUsuario.ts
//
// Cotação de cada ticker como o usuário vê: a automática (global, `cotacoes_rv`) ou a
// manual dele (`cotacoes_manuais_rv`), que só vale enquanto for mais recente que a
// automática. Usada pela aba Renda variável e pelo assistente com IA.

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { cotacoesManuaisRv, cotacoesRv } from "@/db/schema";
import type { CotacaoRv } from "@/utils/rendaVariavelUtils";

export async function cotacoesDoUsuario(userId: string, tickers: string[]): Promise<CotacaoRv[]> {
  if (tickers.length === 0) return [];

  const [automaticas, manuais] = await Promise.all([
    db.select().from(cotacoesRv).where(inArray(cotacoesRv.ticker, tickers)),
    db.select().from(cotacoesManuaisRv)
      .where(and(eq(cotacoesManuaisRv.userId, userId), inArray(cotacoesManuaisRv.ticker, tickers))),
  ]);

  const porTicker = new Map<string, { cotacao: CotacaoRv; em: Date }>(automaticas.map((c) => [c.ticker, {
    em: c.atualizadoEm,
    cotacao: {
      ticker: c.ticker,
      preco: Number(c.preco),
      variacaoDia: c.variacaoDia !== null ? Number(c.variacaoDia) : null,
      fonte: c.fonte,
      atualizadoEm: c.atualizadoEm.toISOString(),
    },
  }]));

  // A cotação manual só vale enquanto for mais recente que a automática
  for (const m of manuais) {
    const automatica = porTicker.get(m.ticker);
    if (!automatica || m.atualizadoEm > automatica.em) {
      porTicker.set(m.ticker, {
        em: m.atualizadoEm,
        cotacao: { ticker: m.ticker, preco: Number(m.preco), variacaoDia: null, fonte: "manual", atualizadoEm: m.atualizadoEm.toISOString() },
      });
    }
  }

  return Array.from(porTicker.values(), (v) => v.cotacao);
}
