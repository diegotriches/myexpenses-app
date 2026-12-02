-- Limite de tentativas no login, cadastro e envio de e-mails (recuperação de senha e
-- reenvio de verificação). Regras em utils/limiteTentativas.ts.
-- Rodar no console do Neon ANTES do deploy: o login novo já lê esta tabela e, sem ela,
-- ninguém consegue entrar com senha. Idempotente.
--
-- Global, sem user_id: a chave é o tipo + hash SHA-256 do e-mail ou do IP (não guarda
-- esses dados em texto). Linhas com mais de 1 dia são apagadas pelo próprio app.
-- Fica fora do backup (dado de sistema).
CREATE TABLE IF NOT EXISTS tentativas_acesso (
  id serial PRIMARY KEY,
  chave text NOT NULL,
  criado_em timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tentativas_acesso_chave_data_idx ON tentativas_acesso (chave, criado_em);
