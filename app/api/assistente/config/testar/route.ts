// Confere a chave e o modelo guardados com um pedido mínimo ao provedor.
import { NextResponse } from "next/server";
import { rota } from "@/lib/rota";
import { ErroHttp } from "@/lib/erroHttp";
import { lerConfigComChave } from "@/lib/assistente/config";
import { testarChave } from "@/lib/assistente/responder";

export const maxDuration = 60;

export const POST = rota(async (_req, { userId }) => {
  const config = await lerConfigComChave(userId);
  if (!config) throw new ErroHttp("Cadastre uma chave antes de testar", 409);
  await testarChave(config.provedor, config.chave, config.modelo);
  return NextResponse.json({ ok: true });
}, "Erro ao testar a chave");
