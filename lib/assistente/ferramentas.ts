// lib/assistente/ferramentas.ts
//
// Ferramentas que o assistente com IA pode pedir. Todas só LEEM e sempre com o
// userId da sessão: o modelo escolhe a ferramenta e os filtros, nunca de quem são
// os dados. A única "ação", propor_movimentacao, também não grava: confere e
// resolve os nomes e devolve um evento "proposta" para a tela, onde só o clique do
// usuário em Confirmar grava (pela rota normal, POST /api/transacoes). Os parâmetros vêm do modelo e são validados com Zod antes de executar.
// As definições (nome, descrição, parâmetros em JSON Schema) servem a qualquer
// provedor; cada adaptador só converte para o formato da sua API.

import { z } from "zod";
import { randomUUID } from "crypto";
import { and, asc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  aplicacoes, cartoes, categorias, contas, estabelecimentos, faturas, operacoesRv, proventosRv, transacoes,
} from "@/db/schema";
import { cotacoesDoUsuario } from "@/lib/cotacoes/cotacoesDoUsuario";
import { resumirCarteira, type OperacaoRv } from "@/utils/rendaVariavelUtils";
import { descreverRentabilidade } from "@/utils/tesouroUtils";
import { nomeCompletoAplicacao } from "@/utils/tipoAplicacao";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { formatarMoeda } from "@/utils/formatadores";
import { lerDescricao, MAX_DESCRICAO } from "@/lib/validators/financeiro";
import { buscarPorNome, type PropostaMovimentacao } from "@/utils/propostaMovimentacao";
import type { EventoAssistente } from "@/utils/assistenteIa";
import { calcularPlanejamento } from "@/lib/planejamento";
import { rotuloMes, type MesPlanejamento, type ResultadoPlanejamento } from "@/utils/planejamento";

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
  {
    name: "listar_cadastros",
    rotulo: "Consultando seus cadastros",
    description: "Categorias (de despesa e de receita), contas ativas, cartões ativos (crédito ou débito) e estabelecimentos do usuário. Use antes de propor uma movimentação, para escolher nomes que existem.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "propor_movimentacao",
    rotulo: "Preparando a movimentação",
    description: "Prepara uma despesa ou receita para o usuário CONFIRMAR num cartão na tela. Não grava nada: só o clique do usuário em Confirmar grava. Use quando ele pedir para lançar/registrar/anotar um gasto ou uma receita. Despesa à vista (dinheiro, PIX, débito) ou no cartão de crédito, parcelada ou não; receita só em dinheiro ou PIX, numa conta. Valor = total da compra (parcelada: o total, não a parcela). Se faltar algo que você não consegue deduzir (valor, conta ou cartão quando há mais de um), pergunte antes. Para corrigir uma proposta, chame de novo com os dados certos.",
    parameters: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: ["saida", "entrada"], description: "saida = despesa; entrada = receita" },
        descricao: { type: "string", description: `Texto curto do lançamento (até ${MAX_DESCRICAO} caracteres), ex.: 'Almoço iFood'` },
        valor: { type: "number", description: "Valor total em reais, positivo" },
        data: { type: "string", description: "AAAA-MM-DD; sem data = hoje" },
        categoria: { type: "string", description: "Nome de uma categoria do usuário do mesmo tipo" },
        formaPagamento: { type: "string", enum: ["dinheiro", "pix", "cartao"], description: "cartao = crédito ou débito (informe o cartão)" },
        conta: { type: "string", description: "Nome da conta (dinheiro ou PIX); dispensável se ele tiver só uma" },
        cartao: { type: "string", description: "Nome do cartão (forma cartao); dispensável se ele tiver só um" },
        parcelas: { type: "integer", minimum: 1, maximum: 48, description: "Só no cartão de crédito; 1 ou ausente = à vista" },
        estabelecimento: { type: "string", description: "Opcional: nome de um estabelecimento cadastrado" },
      },
      required: ["tipo", "descricao", "valor", "categoria", "formaPagamento"],
    },
  },
  {
    name: "projecao_planejamento",
    rotulo: "Consultando o planejamento",
    description: "Projeção dos próximos 12 meses (a mesma da página Planejamento): para cada mês, entradas, saídas e saldo projetado no fim do mês, separados por origem (faturas do cartão no mês do vencimento, recorrências, itens planejados e estimativas pela média ou pelo orçamento); o menor saldo projetado; e os orçamentos por categoria no mês atual (gasto x teto). Use para 'quanto vou ter em março?', 'vou ficar no vermelho?', 'como está meu orçamento?'.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "simular_compra",
    rotulo: "Simulando a compra",
    description: "Simula uma compra na projeção dos próximos 12 meses, sem gravar nada: devolve o saldo de cada mês com e sem a compra, o menor saldo e o primeiro mês que ficaria negativo. No cartão de crédito, cada parcela entra no mês do vencimento da fatura. Use para 'posso comprar X?', 'e se eu parcelar em 10x?'. Se faltar o valor, pergunte. Se o cartão citado não existir ou houver mais de um possível, diga isso ao usuário e pergunte qual usar: não troque por outro cartão por conta própria.",
    parameters: {
      type: "object",
      properties: {
        valor: { type: "number", description: "Valor total da compra, em reais" },
        parcelas: { type: "integer", minimum: 1, maximum: 48, description: "1 = à vista (padrão)" },
        forma: { type: "string", enum: ["credito", "conta"], description: "credito = cartão de crédito (padrão); conta = à vista, PIX ou débito" },
        cartao: { type: "string", description: "Nome do cartão de crédito; dispensável se ele tiver só um" },
        data: { type: "string", description: "Data da compra, AAAA-MM-DD; sem data = hoje (não pode ser de mês passado)" },
        descricao: { type: "string", description: "O que é, ex.: 'TV nova'" },
      },
      required: ["valor"],
    },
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
  listar_cadastros: z.object({}),
  propor_movimentacao: z.object({
    tipo: z.enum(["saida", "entrada"]),
    descricao: z.string(),
    valor: z.number().positive().max(10_000_000),
    data: dataIso.optional(),
    categoria: z.string().min(1).max(100),
    formaPagamento: z.enum(["dinheiro", "pix", "cartao"]),
    conta: z.string().max(150).optional(),
    cartao: z.string().max(150).optional(),
    parcelas: z.number().int().min(1).max(48).optional(),
    estabelecimento: z.string().max(150).optional(),
  }),
  projecao_planejamento: z.object({}),
  simular_compra: z.object({
    valor: z.number().positive().max(100_000_000),
    parcelas: z.number().int().min(1).max(48).default(1),
    forma: z.enum(["credito", "conta"]).default("credito"),
    cartao: z.string().max(150).optional(),
    data: dataIso.optional(),
    descricao: z.string().max(MAX_DESCRICAO).optional(),
  }),
};
type NomeFerramenta = keyof typeof ESQUEMAS;

/** `evento`: o adaptador repassa para a tela (a proposta de movimentação vira um cartão) */
export type ResultadoFerramenta =
  | { ok: true; resultado: unknown; evento?: EventoAssistente }
  | { ok: false; erro: string };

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
      case "listar_cadastros": return { ok: true, resultado: await listarCadastros(userId) };
      case "propor_movimentacao": return await proporMovimentacao(userId, ESQUEMAS.propor_movimentacao.parse(entrada ?? {}));
      case "projecao_planejamento": return { ok: true, resultado: resumirProjecao(await calcularPlanejamento(userId)) };
      case "simular_compra": return await simularCompra(userId, ESQUEMAS.simular_compra.parse(entrada ?? {}));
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

// ── Cadastros e proposta de movimentação ─────────────────────────────────────

const MAX_OPCOES = 40;

async function cadastrosDoUsuario(userId: string) {
  const [cats, contasAtivas, cartoesAtivos, estabs] = await Promise.all([
    db.select({ nome: categorias.nome, tipo: categorias.tipo }).from(categorias).where(eq(categorias.userId, userId)).orderBy(asc(categorias.nome)),
    db.select({ id: contas.id, nome: contas.nome, banco: contas.banco }).from(contas).where(and(eq(contas.userId, userId), eq(contas.ativo, true))).orderBy(asc(contas.nome)),
    db.select({ id: cartoes.id, nome: cartoes.nome, tipo: cartoes.tipo, contaVinculadaId: cartoes.contaVinculadaId })
      .from(cartoes).where(and(eq(cartoes.userId, userId), eq(cartoes.ativo, true))).orderBy(asc(cartoes.nome)),
    db.select({ id: estabelecimentos.id, nome: estabelecimentos.nome }).from(estabelecimentos).where(eq(estabelecimentos.userId, userId)).orderBy(asc(estabelecimentos.nome)),
  ]);
  return { cats, contasAtivas, cartoesAtivos, estabs };
}

async function listarCadastros(userId: string) {
  const { cats, contasAtivas, cartoesAtivos, estabs } = await cadastrosDoUsuario(userId);
  return {
    categoriasDespesa: cats.filter((c) => c.tipo !== "entrada").map((c) => c.nome),
    categoriasReceita: cats.filter((c) => c.tipo !== "saida").map((c) => c.nome),
    contas: contasAtivas.map((c) => ({ nome: c.nome, banco: c.banco })),
    cartoes: cartoesAtivos.map((c) => ({ nome: c.nome, tipo: c.tipo === "debito" ? "débito" : "crédito" })),
    estabelecimentos: estabs.map((e) => e.nome),
  };
}

/** Texto do erro de nome não encontrado ou ambíguo, com as opções para o modelo perguntar */
function erroDeNome(campo: string, texto: string, r: { motivo: "nenhum" | "varios"; opcoes: string[] }) {
  const opcoes = r.opcoes.slice(0, MAX_OPCOES).join(", ") || "nenhum cadastrado";
  return r.motivo === "varios"
    ? `${campo} "${texto}" é ambíguo; pergunte qual destes: ${opcoes}`
    : `${campo} "${texto}" não existe; as opções são: ${opcoes}`;
}

type EntradaProposta = z.infer<typeof ESQUEMAS.propor_movimentacao>;

async function proporMovimentacao(userId: string, p: EntradaProposta): Promise<ResultadoFerramenta> {
  const falha = (erro: string): ResultadoFerramenta => ({ ok: false, erro });
  const descricao = lerDescricao(p.descricao);
  if (!descricao) return falha(`descrição obrigatória, até ${MAX_DESCRICAO} caracteres`);
  const valor = Math.round(p.valor * 100) / 100;
  if (valor <= 0) return falha("valor precisa ser maior que zero");
  const data = p.data ?? hojeBrt();
  const dataLida = new Date(`${data}T00:00:00Z`);
  if (Number.isNaN(dataLida.getTime()) || dataLida.toISOString().slice(0, 10) !== data) return falha("data inválida");
  if (p.tipo === "entrada" && p.formaPagamento === "cartao") return falha("receita só em dinheiro ou PIX, numa conta");

  const { cats, contasAtivas, cartoesAtivos, estabs } = await cadastrosDoUsuario(userId);

  const doTipo = cats.filter((c) => c.tipo === p.tipo || c.tipo === "ambos");
  const cat = buscarPorNome(p.categoria, doTipo);
  if (!cat.ok) return falha(erroDeNome("categoria", p.categoria, cat));

  let conta: { id: string; nome: string } | null = null;
  let cartao: (typeof cartoesAtivos)[number] | null = null;
  if (p.formaPagamento === "cartao") {
    if (p.cartao) {
      const r = buscarPorNome(p.cartao, cartoesAtivos);
      if (!r.ok) return falha(erroDeNome("cartão", p.cartao, r));
      cartao = r.item;
    } else if (cartoesAtivos.length === 1) {
      cartao = cartoesAtivos[0];
    } else {
      return falha(cartoesAtivos.length ? `informe o cartão: ${cartoesAtivos.map((c) => c.nome).join(", ")}` : "o usuário não tem cartão ativo");
    }
    if (cartao.tipo === "debito" && !cartao.contaVinculadaId) return falha(`o cartão de débito "${cartao.nome}" não tem conta vinculada; o usuário precisa vincular em Cartões`);
  } else {
    if (p.conta) {
      const r = buscarPorNome(p.conta, contasAtivas);
      if (!r.ok) return falha(erroDeNome("conta", p.conta, r));
      conta = r.item;
    } else if (contasAtivas.length === 1) {
      conta = contasAtivas[0];
    } else {
      return falha(contasAtivas.length ? `informe a conta: ${contasAtivas.map((c) => c.nome).join(", ")}` : "o usuário não tem conta ativa");
    }
  }

  const parcelas = p.parcelas ?? 1;
  if (parcelas > 1 && cartao?.tipo === "debito") return falha("parcelamento só no cartão de crédito");
  if (parcelas > 1 && !cartao) return falha("parcelamento só no cartão de crédito");

  let estabelecimento: { id: string; nome: string } | null = null;
  if (p.estabelecimento) {
    const r = buscarPorNome(p.estabelecimento, estabs);
    if (!r.ok) {
      return falha(r.motivo === "varios"
        ? erroDeNome("estabelecimento", p.estabelecimento, r)
        : `estabelecimento "${p.estabelecimento}" não está cadastrado; proponha sem estabelecimento (ele pode cadastrar depois)`);
    }
    estabelecimento = r.item;
  }

  const proposta: PropostaMovimentacao = {
    id: randomUUID(),
    tipo: p.tipo,
    descricao,
    valor,
    data,
    categoria: cat.item.nome,
    formaPagamento: p.formaPagamento,
    contaId: conta?.id ?? null,
    contaNome: conta?.nome ?? null,
    cartaoId: cartao?.id ?? null,
    cartaoNome: cartao?.nome ?? null,
    cartaoTipo: cartao ? (cartao.tipo === "debito" ? "debito" : "credito") : null,
    parcelas,
    estabelecimentoId: estabelecimento?.id ?? null,
    estabelecimentoNome: estabelecimento?.nome ?? null,
  };
  const pagamento = cartao ? `cartão ${cartao.nome}${parcelas > 1 ? ` em ${parcelas}x` : ""}` : `${p.formaPagamento} · ${conta?.nome}`;
  return {
    ok: true,
    resultado: {
      status: "aguardando_confirmacao",
      aviso: "NADA FOI GRAVADO. A tela mostra um cartão com Confirmar, Abrir no formulário e Cancelar; só o usuário grava. Diga em uma frase curta que preparou o lançamento para ele conferir e confirmar.",
      resumo: `${p.tipo === "saida" ? "Despesa" : "Receita"} "${descricao}", ${formatarMoeda(valor)}, ${data}, ${cat.item.nome}, ${pagamento}${estabelecimento ? `, ${estabelecimento.nome}` : ""}`,
    },
    evento: { tipo: "proposta", proposta },
  };
}

// ── Planejamento: projeção e simulação (só leitura) ──────────────────────────

/** Mês da projeção em poucos números, por origem (o modelo não precisa de cada linha) */
function resumirMes(m: MesPlanejamento) {
  const soma = (filtro: (l: MesPlanejamento["linhas"][number]) => boolean) =>
    r2(m.linhas.filter((l) => !l.realizado && filtro(l)).reduce((s, l) => s + l.valor, 0));
  return {
    mes: rotuloMes(m.mes),
    entradas: m.entradas,
    saidas: m.saidas,
    saldoFimDoMes: m.saldoFinal,
    entradasPorOrigem: {
      recorrencias: soma((l) => l.sentido === "entrada" && l.origem === "recorrencia"),
      planejadas: soma((l) => l.sentido === "entrada" && l.origem === "planejado"),
      estimadasPelaMedia: soma((l) => l.sentido === "entrada" && l.origem === "estimativa"),
    },
    saidasPorOrigem: {
      faturasCartao: soma((l) => l.origem === "fatura"),
      recorrencias: soma((l) => l.sentido === "saida" && l.origem === "recorrencia"),
      planejadas: soma((l) => l.sentido === "saida" && l.origem === "planejado"),
      estimadasPelaMediaOuOrcamento: soma((l) => l.sentido === "saida" && l.origem === "estimativa"),
      compraSimulada: soma((l) => l.origem === "simulacao"),
      reservaParaMetas: soma((l) => l.origem === "meta"),
    },
  };
}

const menorSaldo = (r: ResultadoPlanejamento) => {
  const m = r.meses.reduce((min, x) => (x.saldoFinal < min.saldoFinal ? x : min), r.meses[0]);
  return { mes: rotuloMes(m.mes), saldo: m.saldoFinal };
};

function resumirProjecao(r: ResultadoPlanejamento) {
  return {
    observacao: "Projeção a partir do saldo das contas ativas, sem as contas das metas de economia (dinheiro separado); o que falta para cada meta sai todo mês como reserva até o prazo. Cartão de crédito conta no mês do vencimento da fatura; receitas e gastos sem recorrência entram pela média dos últimos meses (ou pelo orçamento da categoria, quando há). É estimativa, não garantia.",
    hoje: r.hoje,
    saldoAtual: r.saldoAtual,
    menorSaldoProjetado: menorSaldo(r),
    meses: r.meses.map(resumirMes),
    reservadoNasContasDasMetas: r.reservadoMetas,
    metasDeEconomia: r.metas.map((m) => ({
      nome: m.nome, valorAlvo: m.valorAlvo, prazo: rotuloMes(m.prazo), guardado: m.guardado, falta: m.falta,
      guardarPorMes: m.aporteMensal, mesesRestantes: m.mesesRestantes,
      situacao: { atingida: "atingida", no_caminho: "no caminho (a projeção comporta)", apertado: "não cabe: o saldo disponível fica negativo", vencida: "prazo passou sem atingir" }[m.status],
      mesEmQueOSaldoFicaNegativo: m.mesNegativo ? rotuloMes(m.mesNegativo) : null,
    })),
    orcamentosDoMesAtual: r.orcamentos.map((o) => ({ categoria: o.categoria, orcamento: o.orcamento, gasto: o.gasto, percentual: o.percentual, previstoAteOFimDoMes: o.previsto })),
  };
}

type EntradaSimulacao = z.infer<typeof ESQUEMAS.simular_compra>;

async function simularCompra(userId: string, p: EntradaSimulacao): Promise<ResultadoFerramenta> {
  const falha = (erro: string): ResultadoFerramenta => ({ ok: false, erro });
  const data = p.data ?? hojeBrt();
  if (data.slice(0, 7) < hojeBrt().slice(0, 7)) return falha("a data da compra não pode ser de um mês que já passou");

  let cartao: { id: number; nome: string } | null = null;
  if (p.forma === "credito") {
    const credito = await db.select({ id: cartoes.id, nome: cartoes.nome }).from(cartoes)
      .where(and(eq(cartoes.userId, userId), eq(cartoes.ativo, true), eq(cartoes.tipo, "credito")))
      .orderBy(asc(cartoes.nome));
    if (p.cartao) {
      const r = buscarPorNome(p.cartao, credito);
      if (!r.ok) return falha(erroDeNome("cartão de crédito", p.cartao, r));
      cartao = r.item;
    } else if (credito.length === 1) {
      cartao = credito[0];
    } else {
      return falha(credito.length ? `informe o cartão: ${credito.map((c) => c.nome).join(", ")}` : "o usuário não tem cartão de crédito ativo; simule na conta");
    }
  }

  const simulacao = {
    descricao: p.descricao?.trim() ?? "",
    valor: Math.round(p.valor * 100) / 100,
    parcelas: p.parcelas,
    data,
    forma: p.forma,
    cartaoId: cartao?.id ?? null,
    categoria: null,
  };
  const [sem, com] = await Promise.all([calcularPlanejamento(userId), calcularPlanejamento(userId, simulacao)]);
  const parcelasNoHorizonte = com.meses.flatMap((m) => m.linhas.filter((l) => l.origem === "simulacao").map((l) => ({ mes: rotuloMes(m.mes), valor: l.valor })));
  const noHorizonte = r2(parcelasNoHorizonte.reduce((s, x) => s + x.valor, 0));
  const negativo = com.meses.find((m) => m.saldoFinal < 0);

  return {
    ok: true,
    resultado: {
      observacao: "Simulação: nada foi gravado. A compra soma por cima da projeção normal. Para registrar, o usuário pode usar 'Simular compra' na página Planejamento (que salva como itens planejados) ou lançar a compra.",
      compra: {
        descricao: simulacao.descricao || null,
        valor: simulacao.valor,
        parcelas: simulacao.parcelas,
        forma: cartao ? `cartão ${cartao.nome}` : "conta",
        data,
      },
      parcelasNoHorizonte,
      valorQueCaiDepoisDoHorizonte: r2(simulacao.valor - noHorizonte),
      saldoPorMes: com.meses.map((m, i) => ({ mes: rotuloMes(m.mes), semACompra: sem.meses[i].saldoFinal, comACompra: m.saldoFinal })),
      menorSaldoSemACompra: menorSaldo(sem),
      menorSaldoComACompra: menorSaldo(com),
      primeiroMesNegativoComACompra: negativo ? rotuloMes(negativo.mes) : null,
    },
  };
}
