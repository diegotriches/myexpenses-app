-- Índices na tabela transacoes, que até aqui só tinha a chave primária e o índice do
-- estorno (transacoes_estorno_de_id_idx, de 2026-11-10).
-- Rodar no console do Neon ANTES do deploy (pode rodar a qualquer momento: só acelera
-- consultas, não muda dados nem o comportamento do app). Idempotente.
--
-- Escolhidos pelas consultas do código (02/12/2026): user_id aparece em 56 filtros,
-- data em 25, parcelamento e cartão em 6 cada.

-- Lista do mês, dashboard, resumo anual e ferramentas do assistente (usuário + período);
-- também atende às consultas que filtram só por usuário
CREATE INDEX IF NOT EXISTS transacoes_user_data_idx ON transacoes (user_id, data);

-- Parcelas de uma compra: edição, exclusão, antecipação e total do parcelamento
CREATE INDEX IF NOT EXISTS transacoes_parcelamento_idx ON transacoes ("parcelamentoId");

-- Fatura do cartão: compras de um cartão num período
CREATE INDEX IF NOT EXISTS transacoes_cartao_data_idx ON transacoes ("cartaoId", data);
