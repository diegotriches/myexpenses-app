// app/api/planejamento/simular/route.ts
//
// POST: projeção dos próximos 12 meses com uma compra simulada (nada é gravado). É POST
// porque leva um corpo; não altera dados. O cartão, no crédito, precisa ser de crédito e
// do usuário; a data não pode ser de mês anterior ao atual.
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cartoes } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import { rota } from "@/lib/rota";
import { calcularPlanejamento } from "@/lib/planejamento";
import { esquemaSimulacao } from "@/lib/validators/planejamento";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";

export const POST = rota(async (req, { userId }) => {
  const sim = esquemaSimulacao.parse(await req.json());
  if (sim.data.slice(0, 7) < hojeBrt().slice(0, 7)) throw new ErroHttp("A data da compra não pode ser de um mês que já passou", 400);

  if (sim.forma === "credito") {
    const [cartao] = await db.select({ tipo: cartoes.tipo }).from(cartoes)
      .where(and(eq(cartoes.id, sim.cartaoId as number), eq(cartoes.userId, userId))).limit(1);
    if (!cartao) throw new ErroHttp("Cartão não encontrado", 404);
    if (cartao.tipo !== "credito") throw new ErroHttp("Escolha um cartão de crédito (débito sai da conta: use \"Conta\")", 400);
  }

  return NextResponse.json(await calcularPlanejamento(userId, { ...sim, cartaoId: sim.forma === "credito" ? sim.cartaoId : null }));
}, "Erro ao simular a compra");
