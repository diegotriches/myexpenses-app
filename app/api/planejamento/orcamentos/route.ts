// app/api/planejamento/orcamentos/route.ts
//
// POST: define o orçamento (teto mensal) de uma categoria de despesa; se já existe, troca o
// valor. A categoria precisa ser do usuário e de despesa (ou "ambos"). `valoresMes` troca os
// meses com valor próprio do mês atual em diante (só dentro do horizonte); os passados ficam,
// porque o Realizado compara com eles.
import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categorias, orcamentos } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import { rota } from "@/lib/rota";
import { esquemaOrcamento } from "@/lib/validators/planejamento";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { HORIZONTE_MESES, somarMeses } from "@/utils/planejamento";

export const POST = rota(async (req, { userId }) => {
  const { categoria, valor, valoresMes } = esquemaOrcamento.parse(await req.json());

  const [cadastrada] = await db.select({ id: categorias.id }).from(categorias)
    .where(and(eq(categorias.userId, userId), eq(categorias.nome, categoria), inArray(categorias.tipo, ["saida", "ambos"])))
    .limit(1);
  if (!cadastrada) throw new ErroHttp("Categoria de despesa não encontrada", 404);

  const [atual] = await db.select({ valoresMes: orcamentos.valoresMes }).from(orcamentos)
    .where(and(eq(orcamentos.userId, userId), eq(orcamentos.categoria, categoria))).limit(1);
  let meses = atual?.valoresMes ?? {};
  if (valoresMes) {
    const mesAtual = hojeBrt().slice(0, 7);
    const ultimo = somarMeses(mesAtual, HORIZONTE_MESES - 1);
    const fora = Object.keys(valoresMes).find((m) => m < mesAtual || m > ultimo);
    if (fora) throw new ErroHttp("O valor por mês vale só para os próximos 12 meses", 400);
    const passados = Object.fromEntries(Object.entries(meses).filter(([m]) => m < mesAtual));
    const novos = Object.fromEntries(Object.entries(valoresMes).map(([m, v]) => [m, Math.round(v * 100) / 100]));
    meses = { ...passados, ...novos };
  }

  await db.insert(orcamentos)
    .values({ userId, categoria, valor: valor.toFixed(2), valoresMes: meses })
    .onConflictDoUpdate({
      target: [orcamentos.userId, orcamentos.categoria],
      set: { valor: valor.toFixed(2), valoresMes: meses, updatedAt: new Date() },
    });
  return NextResponse.json({ ok: true });
}, "Erro ao salvar o orçamento");
