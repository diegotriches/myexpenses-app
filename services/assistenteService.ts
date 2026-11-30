import { comJson, ErroApi, requisicao } from "@/services/http";
import {
  lerEvento, separarLinhas,
  type ConfigAssistentePublica, type EventoAssistente, type MensagemConversa, type ProvedorIa,
} from "@/utils/assistenteIa";
import type { SugestaoCategoria } from "@/utils/sugestaoCategoria";

export const assistenteService = {
  obterConfig() {
    return requisicao<ConfigAssistentePublica>("/api/assistente/config", undefined, "Erro ao carregar a configuração do assistente");
  },

  /** Sem `chave`, mantém a guardada (só troca o modelo) */
  salvarConfig(dados: { provedor: ProvedorIa; modelo: string; chave?: string }) {
    return requisicao<ConfigAssistentePublica>("/api/assistente/config", comJson("PUT", dados), "Erro ao salvar a configuração do assistente");
  },

  removerConfig() {
    return requisicao<ConfigAssistentePublica>("/api/assistente/config", { method: "DELETE" }, "Erro ao remover a configuração do assistente");
  },

  /** Sugestão de categoria e estabelecimento para a descrição digitada (histórico, depois IA) */
  sugerirCategoria(dados: { descricao: string; tipo: "entrada" | "saida"; estabelecimentoId?: string | null }) {
    return requisicao<{ sugestao: SugestaoCategoria | null }>("/api/assistente/sugestao", comJson("POST", dados), "Erro ao sugerir a categoria");
  },

  testarChave() {
    return requisicao<{ ok: boolean }>("/api/assistente/config/testar", { method: "POST" }, "Erro ao testar a chave");
  },

  /**
   * Manda a conversa e entrega cada evento da resposta assim que chega (a rota
   * responde aos poucos, uma linha JSON por evento). Por ser streaming, não passa
   * por `requisicao()`, mas recusa da API vira `ErroApi` do mesmo jeito.
   */
  async perguntar(conversa: MensagemConversa[], aoReceber: (e: EventoAssistente) => void, sinal?: AbortSignal): Promise<void> {
    const res = await fetch("/api/assistente", { ...comJson("POST", { conversa }), signal: sinal });
    if (!res.ok || !res.body) {
      const corpo: unknown = await res.json().catch(() => null);
      const { error } = (corpo ?? {}) as { error?: unknown };
      throw new ErroApi(typeof error === "string" ? error : "Não foi possível falar com o assistente", res.status);
    }

    const leitor = res.body.getReader();
    const decodificador = new TextDecoder();
    let acumulado = "";
    while (true) {
      const { done, value } = await leitor.read();
      acumulado += decodificador.decode(value, { stream: !done });
      const { linhas, resto } = separarLinhas(done ? acumulado + "\n" : acumulado);
      acumulado = resto;
      for (const linha of linhas) {
        const evento = lerEvento(linha);
        if (evento) aoReceber(evento);
      }
      if (done) break;
    }
  },
};
