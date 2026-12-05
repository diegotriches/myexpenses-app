import { calcularLimiteDisponivel } from "@/lib/limiteCartao";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { notificacoes, cartoes, faturas, orcamentos, preferenciasNotificacao, transacoes, users } from "@/db/schema";
import { eq, and, gte, lt, sql, inArray } from "drizzle-orm";
import { getUserId } from "@/lib/auth";
import { respostaDeErro } from "@/lib/rota";
import { formatarMoeda } from "@/utils/formatadores";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { diasAteData, formatarDataParaExibicao, intervaloMesUtc, isoDoDia } from "@/utils/dateUtils";
import { situacaoOrcamento, valorOrcamentoNoMes } from "@/utils/planejamento";

// ── Helper ────────────────────────────────────────────────────────────────────

async function jaNotificouRecentemente(
  userId: string,
  tipos: string | string[],
  metadata: Record<string, string>,
  horas: number = 24
): Promise<boolean> {
  const dataLimite = new Date();
  dataLimite.setHours(dataLimite.getHours() - horas);

  const conditions = [
    eq(notificacoes.userId, userId),
    gte(notificacoes.createdAt, dataLimite),
  ];

  if (Array.isArray(tipos)) {
    conditions.push(inArray(notificacoes.tipo, tipos));
  } else {
    conditions.push(eq(notificacoes.tipo, tipos));
  }

  for (const [key, value] of Object.entries(metadata)) {
    conditions.push(sql`metadata->>'${sql.raw(key)}' = ${value}`);
  }

  const result = await db
    .select()
    .from(notificacoes)
    .where(and(...conditions))
    .limit(1);

  return result.length > 0;
}

// ── Route ─────────────────────────────────────────────────────────────────────

export async function POST() {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }

    // Guard contra token JWT órfão após exclusão de conta.
    // Se o usuário foi deletado mas o cookie de sessão ainda está ativo,
    // a rota retorna 200 silencioso em vez de 500.
    const [usuarioExiste] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!usuarioExiste) {
      return NextResponse.json(
        { message: "Usuário não encontrado", criadas: 0 },
        { status: 200 }
      );
    }

    let notificacoesCriadas = 0;

    // Buscar preferências do usuário
    let [prefs] = await db
      .select()
      .from(preferenciasNotificacao)
      .where(eq(preferenciasNotificacao.userId, userId))
      .limit(1);

    if (!prefs) {
      [prefs] = await db
        .insert(preferenciasNotificacao)
        .values({ userId })
        .returning();
    }

    const hoje = hojeBrt(); // AAAA-MM-DD em Brasília, independente do fuso do servidor

    // ── 1. Faturas ────────────────────────────────────────────────────────────
    if (prefs.faturas) {
      const cartoesUsuario = await db
        .select()
        .from(cartoes)
        .where(and(eq(cartoes.userId, userId), eq(cartoes.ativo, true)));

      for (const cartao of cartoesUsuario) {
        const faturasNaoPagas = await db
          .select()
          .from(faturas)
          .where(and(eq(faturas.cartaoId, cartao.id), eq(faturas.paga, false)));

        for (const fatura of faturasNaoPagas) {
          // Vencimento limitado ao último dia do mês (dia 31 em fevereiro = 28/29), como em Cartões
          const ultimoDia     = new Date(Date.UTC(fatura.ano, fatura.mes, 0)).getUTCDate();
          const vencimento    = isoDoDia(fatura.ano, fatura.mes, Math.min(cartao.diaVencimento || 15, ultimoDia));
          const diasRestantes = diasAteData(hoje, vencimento);
          const metadataFatura = {
            cartaoId: String(cartao.id),
            mes:      String(fatura.mes),
            ano:      String(fatura.ano),
          };
          const linkFatura = `/cartoes/${cartao.id}/fatura?mes=${fatura.mes}&ano=${fatura.ano}`;

          if (diasRestantes < 0) {
            const jaNotificou = await jaNotificouRecentemente(userId, "FATURA_VENCIDA", metadataFatura);
            if (!jaNotificou) {
              await db.insert(notificacoes).values({
                userId, tipo: "FATURA_VENCIDA", severidade: "error",
                titulo:   `Fatura ${cartao.nome} vencida!`,
                mensagem: `A fatura de ${fatura.mes}/${fatura.ano} está atrasada. Valor: ${formatarMoeda(Number(fatura.total))}`,
                link: linkFatura, metadata: metadataFatura,
              });
              notificacoesCriadas++;
            }
          } else if (diasRestantes > 0 && diasRestantes <= prefs.diasAntesVencimento) {
            const jaNotificou = await jaNotificouRecentemente(userId, "FATURA_PROXIMA_VENCIMENTO", metadataFatura);
            if (!jaNotificou) {
              await db.insert(notificacoes).values({
                userId, tipo: "FATURA_PROXIMA_VENCIMENTO", severidade: "warning",
                titulo:   `Fatura ${cartao.nome} vence em ${diasRestantes} ${diasRestantes === 1 ? "dia" : "dias"}`,
                mensagem: `Vencimento: ${formatarDataParaExibicao(vencimento)}. Valor: ${formatarMoeda(Number(fatura.total))}`,
                link: linkFatura, metadata: metadataFatura,
              });
              notificacoesCriadas++;
            }
          }
        }
      }
    }

    // ── 2. Limite de cartão ───────────────────────────────────────────────────
    if (prefs.limiteCartao) {
      const cartoesUsuario = await db
        .select()
        .from(cartoes)
        .where(and(eq(cartoes.userId, userId), eq(cartoes.ativo, true)));

      for (const cartao of cartoesUsuario) {
        const limite         = Number(cartao.limite);
        const disponivel     = await calcularLimiteDisponivel(db, cartao, userId);
        const percentualUsado = ((limite - disponivel) / limite) * 100;
        const metadataLimite  = { cartaoId: String(cartao.id) };

        if (percentualUsado >= 95) {
          const jaNotificou = await jaNotificouRecentemente(userId, "LIMITE_CARTAO_95", metadataLimite);
          if (!jaNotificou) {
            await db.insert(notificacoes).values({
              userId, tipo: "LIMITE_CARTAO_95", severidade: "error",
              titulo:   `Limite do ${cartao.nome} quase esgotado!`,
              mensagem: `${percentualUsado.toFixed(0)}% do limite usado. Disponível: ${formatarMoeda(disponivel)}`,
              link: `/cartoes`,
              metadata: { ...metadataLimite, percentual: String(percentualUsado) },
            });
            notificacoesCriadas++;
          }
        } else if (percentualUsado >= 80) {
          const jaNotificou = await jaNotificouRecentemente(userId, "LIMITE_CARTAO_80", metadataLimite);
          if (!jaNotificou) {
            await db.insert(notificacoes).values({
              userId, tipo: "LIMITE_CARTAO_80", severidade: "warning",
              titulo:   `Atenção ao limite do ${cartao.nome}`,
              mensagem: `${percentualUsado.toFixed(0)}% do limite usado. Disponível: ${formatarMoeda(disponivel)}`,
              link: `/cartoes`,
              metadata: { ...metadataLimite, percentual: String(percentualUsado) },
            });
            notificacoesCriadas++;
          }
        }
      }
    }

    // ── 3. Orçamento por categoria (planejamento) ─────────────────────────────
    // Tudo da categoria no mês atual, pela data da compra (estorno abate). Um aviso de cada
    // nível por categoria e mês; quem já recebeu o de estouro não recebe o de 80% depois.
    if (prefs.orcamento) {
      const tetos = await db.select().from(orcamentos).where(eq(orcamentos.userId, userId));
      if (tetos.length > 0) {
        const [anoHoje, mesHoje] = hoje.split("-").map(Number);
        const { inicio, fimExclusivo } = intervaloMesUtc(anoHoje, mesHoje);
        const mesRef = hoje.slice(0, 7);
        const gastos = await db
          .select({ categoria: transacoes.categoria, tipo: transacoes.tipo, valor: transacoes.valor })
          .from(transacoes)
          .where(and(
            eq(transacoes.userId, userId),
            gte(transacoes.data, inicio),
            lt(transacoes.data, fimExclusivo),
            inArray(transacoes.tipo, ["saida", "estorno"]),
            inArray(transacoes.categoria, tetos.map((t) => t.categoria)),
          ));

        for (const teto of tetos) {
          // O valor deste mês, se houver, senão o base
          const valorTeto = valorOrcamentoNoMes({ categoria: teto.categoria, valor: Number(teto.valor), valoresMes: teto.valoresMes ?? {} }, mesRef);
          if (valorTeto <= 0) continue;
          const gasto = gastos
            .filter((g) => g.categoria === teto.categoria)
            .reduce((soma, g) => soma + (g.tipo === "estorno" ? -1 : 1) * Number(g.valor), 0);
          const percentual = Math.round((gasto / valorTeto) * 100);
          const situacao = situacaoOrcamento(percentual);
          if (situacao === "ok") continue;

          const metadataOrc = { categoria: teto.categoria, mes: mesRef };
          const tipo = situacao === "estourado" ? "ORCAMENTO_ESTOURADO" : "ORCAMENTO_80";
          const jaAvisado = await jaNotificouRecentemente(
            userId,
            situacao === "estourado" ? "ORCAMENTO_ESTOURADO" : ["ORCAMENTO_80", "ORCAMENTO_ESTOURADO"],
            metadataOrc,
            24 * 31,
          );
          if (jaAvisado) continue;

          await db.insert(notificacoes).values({
            userId, tipo, severidade: situacao === "estourado" ? "error" : "warning",
            titulo: situacao === "estourado" ? `Orçamento de ${teto.categoria} estourado` : `Orçamento de ${teto.categoria} em ${percentual}%`,
            mensagem: situacao === "estourado"
              ? `Gasto de ${formatarMoeda(gasto)} no mês, ${formatarMoeda(gasto - valorTeto)} acima do orçamento de ${formatarMoeda(valorTeto)}.`
              : `Gasto de ${formatarMoeda(gasto)} de ${formatarMoeda(valorTeto)} no mês. Restam ${formatarMoeda(valorTeto - gasto)}.`,
            link: `/planejamento?aba=orcamento`,
            metadata: { ...metadataOrc, percentual: String(percentual) },
          });
          notificacoesCriadas++;
        }
      }
    }

    return NextResponse.json({
      message: "Verificação concluída",
      criadas: notificacoesCriadas,
    });
  } catch (error) {
    return respostaDeErro(error, "Erro ao verificar notificações");
  }
}