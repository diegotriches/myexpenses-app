import { comJson, requisicao } from "@/services/http";
import type { ResultadoPlanejamento, Sentido, SimulacaoCompra } from "@/utils/planejamento";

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
  definirOrcamento(dados: { categoria: string; valor: number }) {
    return requisicao<{ ok: boolean }>("/api/planejamento/orcamentos", comJson("POST", dados), "Erro ao salvar o orçamento");
  },

  removerOrcamento(categoria: string) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/orcamentos/${encodeURIComponent(categoria)}`, { method: "DELETE" }, "Erro ao remover o orçamento");
  },

  /** proximos: também os meses seguintes do mesmo grupo ainda não lançados */
  excluirItem(id: string, proximos: boolean) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}${proximos ? "?proximos=1" : ""}`, { method: "DELETE" }, "Erro ao excluir o item planejado");
  },
};
