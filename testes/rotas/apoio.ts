// Apoio aos testes de rota: cria um usuário com conta e cartão, chama as rotas como o Next
// chamaria e lê o banco para conferir saldo, extrato e faturas.
import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cartoes, contas, extratoConta, faturas, transacoes, users } from "@/db/schema";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { calcularFaturaDaTransacao } from "@/utils/faturaUtils";
import { adicionarMeses } from "@/utils/dateUtils";
import { sessao } from "./sessao";

export interface Cenario {
  userId: string;
  contaId: string;
  cartaoId: number;
  diaFechamento: number;
}

/**
 * Usuário novo, "logado", com uma conta de R$ 1.000 e um cartão de crédito de R$ 5.000
 * (fecha no dia 1, vence no dia 10: toda compra cai na fatura do mês seguinte).
 */
export async function criarCenario(): Promise<Cenario> {
  const [usuario] = await db.insert(users).values({
    name: "Teste de rota",
    email: `teste-rotas-${crypto.randomUUID()}@exemplo.invalid`,
  }).returning({ id: users.id });
  const [conta] = await db.insert(contas).values({
    userId: usuario.id, nome: "Conta teste", saldoInicial: "1000.00", saldoAtual: "1000.00",
  }).returning({ id: contas.id });
  const [cartao] = await db.insert(cartoes).values({
    userId: usuario.id, nome: "Cartão teste", tipo: "credito", bandeira: "visa", empresa: "nubank",
    limite: "5000.00", diaFechamento: 1, diaVencimento: 10,
  }).returning({ id: cartoes.id });
  sessao.userId = usuario.id;
  return { userId: usuario.id, contaId: conta.id, cartaoId: cartao.id, diaFechamento: 1 };
}

/** Apaga o usuário e, em cascata, tudo o que ele criou */
export async function apagarCenario(c: Cenario | undefined) {
  sessao.userId = null;
  if (c) await db.delete(users).where(eq(users.id, c.userId));
}

type Handler<P> = (req: NextRequest, ctx: { params: Promise<P> }) => Promise<Response>;

/** Chama o handler da rota com método, endereço, corpo e parâmetros, como o Next faria */
export async function chamar<P = Record<string, string>>(
  handler: Handler<P>,
  opcoes: { metodo: string; caminho: string; corpo?: unknown; params?: P },
): Promise<{ status: number; corpo: Record<string, unknown> }> {
  const req = new NextRequest(new URL(opcoes.caminho, "http://localhost"), {
    method: opcoes.metodo,
    headers: { "Content-Type": "application/json" },
    body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
  });
  const resposta = await handler(req, { params: Promise.resolve((opcoes.params ?? {}) as P) });
  const texto = await resposta.text();
  return { status: resposta.status, corpo: texto ? JSON.parse(texto) : {} };
}

export async function saldo(contaId: string): Promise<number> {
  const [c] = await db.select({ saldo: contas.saldoAtual }).from(contas).where(eq(contas.id, contaId));
  return Number(c.saldo);
}

export async function extratoDaConta(contaId: string) {
  return db.select().from(extratoConta).where(eq(extratoConta.contaId, contaId));
}

export async function fatura(cartaoId: number, mes: number, ano: number) {
  const [f] = await db.select().from(faturas)
    .where(and(eq(faturas.cartaoId, cartaoId), eq(faturas.mes, mes), eq(faturas.ano, ano)));
  return f ?? null;
}

export async function transacoesDoUsuario(userId: string) {
  return db.select().from(transacoes).where(eq(transacoes.userId, userId));
}

/** Hoje (BRT) somado de n meses, em AAAA-MM-DD */
export function diaDaqui(meses: number): string {
  return meses === 0 ? hojeBrt() : adicionarMeses(new Date(`${hojeBrt()}T00:00:00Z`), meses).toISOString().slice(0, 10);
}

/** Mês e ano da fatura em que uma compra nesse dia cai */
export function faturaDoDia(dia: string, diaFechamento: number) {
  return calcularFaturaDaTransacao(dia, diaFechamento);
}

/** Corpo de uma compra no crédito; com `parcelas`, a lista de parcelas mensais como o formulário monta */
export function compraNoCredito(c: Cenario, descricao: string, valorTotal: number, parcelas = 1) {
  const centavos = Math.round(valorTotal * 100);
  const base = Math.floor(centavos / parcelas);
  const sobra = centavos - base * parcelas;
  const lista = Array.from({ length: parcelas }, (_, i) => ({
    tipo: "saida",
    descricao,
    valor: ((base + (i < sobra ? 1 : 0)) / 100).toFixed(2),
    data: diaDaqui(i),
    formaPagamento: "cartao",
    cartaoId: c.cartaoId,
    parcelado: parcelas > 1,
  }));
  return parcelas > 1 ? lista : lista[0];
}
