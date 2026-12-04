// app/api/planejamento/itens/route.ts
//
// POST: cria um item planejado; "repetirMeses" > 1 cria um por mês, com o mesmo grupo.
import { NextResponse } from "next/server";
import { db } from "@/db";
import { planejamentoItens } from "@/db/schema";
import { rota } from "@/lib/rota";
import { esquemaNovoItem } from "@/lib/validators/planejamento";
import { somarMeses } from "@/utils/planejamento";

export const POST = rota(async (req, { userId }) => {
  const dados = esquemaNovoItem.parse(await req.json());
  const grupoId = dados.repetirMeses > 1 ? crypto.randomUUID() : null;
  const linhas = Array.from({ length: dados.repetirMeses }, (_, i) => ({
    userId,
    grupoId,
    mes: `${somarMeses(dados.mes, i)}-01`,
    tipo: dados.tipo,
    descricao: dados.descricao,
    valor: dados.valor.toFixed(2),
    categoria: dados.categoria,
  }));
  const criados = await db.insert(planejamentoItens).values(linhas).returning({ id: planejamentoItens.id });
  return NextResponse.json({ criados: criados.length }, { status: 201 });
}, "Erro ao salvar o item planejado");
