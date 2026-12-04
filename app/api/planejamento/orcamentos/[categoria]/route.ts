// app/api/planejamento/orcamentos/[categoria]/route.ts
//
// DELETE: remove o orçamento da categoria (nome na URL, codificado). A categoria volta a
// ser estimada pela média na projeção.
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orcamentos } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import { rota } from "@/lib/rota";

export const DELETE = rota<{ categoria: string }>(async (_req, { userId, params }) => {
  const categoria = decodeURIComponent(params.categoria);
  const removidos = await db.delete(orcamentos)
    .where(and(eq(orcamentos.userId, userId), eq(orcamentos.categoria, categoria)))
    .returning({ id: orcamentos.id });
  if (removidos.length === 0) throw new ErroHttp("Orçamento não encontrado", 404);
  return NextResponse.json({ ok: true });
}, "Erro ao remover o orçamento");
