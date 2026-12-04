-- Planejamento, etapa 2: orçamento por categoria e preferência do aviso de orçamento.
-- Rodar no console do Neon ANTES do deploy: a página de Planejamento e a verificação de
-- avisos já leem estas colunas. Idempotente. Não altera dados existentes.

-- Teto mensal por categoria de despesa (o mesmo para todos os meses), pelo nome da categoria
CREATE TABLE IF NOT EXISTS orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  categoria text NOT NULL,
  valor numeric(14, 2) NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS orcamentos_user_categoria_uq ON orcamentos (user_id, categoria);

-- Aviso de orçamento (80% e acima de 100%), ligado por padrão
ALTER TABLE preferencias_notificacao ADD COLUMN IF NOT EXISTS orcamento boolean NOT NULL DEFAULT true;
