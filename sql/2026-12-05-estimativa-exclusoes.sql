-- Planejamento: categorias que o usuário tira da estimativa pela média (receitas
-- esporádicas, compras pontuais). Rodar no console do Neon ANTES do deploy: a página de
-- Planejamento já lê esta tabela. Idempotente. Não altera dados existentes.
CREATE TABLE IF NOT EXISTS estimativa_exclusoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  categoria text NOT NULL,
  sentido text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS estimativa_exclusoes_user_categoria_sentido_uq
  ON estimativa_exclusoes (user_id, categoria, sentido);
