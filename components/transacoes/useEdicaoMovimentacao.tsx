"use client";

// Formulário de movimentação com as travas de edição, compartilhado por Movimentações e
// pela fatura do cartão: antecipação pendente bloqueia; parcelada em fatura paga abre o
// aviso de fatura fechada; recorrência no modelo antigo pergunta o alcance da edição.
import { useMemo, useState } from "react";
import FormMovimentacaoModal from "@/components/transacoes/FormMovimentacaoModal";
import ConfirmarEdicaoModal from "@/components/transacoes/ConfirmarEdicaoModal";
import FaturaFechadaModal from "@/components/transacoes/FaturaFechadaModal";
import { useAtualizarTransacao, useCriarTransacao } from "@/hooks/useTransacoes";
import { useCriarRecorrencia } from "@/hooks/useRecorrencias";
import { useTodasAntecipacoes } from "@/hooks/useParcelamentos";
import { useCartoes } from "@/hooks/useCartoes";
import { useFaturas } from "@/hooks/useFaturas";
import { useToast } from "@/hooks/use-toast";
import { calcularFaturaDaTransacao } from "@/utils/faturaUtils";
import {
  ehAtualizacaoTransacao,
  type DadosSalvarTransacao,
  type ModoEdicao,
  type Transacao,
  type UpdateTransacaoDTO,
} from "@/types/transacao";
import type { CreateRecorrenciaDTO } from "@/types/recorrencia";

interface Opcoes {
  /** Chamado depois de salvar uma edição, com a transação como era e o que foi enviado */
  aoSalvarEdicao?: (original: Transacao, dados: UpdateTransacaoDTO) => void;
}

const MSG_ANTECIPACAO = "Esta transação faz parte de uma antecipação pendente. Desfaça a antecipação na aba Parcelas de Movimentações primeiro.";

export function useEdicaoMovimentacao({ aoSalvarEdicao }: Opcoes = {}) {
  const { toast } = useToast();
  const { data: cartoes = [] } = useCartoes();
  const { buscarFatura } = useFaturas();
  const { data: todasAntecipacoes = [] } = useTodasAntecipacoes();

  const criarTransacao     = useCriarTransacao();
  const atualizarTransacao = useAtualizarTransacao();
  const criarRecorrencia   = useCriarRecorrencia();

  const [openModal,          setOpenModal]          = useState(false);
  const [editando,           setEditando]           = useState<Transacao | null>(null);
  const [modalEdicao,        setModalEdicao]        = useState(false);
  const [tipoEdicao,         setTipoEdicao]         = useState<ModoEdicao>("unica");
  const [modalFaturaFechada, setModalFaturaFechada] = useState(false);
  // O formulário busca todas as transações ao montar: só entra na tela na primeira abertura
  const [formMontado,        setFormMontado]        = useState(false);
  if (openModal && !formMontado) setFormMontado(true);

  // Antecipação pendente (fatura ainda não paga) trava as parcelas e a linha que ela criou
  const parcelamentosBloqueados = useMemo(
    () => new Set(todasAntecipacoes.filter((a) => a.podeDesfazer).map((a) => a.parcelamentoId)),
    [todasAntecipacoes]
  );
  const transacoesSinteticasBloqueadas = useMemo(
    () => new Set(todasAntecipacoes.filter((a) => a.podeDesfazer).map((a) => a.transacaoSinteticaId)),
    [todasAntecipacoes]
  );

  function isBloqueada(mov: Transacao): boolean {
    if (mov.parcelamentoId && parcelamentosBloqueados.has(mov.parcelamentoId)) return true;
    return transacoesSinteticasBloqueadas.has(mov.id);
  }

  async function faturaParcelaEstaBloqueada(mov: Transacao): Promise<boolean> {
    if (!mov.parcelamentoId || !mov.cartaoId || mov.formaPagamento !== "cartao") return false;
    const cartao = cartoes.find((c) => c.id === mov.cartaoId);
    if (!cartao || cartao.tipo !== "credito") return false;
    const { mes, ano } = calcularFaturaDaTransacao(new Date(mov.data), cartao.diaFechamento || 1);
    // Só fatura PAGA bloqueia; fechada e não paga pode ser ajustada
    try {
      const faturaData = await buscarFatura(mov.cartaoId, ano, mes);
      return faturaData?.fatura?.paga === true;
    } catch { return false; }
  }

  function abrirNovo() {
    setEditando(null);
    setTipoEdicao("unica");
    setOpenModal(true);
  }

  async function editar(mov: Transacao) {
    // Trava extra além do botão desabilitado: se o clique chegar aqui, explica o motivo
    if (isBloqueada(mov)) {
      toast({ title: "Não é possível editar", description: MSG_ANTECIPACAO, variant: "destructive" });
      return;
    }
    if (await faturaParcelaEstaBloqueada(mov)) { setModalFaturaFechada(true); return; }
    setEditando(mov);
    if (mov.parcelamentoId) { setTipoEdicao("todas_parcelas"); setOpenModal(true); }
    else if (mov.recorrenciaId) { setModalEdicao(true); }
    else { setTipoEdicao("unica"); setOpenModal(true); }
  }

  function fechar() {
    setOpenModal(false);
    setEditando(null);
    setTipoEdicao("unica");
  }

  async function salvar(dados: DadosSalvarTransacao) {
    if (editando) {
      if (!ehAtualizacaoTransacao(dados)) throw new Error("Dados de edição inválidos");
      const enviados = { ...dados, modoEdicao: tipoEdicao };
      await atualizarTransacao.mutateAsync({ id: editando.id, dados: enviados });
      aoSalvarEdicao?.(editando, enviados);
    } else {
      if (ehAtualizacaoTransacao(dados)) throw new Error("Dados de criação inválidos");
      await criarTransacao.mutateAsync(dados);
    }
    fechar();
  }

  async function salvarRecorrencia(dados: CreateRecorrenciaDTO) {
    await criarRecorrencia.mutateAsync(dados);
    fechar();
  }

  const modais = (
    <>
      {formMontado && <FormMovimentacaoModal
        open={openModal}
        onOpenChange={(open: boolean) => { if (open) setOpenModal(true); else fechar(); }}
        transacaoEdicao={editando}
        modoEdicao={tipoEdicao}
        salvar={salvar}
        salvarRecorrencia={salvarRecorrencia}
        loading={criarTransacao.isPending || atualizarTransacao.isPending || criarRecorrencia.isPending}
      />}
      <ConfirmarEdicaoModal
        open={modalEdicao}
        onClose={() => setModalEdicao(false)}
        transacao={editando}
        onConfirmar={(tipo: ModoEdicao) => {
          setTipoEdicao(tipo);
          setModalEdicao(false);
          setOpenModal(true);
        }}
      />
      <FaturaFechadaModal open={modalFaturaFechada} onClose={() => setModalFaturaFechada(false)} />
    </>
  );

  return { editar, abrirNovo, isBloqueada, criando: criarTransacao.isPending, modais };
}
