-- Planejamento: metas de economia. Rodar no console do Neon ANTES do deploy: a página de
-- Planejamento já lê estas tabelas. Idempotente. Não altera dados existentes.
CREATE TABLE IF NOT EXISTS metas_economia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nome varchar(100) NOT NULL,
  valor_alvo numeric(14, 2) NOT NULL,
  prazo date NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS metas_economia_user_id_idx ON metas_economia (user_id);

-- Uma conta OU uma aplicação por linha; cada uma em no máximo uma meta do usuário
CREATE TABLE IF NOT EXISTS metas_economia_vinculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  meta_id uuid NOT NULL REFERENCES metas_economia(id) ON DELETE CASCADE,
  conta_id uuid REFERENCES contas(id) ON DELETE CASCADE,
  aplicacao_id uuid REFERENCES aplicacoes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS metas_economia_vinculos_meta_idx ON metas_economia_vinculos (meta_id);
CREATE UNIQUE INDEX IF NOT EXISTS metas_economia_vinculos_user_conta_uq ON metas_economia_vinculos (user_id, conta_id);
CREATE UNIQUE INDEX IF NOT EXISTS metas_economia_vinculos_user_aplicacao_uq ON metas_economia_vinculos (user_id, aplicacao_id);
