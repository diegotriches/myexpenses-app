// Configuração do assistente com IA do usuário: provedor, modelo e chave de API.
// A chave nunca volta para a tela: o GET devolve só o final ("...a1b2").
import { NextResponse } from "next/server";
import { rota } from "@/lib/rota";
import { ErroHttp } from "@/lib/erroHttp";
import { lerConfigPublica, removerConfig, salvarConfig } from "@/lib/assistente/config";
import { ehProvedorIa, INFO_PROVEDORES, modeloValido } from "@/utils/assistenteIa";

export const GET = rota(async (_req, { userId }) => {
  return NextResponse.json(await lerConfigPublica(userId));
}, "Erro ao carregar a configuração do assistente");

export const PUT = rota(async (req, { userId }) => {
  const corpo: Partial<Record<"provedor" | "modelo" | "chave", unknown>> = await req.json();
  if (!ehProvedorIa(corpo.provedor)) throw new ErroHttp("Escolha o provedor");
  if (!INFO_PROVEDORES[corpo.provedor].disponivel) throw new ErroHttp("Este provedor ainda não está disponível");
  if (!modeloValido(corpo.provedor, corpo.modelo)) throw new ErroHttp("Escolha um modelo da lista");

  let chave: string | undefined;
  if (corpo.chave !== undefined && corpo.chave !== null && corpo.chave !== "") {
    if (typeof corpo.chave !== "string") throw new ErroHttp("Chave inválida");
    chave = corpo.chave.trim();
    if (chave.length < 10 || chave.length > 300 || /\s/.test(chave)) throw new ErroHttp("A chave não parece válida: confira se copiou inteira, sem espaços");
  }

  await salvarConfig(userId, { provedor: corpo.provedor, modelo: corpo.modelo, chave });
  return NextResponse.json(await lerConfigPublica(userId));
}, "Erro ao salvar a configuração do assistente");

export const DELETE = rota(async (_req, { userId }) => {
  await removerConfig(userId);
  return NextResponse.json(await lerConfigPublica(userId));
}, "Erro ao remover a configuração do assistente");
