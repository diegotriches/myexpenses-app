// lib/validators/planejamento.ts
//
// Corpo das rotas de itens planejados (/api/planejamento/itens). Mensagens em português,
// porque respostaDeErro devolve a primeira ao usuário.

import { z } from "zod";
import { MAX_DESCRICAO } from "@/lib/validators/financeiro";
import { HORIZONTE_MESES } from "@/utils/planejamento";

const camposItem = {
  descricao: z.string({ message: "Informe a descrição" }).trim().min(1, "Informe a descrição").max(MAX_DESCRICAO, `Descrição com até ${MAX_DESCRICAO} caracteres`),
  tipo: z.enum(["entrada", "saida"], { message: "Tipo inválido" }),
  valor: z.coerce.number({ message: "Valor inválido" }).positive("Informe um valor maior que zero").max(100_000_000, "Valor alto demais"),
  categoria: z.string().trim().max(100).nullish().transform((c) => c || null),
  mes: z.string({ message: "Informe o mês" }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido (use AAAA-MM)"),
};

export const esquemaNovoItem = z.object({
  ...camposItem,
  /** Repete o item nos meses seguintes (1 = só este mês) */
  repetirMeses: z.coerce.number().int().min(1).max(HORIZONTE_MESES, `Repita por até ${HORIZONTE_MESES} meses`).default(1),
});

export const esquemaEditarItem = z.object(camposItem);

/** Vários meses de uma vez, com valor próprio (simulação salva no planejamento: uma linha por parcela) */
export const esquemaItensEmLote = z.object({
  descricao: camposItem.descricao,
  tipo: camposItem.tipo,
  categoria: camposItem.categoria,
  parcelas: z.array(z.object({ mes: camposItem.mes, valor: camposItem.valor })).min(1).max(48, "Até 48 meses"),
});

export const esquemaRealizado = z.object({ realizado: z.boolean({ message: "Informe se foi lançado" }) });

/**
 * Orçamento de uma categoria de despesa: valor base mensal e, opcionalmente, outro valor em
 * meses do horizonte (`valoresMes`, "AAAA-MM" → valor). Sem `valoresMes`, os meses já
 * definidos ficam como estão.
 */
export const esquemaOrcamento = z.object({
  categoria: z.string({ message: "Escolha a categoria" }).trim().min(1, "Escolha a categoria").max(100),
  valor: z.coerce.number({ message: "Valor inválido" }).positive("Informe um valor maior que zero").max(100_000_000, "Valor alto demais"),
  valoresMes: z.record(
    z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido"),
    z.number({ message: "Valor inválido" }).positive("O valor do mês deve ser maior que zero").max(100_000_000, "Valor alto demais"),
  ).optional(),
});

/** Compra simulada na projeção (POST /api/planejamento/simular): nada é gravado */
export const esquemaSimulacao = z.object({
  descricao: z.string().trim().max(MAX_DESCRICAO).default(""),
  valor: z.coerce.number({ message: "Valor inválido" }).positive("Informe um valor maior que zero").max(100_000_000, "Valor alto demais"),
  parcelas: z.coerce.number().int().min(1, "Mínimo 1 parcela").max(48, "Até 48 parcelas"),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD)"),
  forma: z.enum(["credito", "conta"], { message: "Forma de pagamento inválida" }),
  cartaoId: z.coerce.number().int().positive().nullish().transform((c) => c ?? null),
  categoria: z.string().trim().max(100).nullish().transform((c) => c || null),
}).refine((s) => s.forma !== "credito" || s.cartaoId !== null, { message: "Escolha o cartão", path: ["cartaoId"] });

/** Liga ou desliga uma categoria na estimativa pela média */
export const esquemaEstimativa = z.object({
  categoria: z.string({ message: "Informe a categoria" }).trim().min(1, "Informe a categoria").max(100),
  sentido: z.enum(["entrada", "saida"], { message: "Sentido inválido" }),
  incluir: z.boolean({ message: "Informe se a categoria entra na estimativa" }),
});

/** Meta de economia: valor, prazo (AAAA-MM) e onde o dinheiro fica guardado */
export const esquemaMeta = z.object({
  nome: z.string({ message: "Informe o nome da meta" }).trim().min(1, "Informe o nome da meta").max(100, "Nome com até 100 caracteres"),
  valorAlvo: z.number({ message: "Informe o valor da meta" }).positive("O valor deve ser maior que zero").max(999_999_999, "Valor alto demais"),
  prazo: z.string({ message: "Informe o prazo" }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Prazo inválido"),
  contaIds: z.array(z.string().uuid("Conta inválida")).max(50).default([]),
  aplicacaoIds: z.array(z.string().uuid("Aplicação inválida")).max(200).default([]),
}).refine((m) => m.contaIds.length + m.aplicacaoIds.length > 0, {
  message: "Escolha ao menos uma conta ou aplicação onde o dinheiro fica guardado",
  path: ["contaIds"],
});
export type DadosMeta = z.infer<typeof esquemaMeta>;
