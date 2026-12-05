// lib/metasEconomia.ts
//
// Grava as metas de economia e os vínculos com contas e aplicações (planejamento).
// O cálculo do progresso e do aporte fica em utils/planejamento.ts.
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { aplicacoes, contas, metasEconomia, metasEconomiaVinculos } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import type { DadosMeta } from "@/lib/validators/planejamento";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";

/**
 * Confere dono, prazo e se cada conta ou aplicação já não está em outra meta.
 * `metaId` é a meta em edição (os vínculos dela não contam como conflito) e
 * `prazoAtual`, o prazo gravado (pode continuar no passado se não mudar).
 */
async function validar(userId: string, dados: DadosMeta, metaId?: string, prazoAtual?: string) {
  const mesAtual = hojeBrt().slice(0, 7);
  if (dados.prazo < mesAtual && dados.prazo !== prazoAtual) throw new ErroHttp("O prazo não pode ser um mês que já passou", 400);

  const contaIds = [...new Set(dados.contaIds)];
  const aplicacaoIds = [...new Set(dados.aplicacaoIds)];
  if (contaIds.length > 0) {
    const achadas = await db.select({ id: contas.id }).from(contas)
      .where(and(eq(contas.userId, userId), inArray(contas.id, contaIds)));
    if (achadas.length !== contaIds.length) throw new ErroHttp("Conta não encontrada", 404);
  }
  if (aplicacaoIds.length > 0) {
    const achadas = await db.select({ id: aplicacoes.id, resgatada: aplicacoes.resgatada }).from(aplicacoes)
      .where(and(eq(aplicacoes.userId, userId), inArray(aplicacoes.id, aplicacaoIds)));
    if (achadas.length !== aplicacaoIds.length) throw new ErroHttp("Aplicação não encontrada", 404);
  }

  // Mesmo dinheiro em duas metas contaria duas vezes
  const outras = await db
    .select({ contaId: metasEconomiaVinculos.contaId, aplicacaoId: metasEconomiaVinculos.aplicacaoId, meta: metasEconomia.nome })
    .from(metasEconomiaVinculos)
    .innerJoin(metasEconomia, eq(metasEconomia.id, metasEconomiaVinculos.metaId))
    .where(and(
      eq(metasEconomiaVinculos.userId, userId),
      metaId ? ne(metasEconomiaVinculos.metaId, metaId) : undefined,
    ));
  const conflito = outras.find((v) => (v.contaId && contaIds.includes(v.contaId)) || (v.aplicacaoId && aplicacaoIds.includes(v.aplicacaoId)));
  if (conflito) throw new ErroHttp(`${conflito.contaId ? "Uma das contas" : "Uma das aplicações"} já está na meta "${conflito.meta}"`, 409);

  return { contaIds, aplicacaoIds };
}

function linhasVinculo(userId: string, metaId: string, contaIds: string[], aplicacaoIds: string[]) {
  return [
    ...contaIds.map((contaId) => ({ userId, metaId, contaId, aplicacaoId: null })),
    ...aplicacaoIds.map((aplicacaoId) => ({ userId, metaId, contaId: null, aplicacaoId })),
  ];
}

export async function criarMeta(userId: string, dados: DadosMeta) {
  const { contaIds, aplicacaoIds } = await validar(userId, dados);
  return db.transaction(async (tx) => {
    const [meta] = await tx.insert(metasEconomia).values({
      userId, nome: dados.nome, valorAlvo: dados.valorAlvo.toFixed(2), prazo: `${dados.prazo}-01`,
    }).returning({ id: metasEconomia.id });
    await tx.insert(metasEconomiaVinculos).values(linhasVinculo(userId, meta.id, contaIds, aplicacaoIds));
    return meta;
  });
}

export async function editarMeta(userId: string, metaId: string, dados: DadosMeta) {
  const [atual] = await db.select({ prazo: metasEconomia.prazo }).from(metasEconomia)
    .where(and(eq(metasEconomia.id, metaId), eq(metasEconomia.userId, userId))).limit(1);
  if (!atual) throw new ErroHttp("Meta não encontrada", 404);
  const { contaIds, aplicacaoIds } = await validar(userId, dados, metaId, atual.prazo.slice(0, 7));
  await db.transaction(async (tx) => {
    await tx.update(metasEconomia).set({
      nome: dados.nome, valorAlvo: dados.valorAlvo.toFixed(2), prazo: `${dados.prazo}-01`, updatedAt: new Date(),
    }).where(and(eq(metasEconomia.id, metaId), eq(metasEconomia.userId, userId)));
    // Os vínculos são trocados pela lista nova
    await tx.delete(metasEconomiaVinculos).where(and(eq(metasEconomiaVinculos.metaId, metaId), eq(metasEconomiaVinculos.userId, userId)));
    await tx.insert(metasEconomiaVinculos).values(linhasVinculo(userId, metaId, contaIds, aplicacaoIds));
  });
}

export async function excluirMeta(userId: string, metaId: string) {
  const removidas = await db.delete(metasEconomia)
    .where(and(eq(metasEconomia.id, metaId), eq(metasEconomia.userId, userId)))
    .returning({ id: metasEconomia.id });
  if (removidas.length === 0) throw new ErroHttp("Meta não encontrada", 404);
}
