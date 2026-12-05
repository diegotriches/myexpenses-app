// app/api/planejamento/itens/route.ts
//
// POST: cria um item planejado; "repetirMeses" > 1 cria um por mês, com o mesmo grupo.
// Com "parcelas" ([{ mes, valor }]), cria uma linha por parcela, também num grupo só
// (compra simulada salva no planejamento).
import { NextResponse } from "next/server";
import { db } from "@/db";
import { planejamentoItens } from "@/db/schema";
import { rota } from "@/lib/rota";
import { esquemaItensEmLote, esquemaNovoItem } from "@/lib/validators/planejamento";
import { somarMeses } from "@/utils/planejamento";

export const POST = rota(async (req, { userId }) => {
  const corpo: unknown = await req.json();
  if (typeof corpo === "object" && corpo !== null && "parcelas" in corpo) {
    const lote = esquemaItensEmLote.parse(corpo);
    const grupoId = lote.parcelas.length > 1 ? crypto.randomUUID() : null;
    const criados = await db.insert(planejamentoItens).values(lote.parcelas.map((p, i) => ({
      userId,
      grupoId,
      mes: `${p.mes}-01`,
      tipo: lote.tipo,
      descricao: lote.parcelas.length > 1 ? `${lote.descricao} (${i + 1}/${lote.parcelas.length})`.slice(0, 100) : lote.descricao,
      valor: p.valor.toFixed(2),
      categoria: lote.categoria,
    }))).returning({ id: planejamentoItens.id });
    return NextResponse.json({ criados: criados.length }, { status: 201 });
  }
  const dados = esquemaNovoItem.parse(corpo);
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
