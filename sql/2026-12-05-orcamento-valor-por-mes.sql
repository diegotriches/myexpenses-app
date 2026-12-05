-- Planejamento: orçamento com outro valor em meses específicos (ex.: Presentes maior em
-- dezembro). Rodar no console do Neon ANTES do deploy: o código já lê e grava a coluna.
-- Idempotente. Os orçamentos existentes ficam sem exceções ({}), com o mesmo valor todo mês.
ALTER TABLE orcamentos ADD COLUMN IF NOT EXISTS valores_mes jsonb NOT NULL DEFAULT '{}'::jsonb;
