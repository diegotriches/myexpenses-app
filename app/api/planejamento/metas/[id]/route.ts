// app/api/planejamento/metas/[id]/route.ts
//
// PUT: troca nome, valor, prazo e onde o dinheiro fica guardado. DELETE: remove a meta
// (as contas e aplicações não mudam; só deixam de ser da meta).
import { NextResponse } from "next/server";
import { editarMeta, excluirMeta } from "@/lib/metasEconomia";
import { rota } from "@/lib/rota";
import { esquemaMeta } from "@/lib/validators/planejamento";

export const PUT = rota<{ id: string }>(async (req, { userId, params }) => {
  await editarMeta(userId, params.id, esquemaMeta.parse(await req.json()));
  return NextResponse.json({ ok: true });
}, "Erro ao salvar a meta");

export const DELETE = rota<{ id: string }>(async (_req, { userId, params }) => {
  await excluirMeta(userId, params.id);
  return NextResponse.json({ ok: true });
}, "Erro ao excluir a meta");
