// Preparação dos testes de rota: escolhe o banco de teste e simula a sessão.
//
// O banco vem de DATABASE_URL_TESTE: no CI, a branch do Neon criada para a execução; no
// computador, a branch fixa "testes", em .env.test.local. Se ela apontar para o mesmo host
// do DATABASE_URL de .env.local (produção), os testes param antes de conectar.
import fs from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { vi } from "vitest";
import { sessao } from "./sessao";

// Em teste o @next/env lê .env.test.local, .env.test e .env (nunca .env.local)
loadEnvConfig(process.cwd());

const urlTeste = process.env.DATABASE_URL_TESTE;
if (!urlTeste) {
  throw new Error(
    "Defina DATABASE_URL_TESTE (em .env.test.local) com a URL da branch de testes do Neon. " +
      "Os testes de rota nunca usam o DATABASE_URL de produção.",
  );
}

const host = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

function hostDeProducao(): string | null {
  const arquivo = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(arquivo)) return null;
  const linha = fs.readFileSync(arquivo, "utf8").split(/\r?\n/).find((l) => l.startsWith("DATABASE_URL="));
  return linha ? host(linha.slice("DATABASE_URL=".length).replace(/^['"]|['"]$/g, "")) : null;
}

const producao = hostDeProducao();
if (!host(urlTeste)) throw new Error("DATABASE_URL_TESTE inválida");
if (producao && host(urlTeste) === producao) {
  throw new Error("DATABASE_URL_TESTE aponta para o mesmo banco de .env.local (produção). Use a branch de testes.");
}

// db/index.ts lê DATABASE_URL ao ser importado, depois deste arquivo
process.env.DATABASE_URL = urlTeste;

// A sessão do NextAuth vira o usuário criado pelo teste
vi.mock("@/lib/auth", () => ({
  getUserId: async () => sessao.userId,
}));
