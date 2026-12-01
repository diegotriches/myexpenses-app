"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Maximize2, Minimize2, RotateCcw, SendHorizontal, Sparkles, Square, AlertCircle, Info } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import TextoMarkdown from "@/components/assistente/TextoMarkdown";
import CartaoProposta from "@/components/assistente/CartaoProposta";
import { useConfigAssistente } from "@/hooks/useAssistente";
import { useConversaAssistente } from "@/hooks/useConversaAssistente";
import { useCriarTransacao } from "@/hooks/useTransacoes";
import { useNovaMovimentacao } from "@/contexts/NovaMovimentacaoContext";
import { textoDoErro } from "@/utils/erro";
import { propostaParaRascunho, propostaParaTransacoes, type PropostaMovimentacao } from "@/utils/propostaMovimentacao";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useHideValues } from "@/contexts/HideValuesContext";
import { INFO_PROVEDORES } from "@/utils/assistenteIa";
import { cn } from "@/lib/utils";

const SUGESTOES = [
  "Quanto gastei este mês?",
  "Quais faturas estão em aberto?",
  "Onde gastei mais no mês passado?",
  "Quanto tenho investido?",
  "Lançar R$ 35 de almoço no PIX",
];

/** Tempo para o painel sair antes de o formulário abrir (a saída do painel dura 250 ms) */
const ESPERA_FORMULARIO_MS = 300;

interface Props {
  aberto: boolean;
  onFechar: () => void;
}

/**
 * Chat com o assistente. No computador, painel à direita (com "Ampliar" para
 * respostas longas); no celular, ocupa a tela inteira. A conversa fica só na
 * tela: fechar e abrir de novo mantém, recarregar a página apaga.
 */
export default function AssistentePainel({ aberto, onFechar }: Props) {
  const { data: config, isLoading } = useConfigAssistente();
  const {
    conversa, situacoes, emAndamento, erro, avisoUso, enviar, parar, limpar, marcarProposta, respondendo,
  } = useConversaAssistente();
  const criarTransacao = useCriarTransacao();
  const { abrirNovaMovimentacao } = useNovaMovimentacao();
  const { hidden } = useHideValues();
  const computador = useMediaQuery("(min-width: 640px)");
  const [texto, setTexto] = useState("");
  const [ampliado, setAmpliado] = useState(false);
  const fim = useRef<HTMLDivElement>(null);

  const configurado = !!config?.configurado;
  const provedor = config?.provedor ? INFO_PROVEDORES[config.provedor] : null;
  const modelo = provedor?.modelos.find((m) => m.id === config?.modelo);

  // Acompanha a conversa: a última mensagem (ou o que está chegando) fica à vista
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end" });
  }, [conversa, emAndamento, erro, avisoUso]);

  // Só o clique em Confirmar grava, pela mesma rota e no mesmo formato do formulário
  async function confirmar(p: PropostaMovimentacao) {
    marcarProposta(p.id, { estado: "salvando" });
    try {
      const itens = propostaParaTransacoes(p);
      await criarTransacao.mutateAsync(itens.length === 1 ? itens[0] : itens);
      marcarProposta(p.id, { estado: "confirmada" });
    } catch (falha) {
      marcarProposta(p.id, { estado: "pendente", erro: textoDoErro(falha) });
    }
  }

  // Fecha o painel e abre o formulário completo com os dados da proposta; enquanto
  // ele está aberto, o cartão mostra "Aberto no formulário"
  function abrirNoFormulario(p: PropostaMovimentacao) {
    marcarProposta(p.id, { estado: "formulario" });
    onFechar();
    // Fechou sem salvar: o cartão volta a ter os botões; salvou: fica como lançado
    setTimeout(() => abrirNovaMovimentacao(propostaParaRascunho(p), (fim) => {
      marcarProposta(p.id, { estado: fim === "salva" ? "confirmada" : "pendente" });
    }), ESPERA_FORMULARIO_MS);
  }

  function renderPropostas(propostas: PropostaMovimentacao[] | undefined, provisoria = false) {
    if (!propostas?.length) return null;
    return (
      <div className="space-y-2">
        {propostas.map((p) => (
          <CartaoProposta
            key={p.id}
            proposta={p}
            situacao={situacoes[p.id] ?? { estado: "pendente" }}
            provisoria={provisoria}
            onConfirmar={() => confirmar(p)}
            onAbrirFormulario={() => abrirNoFormulario(p)}
            onCancelar={() => marcarProposta(p.id, { estado: "cancelada" })}
          />
        ))}
      </div>
    );
  }

  async function mandar(pergunta: string) {
    if (!pergunta.trim() || respondendo || !configurado) return;
    setTexto("");
    const devolvida = await enviar(pergunta);
    if (devolvida) setTexto(devolvida); // deu erro: a pergunta volta para o campo
  }

  return (
    <Sheet open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <SheetContent
        side="right"
        className={cn(
          "w-full gap-0 p-0 h-[100dvh] dark:bg-gray-900 dark:border-gray-800",
          ampliado ? "sm:max-w-3xl" : "sm:max-w-md",
        )}
      >
        {/* Cabeçalho (o X de fechar é do próprio painel, no canto) */}
        <div className="flex items-center gap-2 border-b border-gray-200 py-3 pl-4 pr-12 dark:border-gray-800">
          <div className="rounded-full bg-violet-100 p-1.5 dark:bg-violet-900/40">
            <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-300" />
          </div>
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base">Assistente</SheetTitle>
            <SheetDescription className="truncate text-xs">
              {configurado && provedor ? `${provedor.nome} · ${modelo?.rotulo ?? config?.modelo}` : "Perguntas sobre as suas finanças"}
            </SheetDescription>
          </div>
          {conversa.length > 0 && (
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={limpar} title="Nova conversa" aria-label="Nova conversa">
              <RotateCcw className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="hidden h-8 w-8 sm:inline-flex"
            onClick={() => setAmpliado((v) => !v)}
            title={ampliado ? "Reduzir painel" : "Ampliar painel"}
            aria-label={ampliado ? "Reduzir painel" : "Ampliar painel"}
          >
            {ampliado ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        </div>

        {/* Conversa */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
          {isLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
          ) : !configurado ? (
            <div className="space-y-3 rounded-lg border border-violet-200 bg-violet-50 p-4 dark:border-violet-900 dark:bg-violet-950/30">
              <p className="font-medium text-gray-900 dark:text-white">Configure o assistente para começar</p>
              <p className="text-gray-600 dark:text-gray-400">
                O assistente usa a sua própria chave de um provedor de IA (como o Gemini, do Google). Escolha o provedor e cadastre a chave em Ajustes.
              </p>
              <Button asChild className="bg-blue-700 text-white hover:bg-blue-800" onClick={onFechar}>
                <Link href="/ajustes?tab=assistente">Ir para Ajustes</Link>
              </Button>
            </div>
          ) : conversa.length === 0 && !emAndamento && !erro ? (
            <div className="space-y-4">
              <p className="text-gray-700 dark:text-gray-300">
                Pergunte sobre os seus gastos, faturas, saldos e investimentos, ou peça para lançar uma despesa ou receita. O assistente consulta os seus dados e prepara lançamentos, mas só grava quando você confirma.
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGESTOES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => mandar(s)}
                    className="rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    {s}
                  </button>
                ))}
              </div>
              <p className="flex items-start gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
                <Info className="mt-0.5 h-3 w-3 flex-shrink-0" />
                As perguntas e os dados consultados são enviados a {provedor ? `${provedor.empresa} (${provedor.nome})` : "o provedor escolhido"}, pela sua chave. O assistente pode errar: confira valores importantes nas telas do app.
              </p>
            </div>
          ) : null}

          {conversa.map((m, i) =>
            m.papel === "usuario" ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-blue-700 px-3.5 py-2 text-white">{m.texto}</div>
              </div>
            ) : (
              <div key={i} className="flex flex-col items-start gap-2">
                <div className={cn(
                  "max-w-[92%] min-w-0 rounded-2xl rounded-bl-sm bg-gray-100 px-3.5 py-2 text-gray-800 dark:bg-gray-800 dark:text-gray-200",
                  hidden && "select-none blur-sm",
                )}>
                  <TextoMarkdown texto={m.texto} />
                </div>
                {renderPropostas(m.propostas)}
              </div>
            ),
          )}

          {emAndamento && (
            <div className="flex flex-col items-start gap-2">
              <div className={cn(
                "max-w-[92%] min-w-0 rounded-2xl rounded-bl-sm bg-gray-100 px-3.5 py-2 text-gray-800 dark:bg-gray-800 dark:text-gray-200",
                hidden && emAndamento.texto && "select-none blur-sm",
              )}>
                {emAndamento.texto && <TextoMarkdown texto={emAndamento.texto} />}
                {(emAndamento.consulta || !emAndamento.texto) && (
                  <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    {emAndamento.consulta ? `${emAndamento.consulta}…` : "Pensando…"}
                  </p>
                )}
              </div>
              {renderPropostas(emAndamento.propostas, true)}
            </div>
          )}

          {erro && (
            <p className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300" role="alert">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              {erro}
            </p>
          )}

          {avisoUso && (
            <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              Você já fez {avisoUso} perguntas hoje. Cada pergunta usa a cota ou os créditos da sua chave{provedor ? ` ${provedor.empresa}` : ""}: fique de olho para não atingir o limite nem gerar custo.
            </p>
          )}
          {hidden && conversa.some((m) => m.papel === "assistente") && (
            <p className="text-center text-[11px] text-gray-500 dark:text-gray-400">Valores ocultos: desligue &quot;Ocultar valores&quot; para ler as respostas.</p>
          )}
          <div ref={fim} />
        </div>

        {/* Campo de pergunta: Enter envia, Shift+Enter quebra a linha */}
        <form
          className="flex items-end gap-2 border-t border-gray-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-gray-800"
          onSubmit={(e) => { e.preventDefault(); mandar(texto); }}
        >
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); mandar(texto); }
            }}
            placeholder={configurado ? "Pergunte ou peça um lançamento" : "Configure o assistente em Ajustes"}
            disabled={!configurado}
            autoFocus={computador && configurado}
            rows={1}
            maxLength={4000}
            aria-label="Sua pergunta"
            className="max-h-32 min-h-10 resize-none"
          />
          {respondendo ? (
            <Button type="button" variant="outline" size="icon" className="h-10 w-10 flex-shrink-0" onClick={parar} title="Parar resposta" aria-label="Parar resposta">
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className="h-10 w-10 flex-shrink-0 bg-blue-700 text-white hover:bg-blue-800"
              disabled={!configurado || !texto.trim()}
              title="Enviar"
              aria-label="Enviar pergunta"
            >
              <SendHorizontal className="h-4 w-4" />
            </Button>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
