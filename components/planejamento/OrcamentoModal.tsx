"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Sparkles } from "lucide-react";
import { useDefinirOrcamento } from "@/hooks/usePlanejamento";
import { formatarMoeda } from "@/utils/formatadores";
import type { MediaCategoria } from "@/utils/planejamento";

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Categorias de despesa que podem receber orçamento */
  categorias: string[];
  /** Média de tudo o que se gastou por categoria: sugestão de valor */
  sugestoes: MediaCategoria[];
  /** Orçamento a editar (a categoria fica travada) */
  inicial?: { categoria: string; valor: number } | null;
  /** Sugestão clicada: orçamento novo já com a categoria (e o valor) escolhidos */
  categoriaSugerida?: { categoria: string; valor?: number };
}

/** Define ou troca o teto mensal de uma categoria de despesa */
export default function OrcamentoModal({ aberto, onFechar, categorias, sugestoes, inicial, categoriaSugerida }: Props) {
  const definir = useDefinirOrcamento();
  const [categoria, setCategoria] = useState(inicial?.categoria ?? "");
  const [valor, setValor] = useState(inicial ? inicial.valor.toFixed(2) : "");
  const [erro, setErro] = useState<string | null>(null);

  // Reabrir (ou trocar o orçamento editado) recomeça o formulário, ajustado durante o render
  const chave = `${aberto}|${inicial?.categoria ?? ""}|${categoriaSugerida?.categoria ?? ""}`;
  const [chaveAnterior, setChaveAnterior] = useState(chave);
  if (chave !== chaveAnterior) {
    setChaveAnterior(chave);
    if (aberto) {
      setCategoria(inicial?.categoria ?? categoriaSugerida?.categoria ?? "");
      setValor(inicial ? inicial.valor.toFixed(2) : categoriaSugerida?.valor ? categoriaSugerida.valor.toFixed(2) : "");
      setErro(null);
    }
  }

  const sugestao = sugestoes.find((s) => s.categoria === categoria)?.media ?? null;
  const opcoes = inicial && !categorias.includes(inicial.categoria) ? [inicial.categoria, ...categorias] : categorias;

  async function salvar() {
    const numero = Number(valor);
    if (!categoria) return setErro("Escolha a categoria");
    if (!Number.isFinite(numero) || numero <= 0) return setErro("Informe um valor maior que zero");
    try {
      await definir.mutateAsync({ categoria, valor: numero });
      onFechar();
    } catch {
      // O aviso de erro já aparece pelo hook; o modal fica aberto para corrigir
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v && !definir.isPending) onFechar(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-0 p-0">
        <DialogHeader className="border-b px-4 pt-4 pb-3 dark:border-gray-800">
          <DialogTitle className="text-base">{inicial ? "Editar orçamento" : "Novo orçamento"}</DialogTitle>
          <DialogDescription className="text-xs">
            Teto mensal da categoria, o mesmo para todos os meses. Conta tudo o que for gasto nela.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-4 py-4">
          <div className="space-y-1.5">
            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">Categoria</Label>
            <Select value={categoria} onValueChange={(v) => { setCategoria(v); setErro(null); }} disabled={!!inicial}>
              <SelectTrigger className="w-full" aria-label="Categoria"><SelectValue placeholder="Escolha uma categoria de despesa" /></SelectTrigger>
              <SelectContent>
                {opcoes.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            {!inicial && opcoes.length === 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400">Todas as categorias de despesa já têm orçamento.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="orc-valor" className="text-sm font-medium text-gray-700 dark:text-gray-300">Valor por mês</Label>
            <InputMoeda id="orc-valor" value={valor} onChange={(v) => { setValor(v); setErro(null); }} className="h-10" />
            {sugestao !== null && (
              <button
                type="button"
                onClick={() => setValor(sugestao.toFixed(2))}
                className="flex items-center gap-1.5 text-xs text-blue-700 hover:underline dark:text-blue-400"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Usar a média dos últimos meses: {formatarMoeda(sugestao)}
              </button>
            )}
          </div>

          {erro && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{erro}</p>}
        </div>

        <div className="flex gap-2 border-t px-4 py-3 dark:border-gray-800">
          <Button type="button" variant="outline" className="h-10 flex-1" onClick={onFechar} disabled={definir.isPending}>Cancelar</Button>
          <Button type="button" className="h-10 flex-1 bg-blue-700 text-white hover:bg-blue-800" onClick={salvar} disabled={definir.isPending}>
            {definir.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
