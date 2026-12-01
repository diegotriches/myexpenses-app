-- Remoção de colunas e tabela sem uso (pendências 31 a 35), parte 2 de 2.
-- Rodar no console do Neon DEPOIS do deploy (a versão anterior ainda lê estas colunas;
-- apagar antes quebraria o app no ar). Idempotente. DESTRUTIVO: apaga as colunas e a tabela.
--
-- Conferido em 01/12/2026: nenhuma tem dado em uso.
--   transacoes.transferencia_id: 0 de 1436 preenchidas (transferências têm tabela própria)
--   sessions: vazia (o login usa sessão JWT, no cookie)
--   cartoes.limite_disponivel: gravada, mas nunca lida (o limite é calculado)
--   preferences.tema/idioma/moeda/formato_data/inicio_semana/notificacoes: só valores padrão
--   preferencias_notificacao.transacoes_altas/limite_minimo_conta: avisos nunca implementados
-- Backups antigos que trazem essas colunas continuam podendo ser importados: o importador
-- só copia as colunas que existem no schema.
ALTER TABLE transacoes DROP COLUMN IF EXISTS transferencia_id;

DROP TABLE IF EXISTS sessions;

ALTER TABLE cartoes DROP COLUMN IF EXISTS limite_disponivel;

ALTER TABLE preferences
  DROP COLUMN IF EXISTS tema,
  DROP COLUMN IF EXISTS idioma,
  DROP COLUMN IF EXISTS moeda,
  DROP COLUMN IF EXISTS formato_data,
  DROP COLUMN IF EXISTS inicio_semana,
  DROP COLUMN IF EXISTS notificacoes;

ALTER TABLE preferencias_notificacao
  DROP COLUMN IF EXISTS transacoes_altas,
  DROP COLUMN IF EXISTS limite_minimo_conta;
