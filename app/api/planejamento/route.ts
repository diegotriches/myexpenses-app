// app/api/planejamento/route.ts
//
// GET: projeção dos próximos 12 meses (entradas, saídas e saldo projetado), calculada a
// cada pedido a partir de contas, faturas, recorrências, médias e itens planejados.
import { NextResponse } from "next/server";
import { rota } from "@/lib/rota";
import { calcularPlanejamento } from "@/lib/planejamento";

export const GET = rota(async (_req, { userId }) => {
  return NextResponse.json(await calcularPlanejamento(userId));
}, "Erro ao calcular o planejamento");
