-- Remove contas.observacoes (o campo saiu do formulário de conta; decisão do Diego em
-- 01/12/2026: pouca utilidade, descontinuado).
-- Rodar no console do Neon DEPOIS do deploy (a versão anterior ainda lê a coluna;
-- apagar antes quebraria o app no ar). Idempotente. DESTRUTIVO: apaga a coluna.
--
-- Em 01/12/2026, 3 de 11 contas tinham texto, que se perde (aceito pelo Diego). A coluna
-- já aceita nulo, então não há parte "antes do deploy".
-- Backups antigos com o campo continuam importáveis: o importador só copia as colunas
-- que existem no schema.
ALTER TABLE contas DROP COLUMN IF EXISTS observacoes;
