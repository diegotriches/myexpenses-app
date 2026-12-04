// app/api/planejamento/orcamentos/route.ts
//
// POST: define o orçamento (teto mensal) de uma categoria de despesa; se já existe, troca o
// valor. A categoria precisa ser do usuário e de despesa (ou "ambos").
import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categorias, orcamentos } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import { rota } from "@/lib/rota";
import { esquemaOrcamento } from "@/lib/validators/planejamento";

export const POST = rota(async (req, { userId }) => {
  const { categoria, valor } = esquemaOrcamento.parse(await req.json());

  const [cadastrada] = await db.select({ id: categorias.id }).from(categorias)
    .where(and(eq(categorias.userId, userId), eq(categorias.nome, categoria), inArray(categorias.tipo, ["saida", "ambos"])))
    .limit(1);
  if (!cadastrada) throw new ErroHttp("Categoria de despesa não encontrada", 404);

  await db.insert(orcamentos)
    .values({ userId, categoria, valor: valor.toFixed(2) })
    .onConflictDoUpdate({
      target: [orcamentos.userId, orcamentos.categoria],
      set: { valor: valor.toFixed(2), updatedAt: new Date() },
    });
  return NextResponse.json({ ok: true });
}, "Erro ao salvar o orçamento");
