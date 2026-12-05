// app/api/planejamento/metas/route.ts
//
// POST: cria uma meta de economia (valor, prazo AAAA-MM e as contas e aplicações onde o
// dinheiro fica guardado). A situação de cada meta vem na projeção (GET /api/planejamento).
import { NextResponse } from "next/server";
import { criarMeta } from "@/lib/metasEconomia";
import { rota } from "@/lib/rota";
import { esquemaMeta } from "@/lib/validators/planejamento";

export const POST = rota(async (req, { userId }) => {
  const meta = await criarMeta(userId, esquemaMeta.parse(await req.json()));
  return NextResponse.json(meta, { status: 201 });
}, "Erro ao criar a meta");
