-- Assistente com IA: configuração por usuário (provedor, modelo e chave de API criptografada).
-- Rodar no console do Neon ANTES do deploy. Idempotente.
-- A chave é cifrada no servidor com CHAVE_CRIPTOGRAFIA_IA (variável de ambiente); a tabela
-- fica fora do backup de propósito.
CREATE TABLE IF NOT EXISTS config_assistente (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provedor text NOT NULL,
  modelo text NOT NULL,
  chave_cifrada text NOT NULL,
  chave_final varchar(8) NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
