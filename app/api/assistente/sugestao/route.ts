// Sugestão de categoria e estabelecimento para o formulário de movimentação:
// primeiro pelo histórico do usuário, depois (se ele configurou o assistente) pela IA.
import { NextResponse } from "next/server";
import { z } from "zod";
import { rota } from "@/lib/rota";
import { garantirDono } from "@/lib/garantirDono";
import { ErroHttp } from "@/lib/erroHttp";
import { obterSugestao } from "@/lib/assistente/sugestao";
import { MIN_CARACTERES_SUGESTAO } from "@/utils/sugestaoCategoria";

export const maxDuration = 30;

const Corpo = z.object({
  descricao: z.string().trim().min(MIN_CARACTERES_SUGESTAO).max(100),
  tipo: z.enum(["entrada", "saida"]),
  estabelecimentoId: z.string().uuid().nullish(),
});

export const POST = rota(async (req, { userId }) => {
  const entrada = Corpo.parse(await req.json());
  if (entrada.estabelecimentoId) {
    const erro = await garantirDono(userId, { estabelecimentoId: entrada.estabelecimentoId });
    if (erro) throw new ErroHttp(erro, 404);
  }
  return NextResponse.json({ sugestao: await obterSugestao(userId, entrada) });
}, "Erro ao sugerir a categoria");
