// app/api/planejamento/estimativa/route.ts
//
// POST: liga ou desliga uma categoria na estimativa pela média do planejamento.
// { categoria, sentido, incluir: false } tira; { incluir: true } devolve.
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { estimativaExclusoes } from "@/db/schema";
import { rota } from "@/lib/rota";
import { esquemaEstimativa } from "@/lib/validators/planejamento";

export const POST = rota(async (req, { userId }) => {
  const { categoria, sentido, incluir } = esquemaEstimativa.parse(await req.json());
  if (incluir) {
    await db.delete(estimativaExclusoes).where(and(
      eq(estimativaExclusoes.userId, userId),
      eq(estimativaExclusoes.categoria, categoria),
      eq(estimativaExclusoes.sentido, sentido),
    ));
  } else {
    await db.insert(estimativaExclusoes).values({ userId, categoria, sentido }).onConflictDoNothing();
  }
  return NextResponse.json({ ok: true });
}, "Erro ao ajustar a estimativa");
