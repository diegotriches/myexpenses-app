// app/api/planejamento/itens/[id]/route.ts
//
// PUT: edita o item (só este mês). PATCH: marca como lançado ou volta a planejado.
// DELETE: exclui o item; com ?proximos=1, também os meses seguintes do mesmo grupo que
// ainda não foram lançados. Sempre filtrado pelo usuário da sessão.
import { NextResponse } from "next/server";
import { and, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { planejamentoItens } from "@/db/schema";
import { ErroHttp } from "@/lib/erroHttp";
import { rota } from "@/lib/rota";
import { esquemaEditarItem, esquemaRealizado } from "@/lib/validators/planejamento";

type Params = { id: string };

const ITEM_NAO_ENCONTRADO = "Item planejado não encontrado";
const doUsuario = (id: string, userId: string) => and(eq(planejamentoItens.id, id), eq(planejamentoItens.userId, userId));

export const PUT = rota<Params>(async (req, { userId, params }) => {
  const dados = esquemaEditarItem.parse(await req.json());
  const [atualizado] = await db.update(planejamentoItens)
    .set({
      mes: `${dados.mes}-01`,
      tipo: dados.tipo,
      descricao: dados.descricao,
      valor: dados.valor.toFixed(2),
      categoria: dados.categoria,
      updatedAt: new Date(),
    })
    .where(doUsuario(params.id, userId))
    .returning({ id: planejamentoItens.id });
  if (!atualizado) throw new ErroHttp(ITEM_NAO_ENCONTRADO, 404);
  return NextResponse.json({ ok: true });
}, "Erro ao atualizar o item planejado");

export const PATCH = rota<Params>(async (req, { userId, params }) => {
  const { realizado } = esquemaRealizado.parse(await req.json());
  const [atualizado] = await db.update(planejamentoItens)
    .set({ realizado, updatedAt: new Date() })
    .where(doUsuario(params.id, userId))
    .returning({ id: planejamentoItens.id });
  if (!atualizado) throw new ErroHttp(ITEM_NAO_ENCONTRADO, 404);
  return NextResponse.json({ ok: true });
}, "Erro ao atualizar o item planejado");

export const DELETE = rota<Params>(async (req, { userId, params }) => {
  const [item] = await db.select().from(planejamentoItens).where(doUsuario(params.id, userId)).limit(1);
  if (!item) throw new ErroHttp(ITEM_NAO_ENCONTRADO, 404);

  const proximos = new URL(req.url).searchParams.get("proximos") === "1";
  if (proximos && item.grupoId) {
    // Este e os meses seguintes do grupo ainda não lançados (lançado já virou transação)
    await db.delete(planejamentoItens).where(and(
      eq(planejamentoItens.userId, userId),
      eq(planejamentoItens.grupoId, item.grupoId),
      gte(planejamentoItens.mes, item.mes),
      eq(planejamentoItens.realizado, false),
    ));
    await db.delete(planejamentoItens).where(doUsuario(item.id, userId));
  } else {
    await db.delete(planejamentoItens).where(doUsuario(item.id, userId));
  }
  return NextResponse.json({ ok: true });
}, "Erro ao excluir o item planejado");
