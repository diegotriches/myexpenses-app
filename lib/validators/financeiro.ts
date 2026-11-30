// lib/validators/financeiro.ts
import { z } from "zod";

const valorPositivo = z.coerce.number().positive();

/** Tamanho máximo da descrição (o mesmo do campo no formulário) */
export const MAX_DESCRICAO = 100;
const descricaoObrigatoria = z.string().trim().min(1).max(MAX_DESCRICAO);

/**
 * Descrição obrigatória da movimentação (desde 30/11/2026), sem espaços nas pontas.
 * Devolve null se faltar, vier vazia ou passar do tamanho máximo.
 */
export function lerDescricao(valor: unknown): string | null {
  const resultado = descricaoObrigatoria.safeParse(valor);
  return resultado.success ? resultado.data : null;
}

/** Devolve o valor como número, ou null se não for finito e maior que zero. */
export function lerValorPositivo(valor: unknown): number | null {
  const resultado = valorPositivo.safeParse(valor);
  return resultado.success ? resultado.data : null;
}
