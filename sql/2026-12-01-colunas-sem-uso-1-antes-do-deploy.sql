-- Remoção de colunas e tabela sem uso (pendências 31 a 35), parte 1 de 2.
-- Rodar no console do Neon ANTES do deploy. Idempotente e sem perda de dados.
--
-- A nova versão do app para de gravar cartoes.limite_disponivel (o limite é sempre
-- calculado em lib/limiteCartao.ts). Como a coluna é NOT NULL e não tem valor padrão,
-- o cadastro de cartão falharia entre o deploy e a parte 2; por isso ela passa a
-- aceitar nulo antes. As demais colunas removidas já aceitam nulo ou têm padrão.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'cartoes' AND column_name = 'limite_disponivel' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE cartoes ALTER COLUMN limite_disponivel DROP NOT NULL;
  END IF;
END $$;
