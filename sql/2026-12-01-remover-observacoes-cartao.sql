-- Remove cartoes.observacoes (o campo saiu do formulário de cartão).
-- Rodar no console do Neon DEPOIS do deploy (a versão anterior ainda lê a coluna;
-- apagar antes quebraria o app no ar). Idempotente. DESTRUTIVO: apaga a coluna.
--
-- Conferido em 01/12/2026: nenhum dos 4 cartões tem observação preenchida. A coluna já
-- aceita nulo, então não há parte "antes do deploy". As observações das CONTAS
-- (contas.observacoes) são outra coluna e continuam.
-- Backups antigos com o campo continuam importáveis: o importador só copia as colunas
-- que existem no schema.
ALTER TABLE cartoes DROP COLUMN IF EXISTS observacoes;
