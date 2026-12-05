import { defineConfig } from "drizzle-kit";
import { loadEnvConfig } from "@next/env";

// Carrega as variáveis do .env.local, como o Next (o dotenv saiu das dependências)
loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "./db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
  verbose: true,
  strict: true,
});