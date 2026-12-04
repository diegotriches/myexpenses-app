"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowDownCircle, ArrowUpCircle, Loader2 } from "lucide-react";
import { useCategorias } from "@/hooks/useCategorias";
import { useCriarItemPlanejado, useEditarItemPlanejado } from "@/hooks/usePlanejamento";
import { HORIZONTE_MESES, rotuloMes, type ItemPlanejado, type Sentido } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

const SEM_CATEGORIA = "__nenhuma__";

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Meses que podem ser escolhidos (AAAA-MM), o horizonte da projeção */
  meses: string[];
  /** Mês já escolhido ao abrir (ex.: "Planejar neste mês") */
  mesInicial?: string;
  /** Item a editar; sem ele, cria */
  item?: ItemPlanejado | null;
}

interface Formulario {
  tipo: Sentido;
  descricao: string;
  valor: string;
  categoria: string;
  mes: string;
  repetirMeses: number;
}

function formularioInicial(meses: string[], mesInicial?: string, item?: ItemPlanejado | null): Formulario {
  if (item) {
    return {
      tipo: item.tipo,
      descricao: item.descricao,
      valor: item.valor.toFixed(2),
      categoria: item.categoria ?? SEM_CATEGORIA,
      mes: item.mes.slice(0, 7),
      repetirMeses: 1,
    };
  }
  return { tipo: "saida", descricao: "", valor: "", categoria: SEM_CATEGORIA, mes: mesInicial ?? meses[0], repetirMeses: 1 };
}

/**
 * Cria ou edita um item planejado (IPVA, 13º, viagem...). Na criação, "repetir" cria um
 * item por mês, a partir do escolhido; na edição, muda só aquele mês.
 */
export default function ItemPlanejadoModal({ aberto, onFechar, meses, mesInicial, item }: Props) {
  const { data: categorias = [] } = useCategorias();
  const criar = useCriarItemPlanejado();
  const editar = useEditarItemPlanejado();
  const [form, setForm] = useState<Formulario>(() => formularioInicial(meses, mesInicial, item));
  const [erro, setErro] = useState<string | null>(null);

  // Reabrir (ou trocar de item) recomeça o formulário, ajustado durante o render
  const chave = `${aberto}|${item?.id ?? ""}|${mesInicial ?? ""}`;
  const [chaveAnterior, setChaveAnterior] = useState(chave);
  if (chave !== chaveAnterior) {
    setChaveAnterior(chave);
    if (aberto) {
      setForm(formularioInicial(meses, mesInicial, item));
      setErro(null);
    }
  }

  const update = <K extends keyof Formulario>(k: K, v: Formulario[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErro(null);
  };

  const categoriasDoTipo = categorias.filter((c) => c.tipo === form.tipo || c.tipo === "ambos");
  // Item antigo com mês fora do horizonte continua escolhível
  const opcoesMes = meses.includes(form.mes) ? meses : [form.mes, ...meses];
  const salvando = criar.isPending || editar.isPending;

  async function salvar() {
    const descricao = form.descricao.trim();
    const valor = Number(form.valor);
    if (!descricao) return setErro("Informe a descrição");
    if (!Number.isFinite(valor) || valor <= 0) return setErro("Informe um valor maior que zero");
    const dados = {
      descricao,
      tipo: form.tipo,
      valor,
      categoria: form.categoria === SEM_CATEGORIA ? null : form.categoria,
      mes: form.mes,
    };
    try {
      if (item) await editar.mutateAsync({ id: item.id, dados });
      else await criar.mutateAsync({ ...dados, repetirMeses: form.repetirMeses });
      onFechar();
    } catch {
      // O aviso de erro já aparece pelo hook; o modal fica aberto para corrigir
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v && !salvando) onFechar(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-lg gap-0 p-0">
        <DialogHeader className="border-b px-4 pt-4 pb-3 dark:border-gray-800">
          <DialogTitle className="text-base">{item ? "Editar item planejado" : "Novo item planejado"}</DialogTitle>
          <DialogDescription className="text-xs">
            Algo que você já sabe que vai entrar ou sair, como IPVA, 13º ou uma viagem.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-4 py-4">
          {/* Receita ou despesa */}
          <div className="grid grid-cols-2 gap-2">
            {(["entrada", "saida"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => { update("tipo", t); update("categoria", SEM_CATEGORIA); }}
                aria-pressed={form.tipo === t}
                className={cn(
                  "flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors",
                  form.tipo === t
                    ? t === "entrada"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800",
                )}
              >
                {t === "entrada" ? <ArrowUpCircle className="h-4 w-4" /> : <ArrowDownCircle className="h-4 w-4" />}
                {t === "entrada" ? "Receita" : "Despesa"}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plan-descricao" className="text-sm font-medium text-gray-700 dark:text-gray-300">Descrição</Label>
            <Input
              id="plan-descricao"
              value={form.descricao}
              onChange={(e) => update("descricao", e.target.value)}
              placeholder={form.tipo === "entrada" ? "Ex.: 13º salário, bônus" : "Ex.: IPVA, viagem de férias"}
              maxLength={100}
              className="h-10"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plan-valor" className="text-sm font-medium text-gray-700 dark:text-gray-300">Valor</Label>
              <InputMoeda id="plan-valor" value={form.valor} onChange={(v) => update("valor", v)} className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">Mês</Label>
              <Select value={form.mes} onValueChange={(v) => update("mes", v)}>
                <SelectTrigger className="w-full" aria-label="Mês"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {opcoesMes.map((m) => <SelectItem key={m} value={m}>{rotuloMes(m)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className={cn("grid grid-cols-1 gap-4", !item && "sm:grid-cols-2")}>
            <div className="space-y-1.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Categoria <span className="font-normal text-gray-400">(opcional)</span>
              </Label>
              <Select value={form.categoria} onValueChange={(v) => update("categoria", v)}>
                <SelectTrigger className="w-full" aria-label="Categoria"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
                  {categoriasDoTipo.map((c) => <SelectItem key={c.id} value={c.nome}>{c.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {!item && (
              <div className="space-y-1.5">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">Repetir</Label>
                <Select value={String(form.repetirMeses)} onValueChange={(v) => update("repetirMeses", Number(v))}>
                  <SelectTrigger className="w-full" aria-label="Repetir"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Só neste mês</SelectItem>
                    {Array.from({ length: HORIZONTE_MESES - 1 }, (_, i) => i + 2).map((n) => (
                      <SelectItem key={n} value={String(n)}>Por {n} meses</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {form.categoria !== SEM_CATEGORIA && form.tipo === "saida" && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Na mesma categoria, o valor planejado é descontado da estimativa pela média, para não contar duas vezes.
            </p>
          )}

          {erro && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{erro}</p>}
        </div>

        <div className="flex gap-2 border-t px-4 py-3 dark:border-gray-800">
          <Button type="button" variant="outline" className="h-10 flex-1" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" className="h-10 flex-1 bg-blue-700 text-white hover:bg-blue-800" onClick={salvar} disabled={salvando}>
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
            {item ? "Salvar" : "Adicionar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
