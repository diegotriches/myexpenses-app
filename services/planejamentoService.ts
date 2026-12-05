import { comJson, requisicao } from "@/services/http";
import type { ResultadoPlanejamento, Sentido, SimulacaoCompra } from "@/utils/planejamento";

/** Meta de economia: prazo em AAAA-MM; contas e aplicações onde o dinheiro fica guardado */
export interface DadosMeta {
  nome: string;
  valorAlvo: number;
  prazo: string;
  contaIds: string[];
  aplicacaoIds: string[];
}

export interface DadosItemPlanejado {
  descricao: string;
  tipo: Sentido;
  valor: number;
  categoria: string | null;
  mes: string; // AAAA-MM
}

export const planejamentoService = {
  obter() {
    return requisicao<ResultadoPlanejamento>("/api/planejamento", undefined, "Erro ao carregar o planejamento");
  },

  criarItem(dados: DadosItemPlanejado & { repetirMeses: number }) {
    return requisicao<{ criados: number }>("/api/planejamento/itens", comJson("POST", dados), "Erro ao salvar o item planejado");
  },

  /** Projeção com uma compra simulada (nada é gravado) */
  simular(simulacao: SimulacaoCompra) {
    return requisicao<ResultadoPlanejamento>("/api/planejamento/simular", comJson("POST", simulacao), "Erro ao simular a compra");
  },

  /** Salva parcelas (ex.: de uma simulação) como itens planejados, num grupo só */
  criarItensEmLote(dados: { descricao: string; tipo: Sentido; categoria: string | null; parcelas: { mes: string; valor: number }[] }) {
    return requisicao<{ criados: number }>("/api/planejamento/itens", comJson("POST", dados), "Erro ao salvar no planejamento");
  },

  editarItem(id: string, dados: DadosItemPlanejado) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}`, comJson("PUT", dados), "Erro ao atualizar o item planejado");
  },

  marcarRealizado(id: string, realizado: boolean) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}`, comJson("PATCH", { realizado }), "Erro ao atualizar o item planejado");
  },

  /** Liga ou desliga a categoria na estimativa pela média */
  ajustarEstimativa(dados: { categoria: string; sentido: Sentido; incluir: boolean }) {
    return requisicao<{ ok: boolean }>("/api/planejamento/estimativa", comJson("POST", dados), "Erro ao ajustar a estimativa");
  },

  /** Cria ou troca o orçamento (teto mensal) da categoria */
  definirOrcamento(dados: { categoria: string; valor: number; valoresMes?: Record<string, number> }) {
    return requisicao<{ ok: boolean }>("/api/planejamento/orcamentos", comJson("POST", dados), "Erro ao salvar o orçamento");
  },

  removerOrcamento(categoria: string) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/orcamentos/${encodeURIComponent(categoria)}`, { method: "DELETE" }, "Erro ao remover o orçamento");
  },

  criarMeta(dados: DadosMeta) {
    return requisicao<{ id: string }>("/api/planejamento/metas", comJson("POST", dados), "Erro ao criar a meta");
  },

  editarMeta(id: string, dados: DadosMeta) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/metas/${id}`, comJson("PUT", dados), "Erro ao salvar a meta");
  },

  excluirMeta(id: string) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/metas/${id}`, { method: "DELETE" }, "Erro ao excluir a meta");
  },

  /** proximos: também os meses seguintes do mesmo grupo ainda não lançados */
  excluirItem(id: string, proximos: boolean) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}${proximos ? "?proximos=1" : ""}`, { method: "DELETE" }, "Erro ao excluir o item planejado");
  },
};
