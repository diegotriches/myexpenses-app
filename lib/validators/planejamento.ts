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

export const esquemaRealizado = z.object({ realizado: z.boolean({ message: "Informe se foi lançado" }) });

/** Orçamento de uma categoria de despesa: teto mensal, o mesmo para todos os meses */
export const esquemaOrcamento = z.object({
  categoria: z.string({ message: "Escolha a categoria" }).trim().min(1, "Escolha a categoria").max(100),
  valor: z.coerce.number({ message: "Valor inválido" }).positive("Informe um valor maior que zero").max(100_000_000, "Valor alto demais"),
});
