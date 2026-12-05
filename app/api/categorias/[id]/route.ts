import { NextResponse } from "next/server";
import { db } from "@/db";
import { categorias, transacoes, recorrencias, planejamentoItens, orcamentos, estimativaExclusoes } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getUserId } from "@/lib/auth";
import {
  ehCategoriaDestino,
  tiposDeMovimentacao,
  outraCategoriaCobre,
  contarUso,
  garantirCategoriaDestino,
} from "@/utils/categoriaUtils";
import { respostaDeErro } from "@/lib/rota";

// GET - Buscar categoria específica
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 🔐 Autenticação
    const userId = await getUserId();

    if (!userId) {
      return NextResponse.json(
        { error: "Não autenticado" },
        { status: 401 }
      );
    }

    const { id } = await params;

    // 🔐 Buscar categoria do usuário
    const [categoria] = await db
      .select()
      .from(categorias)
      .where(
        and(
          eq(categorias.id, id),
          eq(categorias.userId, userId)
        )
      )
      .limit(1);

    if (!categoria) {
      return NextResponse.json(
        { error: "Categoria não encontrada" },
        { status: 404 }
      );
    }

    return NextResponse.json(categoria);
  } catch (err) {
    return respostaDeErro(err, "Erro ao buscar categoria");
  }
}

// PUT - Atualizar categoria
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 🔐 Autenticação
    const userId = await getUserId();

    if (!userId) {
      return NextResponse.json(
        { error: "Não autenticado" },
        { status: 401 }
      );
    }

    const { id } = await params;
    const body = await req.json();
    const { nome, tipo, icone } = body;

    // Validações
    if (!nome || !tipo || !icone) {
      return NextResponse.json(
        { error: "Nome, tipo e ícone são obrigatórios" },
        { status: 400 }
      );
    }

    // Validar tipo
    if (tipo !== "entrada" && tipo !== "saida" && tipo !== "ambos") {
      return NextResponse.json(
        { error: "Tipo deve ser 'entrada', 'saida' ou 'ambos'" },
        { status: 400 }
      );
    }

    // Categoria atual (precisamos do nome antigo: as transações guardam a
    // categoria pelo NOME, então um rename precisa levá-las junto)
    const [atual] = await db
      .select()
      .from(categorias)
      .where(and(eq(categorias.id, id), eq(categorias.userId, userId)))
      .limit(1);

    // 🔐 Atualizar APENAS se pertencer ao usuário
    const [updated] = await db
      .update(categorias)
      .set({
        nome,
        tipo,
        icone,
      })
      .where(
        and(
          eq(categorias.id, id),
          eq(categorias.userId, userId) // 🔐 Verificar ownership
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Categoria não encontrada ou acesso negado" },
        { status: 404 }
      );
    }

    // ✅ NOVO: se o nome mudou, acompanha as movimentações e os modelos de
    // recorrência — senão o histórico "some" da categoria renomeada
    if (atual && atual.nome !== nome) {
      for (const tipoMov of tiposDeMovimentacao(atual)) {
        // Outra categoria com o nome antigo continua cobrindo esse tipo
        if (await outraCategoriaCobre(userId, atual, tipoMov)) continue;

        await db
          .update(transacoes)
          .set({ categoria: nome, updatedAt: new Date() })
          .where(and(
            eq(transacoes.userId, userId),
            eq(transacoes.categoria, atual.nome),
            eq(transacoes.tipo, tipoMov),
          ));

        await db
          .update(recorrencias)
          .set({ categoria: nome, updatedAt: new Date() })
          .where(and(
            eq(recorrencias.userId, userId),
            eq(recorrencias.categoria, atual.nome),
            eq(recorrencias.tipo, tipoMov),
          ));

        // Planejamento: itens planejados e orçamento guardam o nome, como as transações
        await db
          .update(planejamentoItens)
          .set({ categoria: nome, updatedAt: new Date() })
          .where(and(
            eq(planejamentoItens.userId, userId),
            eq(planejamentoItens.categoria, atual.nome),
            eq(planejamentoItens.tipo, tipoMov === "entrada" ? "entrada" : "saida"),
          ));
        // Marca "fora da estimativa": acompanha o nome; se já houver com o nome novo, fica a dela
        const sentidoMov = tipoMov === "entrada" ? "entrada" : "saida";
        const [jaFora] = await db.select({ id: estimativaExclusoes.id }).from(estimativaExclusoes)
          .where(and(eq(estimativaExclusoes.userId, userId), eq(estimativaExclusoes.categoria, nome), eq(estimativaExclusoes.sentido, sentidoMov))).limit(1);
        if (jaFora) {
          await db.delete(estimativaExclusoes).where(and(eq(estimativaExclusoes.userId, userId), eq(estimativaExclusoes.categoria, atual.nome), eq(estimativaExclusoes.sentido, sentidoMov)));
        } else {
          await db.update(estimativaExclusoes).set({ categoria: nome })
            .where(and(eq(estimativaExclusoes.userId, userId), eq(estimativaExclusoes.categoria, atual.nome), eq(estimativaExclusoes.sentido, sentidoMov)));
        }

        if (tipoMov === "saida") {
          // Já existe orçamento com o nome novo: ele vale, e o antigo sai (o nome é único por usuário)
          const [jaTem] = await db.select({ id: orcamentos.id }).from(orcamentos)
            .where(and(eq(orcamentos.userId, userId), eq(orcamentos.categoria, nome))).limit(1);
          if (jaTem) {
            await db.delete(orcamentos).where(and(eq(orcamentos.userId, userId), eq(orcamentos.categoria, atual.nome)));
          } else {
            await db.update(orcamentos).set({ categoria: nome, updatedAt: new Date() })
              .where(and(eq(orcamentos.userId, userId), eq(orcamentos.categoria, atual.nome)));
          }
        }
      }
    }

    return NextResponse.json(updated);
  } catch (err) {
    return respostaDeErro(err, "Erro ao atualizar categoria");
  }
}

// DELETE - Deletar categoria
//
// ✅ NOVO: antes de apagar, move as movimentações (e os modelos de
// recorrência) que usam essa categoria para "Outras despesas" ou "Outras
// receitas", conforme o tipo de cada movimentação. A categoria só é apagada
// DEPOIS de tudo movido: se algo falhar no meio, a categoria continua
// existindo e dá para tentar de novo (mover é idempotente).
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 🔐 Autenticação
    const userId = await getUserId();

    if (!userId) {
      return NextResponse.json(
        { error: "Não autenticado" },
        { status: 401 }
      );
    }

    const { id } = await params;

    // 🔐 Buscar APENAS se pertencer ao usuário
    const [categoria] = await db
      .select()
      .from(categorias)
      .where(
        and(
          eq(categorias.id, id),
          eq(categorias.userId, userId) // 🔐 Verificar ownership
        )
      )
      .limit(1);

    if (!categoria) {
      return NextResponse.json(
        { error: "Categoria não encontrada ou acesso negado" },
        { status: 404 }
      );
    }

    // "Outras despesas"/"Outras receitas" são o destino das demais — não
    // dá pra excluí-las, senão as movimentações ficariam sem pra onde ir
    if (ehCategoriaDestino(categoria.nome)) {
      return NextResponse.json(
        {
          error: `A categoria "${categoria.nome}" recebe as movimentações das categorias excluídas e não pode ser removida.`,
        },
        { status: 400 }
      );
    }

    let transacoesMovidas = 0;
    let recorrenciasMovidas = 0;
    const destinos: string[] = [];

    for (const tipoMov of tiposDeMovimentacao(categoria)) {
      // Outra categoria de mesmo nome ainda cobre esse tipo: nada a mover
      if (await outraCategoriaCobre(userId, categoria, tipoMov)) continue;

      // A marca "fora da estimativa" da categoria excluída sai junto (não passa ao destino)
      await db.delete(estimativaExclusoes).where(and(
        eq(estimativaExclusoes.userId, userId),
        eq(estimativaExclusoes.categoria, categoria.nome),
        eq(estimativaExclusoes.sentido, tipoMov === "entrada" ? "entrada" : "saida"),
      ));

      // Orçamento da categoria excluída sai: somá-lo ao destino distorceria o teto dele
      if (tipoMov === "saida") {
        await db.delete(orcamentos).where(and(eq(orcamentos.userId, userId), eq(orcamentos.categoria, categoria.nome)));
      }

      // Itens planejados vão para o destino, como as transações (o destino é criado se preciso)
      const [itemPlanejado] = await db.select({ id: planejamentoItens.id }).from(planejamentoItens)
        .where(and(
          eq(planejamentoItens.userId, userId),
          eq(planejamentoItens.categoria, categoria.nome),
          eq(planejamentoItens.tipo, tipoMov === "entrada" ? "entrada" : "saida"),
        )).limit(1);

      // Só cria/usa a categoria de destino se houver algo pra mover
      const uso = await contarUso(userId, categoria.nome, tipoMov);
      if (uso.transacoes === 0 && uso.recorrencias === 0 && !itemPlanejado) continue;

      const destino = await garantirCategoriaDestino(userId, tipoMov);
      destinos.push(destino.nome);

      const movidas = await db
        .update(transacoes)
        .set({ categoria: destino.nome, updatedAt: new Date() })
        .where(and(
          eq(transacoes.userId, userId),
          eq(transacoes.categoria, categoria.nome),
          eq(transacoes.tipo, tipoMov),
        ))
        .returning({ id: transacoes.id });
      transacoesMovidas += movidas.length;

      // Os modelos de recorrência também: senão as transações geradas daqui
      // pra frente nasceriam com uma categoria que não existe mais
      const recMovidas = await db
        .update(recorrencias)
        .set({ categoria: destino.nome, updatedAt: new Date() })
        .where(and(
          eq(recorrencias.userId, userId),
          eq(recorrencias.categoria, categoria.nome),
          eq(recorrencias.tipo, tipoMov),
        ))
        .returning({ id: recorrencias.id });
      recorrenciasMovidas += recMovidas.length;

      await db
        .update(planejamentoItens)
        .set({ categoria: destino.nome, updatedAt: new Date() })
        .where(and(
          eq(planejamentoItens.userId, userId),
          eq(planejamentoItens.categoria, categoria.nome),
          eq(planejamentoItens.tipo, tipoMov === "entrada" ? "entrada" : "saida"),
        ));
    }

    // 🔐 Só agora apaga a categoria
    await db
      .delete(categorias)
      .where(
        and(
          eq(categorias.id, id),
          eq(categorias.userId, userId) // 🔐 Verificar ownership
        )
      );

    return NextResponse.json({
      message: "Categoria removida com sucesso",
      transacoesMovidas,
      recorrenciasMovidas,
      destinos,
    });
  } catch (err) {
    return respostaDeErro(err, "Erro ao deletar categoria");
  }
}