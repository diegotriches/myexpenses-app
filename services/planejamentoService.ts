import { comJson, requisicao } from "@/services/http";
import type { ResultadoPlanejamento, Sentido } from "@/utils/planejamento";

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

  editarItem(id: string, dados: DadosItemPlanejado) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}`, comJson("PUT", dados), "Erro ao atualizar o item planejado");
  },

  marcarRealizado(id: string, realizado: boolean) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}`, comJson("PATCH", { realizado }), "Erro ao atualizar o item planejado");
  },

  /** proximos: também os meses seguintes do mesmo grupo ainda não lançados */
  /** Cria ou troca o orçamento (teto mensal) da categoria */
  definirOrcamento(dados: { categoria: string; valor: number }) {
    return requisicao<{ ok: boolean }>("/api/planejamento/orcamentos", comJson("POST", dados), "Erro ao salvar o orçamento");
  },

  removerOrcamento(categoria: string) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/orcamentos/${encodeURIComponent(categoria)}`, { method: "DELETE" }, "Erro ao remover o orçamento");
  },

  excluirItem(id: string, proximos: boolean) {
    return requisicao<{ ok: boolean }>(`/api/planejamento/itens/${id}${proximos ? "?proximos=1" : ""}`, { method: "DELETE" }, "Erro ao excluir o item planejado");
  },
};
