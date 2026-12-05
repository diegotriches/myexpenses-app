"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CreditCard, FlaskConical, Landmark, Loader2 } from "lucide-react";
import { useCartoes } from "@/hooks/useCartoes";
import { useCategorias } from "@/hooks/useCategorias";
import { hojeBrt } from "@/utils/aplicacaoSimulacao";
import { formatarMoeda } from "@/utils/formatadores";
import type { SimulacaoCompra } from "@/utils/planejamento";
import { cn } from "@/lib/utils";

const SEM_CATEGORIA = "__nenhuma__";
const OPCOES_PARCELAS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 24];

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Simulação em andamento, para ajustar */
  inicial?: SimulacaoCompra | null;
  onSimular: (sim: SimulacaoCompra) => void;
  carregando?: boolean;
}

interface Formulario {
  descricao: string;
  valor: string;
  parcelas: number;
  data: string;
  forma: "credito" | "conta";
  cartaoId: string;
  categoria: string;
}

function formularioInicial(inicial?: SimulacaoCompra | null): Formulario {
  return {
    descricao: inicial?.descricao ?? "",
    valor: inicial ? inicial.valor.toFixed(2) : "",
    parcelas: inicial?.parcelas ?? 1,
    data: inicial?.data ?? hojeBrt(),
    forma: inicial?.forma ?? "credito",
    cartaoId: inicial?.cartaoId ? String(inicial.cartaoId) : "",
    categoria: inicial?.categoria ?? SEM_CATEGORIA,
  };
}

/** "E se eu comprar...?": monta a compra simulada; a projeção mostra o efeito sem gravar nada */
export default function SimulacaoModal({ aberto, onFechar, inicial, onSimular, carregando }: Props) {
  const { data: cartoes = [] } = useCartoes();
  const { data: categorias = [] } = useCategorias();
  const [form, setForm] = useState<Formulario>(() => formularioInicial(inicial));
  const [erro, setErro] = useState<string | null>(null);

  const chave = `${aberto}`;
  const [chaveAnterior, setChaveAnterior] = useState(chave);
  if (chave !== chaveAnterior) {
    setChaveAnterior(chave);
    if (aberto) {
      setForm(formularioInicial(inicial));
      setErro(null);
    }
  }

  const credito = cartoes.filter((c) => c.tipo === "credito" && c.ativo);
  // Com um só cartão de crédito, ele já vem escolhido
  const cartaoId = form.cartaoId || (credito.length === 1 ? String(credito[0].id) : "");
  const categoriasDespesa = categorias.filter((c) => c.tipo === "saida" || c.tipo === "ambos");
  const update = <K extends keyof Formulario>(k: K, v: Formulario[K]) => { setForm((f) => ({ ...f, [k]: v })); setErro(null); };
  const valor = Number(form.valor);

  function simular() {
    if (!Number.isFinite(valor) || valor <= 0) return setErro("Informe o valor da compra");
    if (form.forma === "credito" && !cartaoId) return setErro("Escolha o cartão");
    if (!form.data || form.data.slice(0, 7) < hojeBrt().slice(0, 7)) return setErro("A data não pode ser de um mês que já passou");
    onSimular({
      descricao: form.descricao.trim(),
      valor,
      parcelas: form.parcelas,
      data: form.data,
      forma: form.forma,
      cartaoId: form.forma === "credito" ? Number(cartaoId) : null,
      categoria: form.categoria === SEM_CATEGORIA ? null : form.categoria,
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v && !carregando) onFechar(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-lg gap-0 p-0">
        <DialogHeader className="border-b px-4 pt-4 pb-3 dark:border-gray-800">
          <DialogTitle className="flex items-center gap-2 text-base"><FlaskConical className="h-4 w-4 text-violet-600 dark:text-violet-400" />Simular compra</DialogTitle>
          <DialogDescription className="text-xs">Veja o efeito nos próximos meses antes de comprar. Nada é gravado.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-4 py-4">
          <div className="grid grid-cols-2 gap-2">
            {([["credito", "Cartão de crédito", CreditCard], ["conta", "Conta (à vista ou débito)", Landmark]] as const).map(([f, rotulo, Icone]) => (
              <button
                key={f}
                type="button"
                onClick={() => update("forma", f)}
                aria-pressed={form.forma === f}
                className={cn(
                  "flex min-h-10 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-medium transition-colors",
                  form.forma === f
                    ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                    : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800",
                )}
              >
                <Icone className="h-4 w-4 shrink-0" />{rotulo}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sim-descricao" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              O que é <span className="font-normal text-gray-400">(opcional)</span>
            </Label>
            <Input id="sim-descricao" value={form.descricao} onChange={(e) => update("descricao", e.target.value)} placeholder="Ex.: TV nova, viagem" maxLength={100} className="h-10" />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sim-valor" className="text-sm font-medium text-gray-700 dark:text-gray-300">Valor total</Label>
              <InputMoeda id="sim-valor" value={form.valor} onChange={(v) => update("valor", v)} className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">Parcelas</Label>
              <Select value={String(form.parcelas)} onValueChange={(v) => update("parcelas", Number(v))}>
                <SelectTrigger className="w-full" aria-label="Parcelas"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OPCOES_PARCELAS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n === 1 ? "À vista" : `${n}x${valor > 0 ? ` de ~${formatarMoeda(valor / n)}` : ""}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {form.forma === "credito" ? (
              <div className="space-y-1.5">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">Cartão</Label>
                <Select value={cartaoId} onValueChange={(v) => update("cartaoId", v)}>
                  <SelectTrigger className="w-full" aria-label="Cartão"><SelectValue placeholder="Escolha o cartão" /></SelectTrigger>
                  <SelectContent>
                    {credito.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.nome}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Categoria <span className="font-normal text-gray-400">(opcional)</span>
                </Label>
                <Select value={form.categoria} onValueChange={(v) => update("categoria", v)}>
                  <SelectTrigger className="w-full" aria-label="Categoria"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
                    {categoriasDespesa.map((c) => <SelectItem key={c.id} value={c.nome}>{c.nome}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="sim-data" className="text-sm font-medium text-gray-700 dark:text-gray-300">Data da compra</Label>
              <Input id="sim-data" type="date" value={form.data} min={`${hojeBrt().slice(0, 7)}-01`} onChange={(e) => update("data", e.target.value)} className="h-10" />
            </div>
          </div>

          {form.forma === "credito" && (
            <p className="text-xs text-gray-500 dark:text-gray-400">No cartão, cada parcela entra no mês em que a fatura vence.</p>
          )}
          {erro && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{erro}</p>}
        </div>

        <div className="flex gap-2 border-t px-4 py-3 dark:border-gray-800">
          <Button type="button" variant="outline" className="h-10 flex-1" onClick={onFechar} disabled={carregando}>Cancelar</Button>
          <Button type="button" className="h-10 flex-1 bg-blue-700 text-white hover:bg-blue-800" onClick={simular} disabled={carregando}>
            {carregando && <Loader2 className="h-4 w-4 animate-spin" />}
            Simular
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
