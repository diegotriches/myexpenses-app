// lib/assistente/ferramentas.ts
//
// Ferramentas que o assistente com IA pode pedir. Todas só LEEM e sempre com o
// userId da sessão: o modelo escolhe a ferramenta e os filtros, nunca de quem são
// os dados. Os parâmetros vêm do modelo e são validados com Zod antes de executar.
// As definições (nome, descrição, parâmetros em JSON Schema) servem a qualquer
// provedor; cada adaptador só converte para o formato da sua API.

import { z } from "zod";
import { and, asc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  aplicacoes, cartoes, contas, estabelecimentos, faturas, operacoesRv, proventosRv, transacoes,
} from "@/db/schema";
import { cotacoesDoUsuario } from "@/lib/cotacoes/cotacoesDoUsuario";
import { resumirCarteira, type OperacaoRv } from "@/utils/rendaVariavelUtils";
import { descreverRentabilidade } from "@/utils/tesouroUtils";
import { nomeCompletoAplicacao } from "@/utils/tipoAplicacao";

export interface DefinicaoFerramenta {
  name: string;
  description: string;
  parameters: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  /** O que a tela mostra enquanto a ferramenta roda ("Consultando faturas...") */
  rotulo: string;
}

export const FERRAMENTAS: DefinicaoFerramenta[] = [
  {
    name: "gastos_por_categoria",
    rotulo: "Somando gastos por categoria",
    description: "Total de despesas (ou receitas) por categoria num período, do maior para o menor. Estornos abatem a despesa; compras no cartão contam na data da compra. Use para 'quanto gastei com X', 'onde gastei mais' e comparações entre períodos (chame uma vez por período).",
    parameters: {
      type: "object",
      properties: {
        inicio: { type: "string", description: "Data inicial, AAAA-MM-DD" },
        fim: { type: "string", description: "Data final (inclusive), AAAA-MM-DD" },
        tipo: { type: "string", enum: ["saida", "entrada"], description: "saida = despesas (padrão); entrada = receitas" },
      },
      required: ["inicio", "fim"],
    },
  },
  {
    name: "buscar_movimentacoes",
    rotulo: "Buscando movimentações",
    description: "Lista movimentações com filtros (texto na descrição, estabelecimento ou categoria; categoria exata; período; faixa de valor; tipo). Devolve quantas existem, a soma e até 'limite' itens (padrão 20, máximo 50), das mais recentes para as mais antigas.",
    parameters: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Trecho da descrição ou do estabelecimento, ex.: 'ifood', 'uber'" },
        categoria: { type: "string", description: "Categoria exata, ex.: 'Mercado', 'Delivery'" },
        inicio: { type: "string", description: "AAAA-MM-DD" },
        fim: { type: "string", description: "AAAA-MM-DD" },
        valorMin: { type: "number" },
        valorMax: { type: "number" },
        tipo: { type: "string", enum: ["entrada", "saida", "estorno"] },
        limite: { type: "integer", minimum: 1, maximum: 50 },
      },
    },
  },
  {
    name: "listar_faturas",
    rotulo: "Consultando faturas",
    description: "Faturas dos cartões de crédito com mês, vencimento, total e se foi paga. 'abertas' = ainda não pagas (padrão); 'pagas' e 'todas' trazem as 24 mais recentes.",
    parameters: {
      type: "object",
      properties: {
        situacao: { type: "string", enum: ["abertas", "pagas", "todas"] },
        cartao: { type: "string", description: "Parte do nome do cartão, ex.: 'Nubank'" },
      },
    },
  },
  {
    name: "saldos_contas",
    rotulo: "Consultando saldos",
    description: "Saldo atual de cada conta ativa e o total.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "resumo_investimentos",
    rotulo: "Consultando investimentos",
    description: "Renda fixa ativa (principal, valor bruto confirmado na última atualização de rendimentos, rentabilidade, vencimento) e carteira de renda variável (quantidade, preço médio, valor de mercado pela última cotação, resultado), com proventos recebidos por ano.",
    parameters: { type: "object", properties: {} },
  },
];

const ROTULOS = new Map(FERRAMENTAS.map((f) => [f.name, f.rotulo]));
export const rotuloDaFerramenta = (nome: string) => ROTULOS.get(nome) ?? "Consultando seus dados";

// ── Validação ────────────────────────────────────────────────────────────────

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use AAAA-MM-DD");
const ESQUEMAS = {
  gastos_por_categoria: z.object({ inicio: dataIso, fim: dataIso, tipo: z.enum(["saida", "entrada"]).default("saida") }),
  buscar_movimentacoes: z.object({
    texto: z.string().max(100).optional(), categoria: z.string().max(100).optional(),
    inicio: dataIso.optional(), fim: dataIso.optional(),
    valorMin: z.number().optional(), valorMax: z.number().optional(),
    tipo: z.enum(["entrada", "saida", "estorno"]).optional(), limite: z.number().int().min(1).max(50).optional(),
  }),
  listar_faturas: z.object({ situacao: z.enum(["abertas", "pagas", "todas"]).default("abertas"), cartao: z.string().max(100).optional() }),
  saldos_contas: z.object({}),
  resumo_investimentos: z.object({}),
};
type NomeFerramenta = keyof typeof ESQUEMAS;

export type ResultadoFerramenta = { ok: true; resultado: unknown } | { ok: false; erro: string };

/** Executa a ferramenta pedida; erro (nome desconhecido, entrada inválida) vira texto para devolver ao modelo */
export async function executarFerramenta(userId: string, nome: string, entrada: unknown): Promise<ResultadoFerramenta> {
  try {
    if (!(nome in ESQUEMAS)) return { ok: false, erro: `ferramenta desconhecida: ${nome}` };
    switch (nome as NomeFerramenta) {
      case "gastos_por_categoria": return { ok: true, resultado: await gastosPorCategoria(userId, ESQUEMAS.gastos_por_categoria.parse(entrada ?? {})) };
      case "buscar_movimentacoes": return { ok: true, resultado: await buscarMovimentacoes(userId, ESQUEMAS.buscar_movimentacoes.parse(entrada ?? {})) };
      case "listar_faturas": return { ok: true, resultado: await listarFaturas(userId, ESQUEMAS.listar_faturas.parse(entrada ?? {})) };
      case "saldos_contas": return { ok: true, resultado: await saldosContas(userId) };
      case "resumo_investimentos": return { ok: true, resultado: await resumoInvestimentos(userId) };
    }
  } catch (erro) {
    if (erro instanceof z.ZodError) {
      return { ok: false, erro: `entrada inválida: ${erro.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
    }
    console.error(`[Assistente] ferramenta ${nome} falhou:`, erro);
    return { ok: false, erro: "a consulta falhou no servidor" };
  }
}

// ── Consultas ────────────────────────────────────────────────────────────────

const r2 = (n: number) => Math.round(n * 100) / 100;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Filtro de período sobre transacoes.data (meia-noite UTC do dia, como o app grava) */
function filtrosPeriodo(userId: string, inicio?: string, fim?: string): SQL[] {
  const filtros: SQL[] = [eq(transacoes.userId, userId)];
  if (inicio) filtros.push(gte(transacoes.data, new Date(`${inicio}T00:00:00.000Z`)));
  if (fim) filtros.push(lte(transacoes.data, new Date(`${fim}T23:59:59.999Z`)));
  return filtros;
}

async function gastosPorCategoria(userId: string, p: { inicio: string; fim: string; tipo: "saida" | "entrada" }) {
  const linhas = await db.select({ tipo: transacoes.tipo, valor: transacoes.valor, categoria: transacoes.categoria })
    .from(transacoes).where(and(...filtrosPeriodo(userId, p.inicio, p.fim)));

  const porCategoria = new Map<string, { total: number; quantidade: number }>();
  for (const t of linhas) {
    const entra = p.tipo === "saida" ? t.tipo === "saida" || t.tipo === "estorno" : t.tipo === "entrada";
    if (!entra) continue;
    const cat = t.categoria || "Sem categoria";
    const atual = porCategoria.get(cat) ?? { total: 0, quantidade: 0 };
    atual.total += t.tipo === "estorno" ? -Number(t.valor) : Number(t.valor);
    atual.quantidade += 1;
    porCategoria.set(cat, atual);
  }
  const categorias = [...porCategoria]
    .map(([categoria, v]) => ({ categoria, total: r2(v.total), quantidade: v.quantidade }))
    .sort((a, b) => b.total - a.total);
  return { periodo: `${p.inicio} a ${p.fim}`, tipo: p.tipo, total: r2(categorias.reduce((s, c) => s + c.total, 0)), categorias };
}

async function buscarMovimentacoes(userId: string, p: {
  texto?: string; categoria?: string; inicio?: string; fim?: string;
  valorMin?: number; valorMax?: number; tipo?: "entrada" | "saida" | "estorno"; limite?: number;
}) {
  const filtros = filtrosPeriodo(userId, p.inicio, p.fim);
  if (p.tipo) filtros.push(eq(transacoes.tipo, p.tipo));
  const [linhas, nomesEstab, nomesConta, nomesCartao] = await Promise.all([
    db.select().from(transacoes).where(and(...filtros)),
    db.select({ id: estabelecimentos.id, nome: estabelecimentos.nome }).from(estabelecimentos).where(eq(estabelecimentos.userId, userId)),
    db.select({ id: contas.id, nome: contas.nome }).from(contas).where(eq(contas.userId, userId)),
    db.select({ id: cartoes.id, nome: cartoes.nome }).from(cartoes).where(eq(cartoes.userId, userId)),
  ]);
  const estab = new Map(nomesEstab.map((e) => [e.id, e.nome]));
  const conta = new Map(nomesConta.map((c) => [c.id, c.nome]));
  const cartao = new Map(nomesCartao.map((c) => [c.id, c.nome]));

  const texto = p.texto ? semAcento(p.texto) : null;
  const encontradas = linhas
    .filter((t) => !p.categoria || semAcento(t.categoria ?? "") === semAcento(p.categoria))
    .filter((t) => p.valorMin === undefined || Number(t.valor) >= p.valorMin)
    .filter((t) => p.valorMax === undefined || Number(t.valor) <= p.valorMax)
    .filter((t) => !texto || semAcento(`${t.descricao ?? ""} ${t.estabelecimentoId ? estab.get(t.estabelecimentoId) ?? "" : ""} ${t.categoria ?? ""}`).includes(texto))
    .sort((a, b) => b.data.getTime() - a.data.getTime());

  const limite = Math.min(p.limite ?? 20, 50);
  return {
    encontradas: encontradas.length,
    soma: r2(encontradas.reduce((s, t) => s + (t.tipo === "estorno" ? -1 : 1) * Number(t.valor), 0)),
    mostrando: Math.min(limite, encontradas.length),
    movimentacoes: encontradas.slice(0, limite).map((t) => ({
      data: dia(t.data),
      descricao: t.descricao,
      valor: Number(t.valor),
      tipo: t.tipo,
      categoria: t.categoria,
      estabelecimento: t.estabelecimentoId ? estab.get(t.estabelecimentoId) ?? null : null,
      pagamento: t.cartaoId ? `cartão ${cartao.get(t.cartaoId) ?? ""}`.trim() : t.contaId ? `${t.formaPagamento ?? ""} · ${conta.get(t.contaId) ?? ""}` : t.formaPagamento,
      parcela: t.parcelado && t.parcelaAtual && t.parcelas ? `${t.parcelaAtual}/${t.parcelas}` : null,
    })),
  };
}

async function listarFaturas(userId: string, p: { situacao: "abertas" | "pagas" | "todas"; cartao?: string }) {
  const [lista, cartoesUsuario] = await Promise.all([
    db.select().from(faturas).where(eq(faturas.userId, userId)).orderBy(asc(faturas.ano), asc(faturas.mes)),
    db.select().from(cartoes).where(eq(cartoes.userId, userId)),
  ]);
  const porId = new Map(cartoesUsuario.map((c) => [c.id, c]));
  const filtro = p.cartao ? semAcento(p.cartao) : null;

  const todas = lista
    .filter((f) => p.situacao === "todas" || (p.situacao === "pagas" ? f.paga : !f.paga))
    .filter((f) => !filtro || semAcento(porId.get(f.cartaoId)?.nome ?? "").includes(filtro))
    .map((f) => {
      const c = porId.get(f.cartaoId);
      const ultimoDia = new Date(Date.UTC(f.ano, f.mes, 0)).getUTCDate();
      const diaVenc = Math.min(c?.diaVencimento ?? ultimoDia, ultimoDia);
      return {
        cartao: c?.nome ?? "Cartão",
        mesAno: `${String(f.mes).padStart(2, "0")}/${f.ano}`,
        vencimento: `${f.ano}-${String(f.mes).padStart(2, "0")}-${String(diaVenc).padStart(2, "0")}`,
        total: Number(f.total),
        paga: f.paga,
        pagaEm: f.dataPagamento,
      };
    })
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1));
  const faturasDevolvidas = p.situacao === "abertas" ? todas : todas.slice(-24);
  return { quantidade: todas.length, mostrando: faturasDevolvidas.length, faturas: faturasDevolvidas };
}

async function saldosContas(userId: string) {
  const lista = await db.select().from(contas).where(and(eq(contas.userId, userId), eq(contas.ativo, true)));
  const saldos = lista.map((c) => ({ conta: c.nome, banco: c.banco, saldo: Number(c.saldoAtual) }));
  return { total: r2(saldos.reduce((s, c) => s + c.saldo, 0)), contas: saldos };
}

async function resumoInvestimentos(userId: string) {
  const [rf, ops, provs] = await Promise.all([
    db.select().from(aplicacoes).where(and(eq(aplicacoes.userId, userId), eq(aplicacoes.resgatada, false))),
    db.select().from(operacoesRv).where(eq(operacoesRv.userId, userId)).orderBy(asc(operacoesRv.data), asc(operacoesRv.createdAt)),
    db.select({ data: proventosRv.data, valor: proventosRv.valorLiquido }).from(proventosRv).where(eq(proventosRv.userId, userId)),
  ]);

  const rendaFixa = rf.map((a) => ({
    nome: nomeCompletoAplicacao(a),
    rentabilidade: descreverRentabilidade(a),
    principal: Number(a.valorPrincipal),
    valorBrutoConfirmado: r2(Number(a.valorAtual)),
    vencimento: a.dataVencimento ? dia(a.dataVencimento) : "liquidez diária",
    tributacao: a.tributacao,
  }));

  const operacoes: OperacaoRv[] = ops.map((o) => ({
    id: o.id, ticker: o.ticker, tipoAtivo: o.tipoAtivo, tipo: o.tipo, data: o.data,
    quantidade: o.quantidade, precoUnitario: Number(o.precoUnitario), taxas: Number(o.taxas), evento: o.evento,
  }));
  const tickers = Array.from(new Set(operacoes.map((o) => o.ticker)));
  const carteira = resumirCarteira(operacoes, await cotacoesDoUsuario(userId, tickers));

  const proventosPorAno = new Map<string, number>();
  for (const p of provs) proventosPorAno.set(p.data.slice(0, 4), (proventosPorAno.get(p.data.slice(0, 4)) ?? 0) + Number(p.valor));

  return {
    observacao: "Renda fixa: valor bruto confirmado na última atualização de rendimentos (sem IR). Renda variável: valor de mercado pela última cotação salva; ativo sem cotação entra pelo custo.",
    rendaFixa: {
      totalPrincipal: r2(rendaFixa.reduce((s, a) => s + a.principal, 0)),
      totalBrutoConfirmado: r2(rendaFixa.reduce((s, a) => s + a.valorBrutoConfirmado, 0)),
      aplicacoes: rendaFixa,
    },
    rendaVariavel: {
      valorMercado: r2(carteira.valorMercado),
      custoTotal: r2(carteira.custoTotal),
      resultadoNaoRealizado: r2(carteira.resultadoNaoRealizado),
      resultadoRealizado: r2(carteira.resultadoRealizado),
      posicoes: carteira.ativos.map((a) => ({
        ticker: a.ticker, tipo: a.tipoAtivo, quantidade: a.quantidade, precoMedio: r2(a.precoMedio),
        cotacao: a.cotacao, valorMercado: r2(a.valorMercado), resultado: r2(a.resultadoNaoRealizado),
      })),
    },
    proventosPorAno: Object.fromEntries([...proventosPorAno].map(([ano, v]) => [ano, r2(v)])),
  };
}
