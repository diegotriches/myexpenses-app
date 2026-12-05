"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Loader2 } from "lucide-react";
import { useAjustarEstimativa } from "@/hooks/usePlanejamento";
import { useMoeda } from "@/hooks/useMoeda";
import type { MediaCategoria, Sentido } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Médias por categoria e sentido; as tiradas da estimativa vêm com `fora` */
  medias: MediaCategoria[];
  /** Categorias de despesa com orçamento: seguem pelo orçamento, ligadas ou não */
  comOrcamento: Set<string>;
  mesesConsiderados: number;
}

/** Escolhe quais categorias entram na estimativa pela média (cada interruptor grava na hora) */
export default function EstimativaModal({ aberto, onFechar, medias, comOrcamento, mesesConsiderados }: Props) {
  const ajustar = useAjustarEstimativa();
  const fmt = useMoeda();
  // Linha em gravação, para mostrar o carregando só nela
  const [gravando, setGravando] = useState<string | null>(null);

  const ordenar = (s: Sentido) => medias.filter((m) => m.sentido === s).sort((a, b) => b.media - a.media);
  const grupos: { titulo: string; sentido: Sentido; lista: MediaCategoria[] }[] = [
    { titulo: "Receitas", sentido: "entrada", lista: ordenar("entrada") },
    { titulo: "Gastos", sentido: "saida", lista: ordenar("saida") },
  ];

  async function alternar(m: MediaCategoria, incluir: boolean) {
    const chave = `${m.sentido}|${m.categoria}`;
    setGravando(chave);
    try {
      await ajustar.mutateAsync({ categoria: m.categoria, sentido: m.sentido, incluir });
    } catch {
      // O aviso de erro já aparece pelo hook; o interruptor volta sozinho com os dados
    } finally {
      setGravando(null);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-0 p-0">
        <DialogHeader className="border-b px-4 pt-4 pb-3 dark:border-gray-800">
          <DialogTitle className="text-base">Ajustar estimativa</DialogTitle>
          <DialogDescription className="text-xs">
            Desligue as categorias esporádicas (uma receita eventual, uma compra pontual) para que a média delas não entre nos próximos meses.
            Recorrências, parcelas e itens planejados continuam contando.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto px-4 py-4">
          {medias.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">Ainda não há meses completos para calcular médias.</p>
          ) : (
            grupos.filter((g) => g.lista.length > 0).map((g) => (
              <section key={g.sentido} className="space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{g.titulo}</h3>
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {g.lista.map((m) => {
                    const chave = `${m.sentido}|${m.categoria}`;
                    const porOrcamento = m.sentido === "saida" && comOrcamento.has(m.categoria);
                    const id = `estimativa-${m.sentido}-${m.categoria}`;
                    return (
                      <li key={chave} className="flex items-center justify-between gap-3 py-2">
                        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                          <p className={cn("truncate text-sm", m.fora ? "text-gray-400 line-through dark:text-gray-500" : "text-gray-900 dark:text-white")}>{m.categoria}</p>
                          <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                            {fmt(m.media)} por mês
                            {porOrcamento && " · segue pelo orçamento"}
                          </p>
                        </label>
                        {gravando === chave && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
                        <Switch
                          id={id}
                          checked={!m.fora}
                          disabled={gravando !== null}
                          onCheckedChange={(v) => alternar(m, v)}
                          aria-label={`${m.categoria} na estimativa`}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
          {mesesConsiderados > 0 && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Média de {mesesConsiderados} {mesesConsiderados === 1 ? "mês" : "meses"}, só dos lançamentos sem parcela e sem recorrência.
              Categoria com orçamento usa o orçamento, mesmo desligada aqui.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
