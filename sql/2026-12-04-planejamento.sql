-- Planejamento dos próximos meses: itens planejados à mão (IPVA, 13º, viagem...).
-- Rodar no console do Neon ANTES do deploy: a página de Planejamento já lê esta tabela.
-- Idempotente. A projeção em si (faturas, recorrências, médias) não tem tabela: é calculada.
CREATE TABLE IF NOT EXISTS planejamento_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grupo_id uuid,
  mes date NOT NULL,
  tipo text NOT NULL,
  descricao varchar(100) NOT NULL,
  valor numeric(14, 2) NOT NULL,
  categoria text,
  realizado boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS planejamento_itens_user_mes_idx ON planejamento_itens (user_id, mes);
