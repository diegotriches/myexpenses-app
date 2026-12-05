import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testes das rotas de dinheiro (npm run test:rotas): chamam as rotas de verdade contra um
// banco de teste (DATABASE_URL_TESTE), nunca o de produção. Ficam fora do `npm test`.
// Um arquivo por vez: cada um cria o próprio usuário e apaga tudo dele no fim.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["testes/rotas/**/*.test.ts"],
    environment: "node",
    env: { TZ: "UTC" },
    setupFiles: ["testes/rotas/preparar.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
