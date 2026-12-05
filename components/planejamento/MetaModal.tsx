"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/ui/input-moeda";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useSalvarMeta } from "@/hooks/usePlanejamento";
import { useContas } from "@/hooks/useContas";
import { useAplicacoes } from "@/hooks/useAplicacoes";
import { useMoeda } from "@/hooks/useMoeda";
import { distribuirValor } from "@/utils/faturaUtils";
import { mesesEntre, type SituacaoMeta } from "@/utils/planejamento";
import { descreverRentabilidade } from "@/utils/tesouroUtils";
import { TIPO_APLICACAO_CURTO, ehTipoAplicacao, nomeCompletoAplicacao } from "@/utils/tipoAplicacao";
import { formatarDataParaExibicao } from "@/utils/dateUtils";
import type { Aplicacao } from "@/services/aplicacaoService";

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** Meta a editar; sem ela, meta nova */
  inicial: SituacaoMeta | null;
  /** Todas as metas: conta ou aplicação de outra meta não pode ser escolhida */
  metas: SituacaoMeta[];
  /** Mês atual, AAAA-MM */
  mesAtual: string;
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Cria ou edita uma meta de economia: valor, prazo e onde o dinheiro fica guardado */
export default function MetaModal({ aberto, onFechar, inicial, metas, mesAtual }: Props) {
  const salvar = useSalvarMeta();
  const fmt = useMoeda();
  const { data: contas = [] } = useContas();
  const { data: aplicacoes = [] } = useAplicacoes();

  const prazoPadrao = proximoAno(mesAtual);
  const [nome, setNome] = useState("");
  const [valor, setValor] = useState("");
  const [prazo, setPrazo] = useState(prazoPadrao);
  const [contaIds, setContaIds] = useState<string[]>([]);
  const [aplicacaoIds, setAplicacaoIds] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  // Reabrir (ou trocar a meta editada) recomeça o formulário, ajustado durante o render
  const chave = `${aberto}|${inicial?.id ?? ""}`;
  const [chaveAnterior, setChaveAnterior] = useState(chave);
  if (chave !== chaveAnterior) {
    setChaveAnterior(chave);
    if (aberto) {
      setNome(inicial?.nome ?? "");
      setValor(inicial ? inicial.valorAlvo.toFixed(2) : "");
      setPrazo(inicial?.prazo ?? prazoPadrao);
      setContaIds(inicial?.contaIds ?? []);
      setAplicacaoIds(inicial?.aplicacaoIds ?? []);
      setErro(null);
    }
  }

  // O que já está em outra meta fica de fora (o mesmo dinheiro contaria duas vezes)
  const deOutra = new Map<string, string>();
  for (const m of metas) {
    if (m.id === inicial?.id) continue;
    for (const id of [...m.contaIds, ...m.aplicacaoIds]) deOutra.set(id, m.nome);
  }
  const opcoesContas = contas.filter((c) => c.ativo || contaIds.includes(c.id));
  const opcoesAplicacoes = aplicacoes.filter((a) => !a.resgatada || aplicacaoIds.includes(a.id));

  // Prévia: guardado hoje nas escolhidas e quanto falta por mês
  const guardado =
    opcoesContas.filter((c) => contaIds.includes(c.id)).reduce((s, c) => s + Number(c.saldoAtual), 0) +
    opcoesAplicacoes.filter((a) => aplicacaoIds.includes(a.id) && !a.resgatada).reduce((s, a) => s + Number(a.valorAtual), 0);
  const alvo = Number(valor) || 0;
  const meses = prazo >= mesAtual ? mesesEntre(mesAtual, prazo) + 1 : 0;
  const falta = Math.max(0, alvo - guardado);
  const aporte = meses > 0 && falta > 0 ? Number(distribuirValor(Math.round(falta * 100), meses)[0]) : 0;

  const [anoPrazo, mesPrazo] = prazo.split("-");
  const anoAtual = Number(mesAtual.slice(0, 4));
  const anos = Array.from({ length: 11 }, (_, i) => String(anoAtual + i));
  if (!anos.includes(anoPrazo)) anos.unshift(anoPrazo);

  const alternar = (lista: string[], id: string, marcar: boolean) => (marcar ? [...lista, id] : lista.filter((x) => x !== id));

  async function enviar() {
    if (!nome.trim()) return setErro("Informe o nome da meta");
    if (!(alvo > 0)) return setErro("Informe um valor maior que zero");
    if (prazo < mesAtual && prazo !== inicial?.prazo) return setErro("O prazo não pode ser um mês que já passou");
    if (contaIds.length + aplicacaoIds.length === 0) return setErro("Escolha ao menos uma conta ou aplicação onde o dinheiro fica guardado");
    try {
      await salvar.mutateAsync({ id: inicial?.id, dados: { nome: nome.trim(), valorAlvo: alvo, prazo, contaIds, aplicacaoIds } });
      onFechar();
    } catch {
      // O aviso de erro já aparece pelo hook; o modal fica aberto para corrigir
    }
  }

  const rotulo = "text-sm font-medium text-gray-700 dark:text-gray-300";
  const renderOpcao = (id: string, titulo: string, valorAtual: number, marcado: boolean, aoMarcar: (v: boolean) => void, detalhe?: string) => {
    const outra = deOutra.get(id);
    return (
      <li key={id}>
        <label className={`flex items-center gap-3 py-2 ${outra ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
          <Checkbox checked={marcado} disabled={!!outra} onCheckedChange={(v) => { aoMarcar(v === true); setErro(null); }} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-gray-900 dark:text-white">{titulo}</span>
            {detalhe && <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{detalhe}</span>}
            {outra && <span className="block text-xs text-gray-500 dark:text-gray-400">Já está na meta “{outra}”</span>}
          </span>
          <span className="text-sm tabular-nums text-gray-600 dark:text-gray-300">{fmt(valorAtual)}</span>
        </label>
      </li>
    );
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v && !salvar.isPending) onFechar(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-0 p-0">
        <DialogHeader className="border-b px-4 pt-4 pb-3 dark:border-gray-800">
          <DialogTitle className="text-base">{inicial ? "Editar meta" : "Nova meta de economia"}</DialogTitle>
          <DialogDescription className="text-xs">
            Quanto guardar e até quando. O progresso é o saldo das contas e aplicações escolhidas.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto px-4 py-4">
          <div className="space-y-1.5">
            <Label htmlFor="meta-nome" className={rotulo}>Nome</Label>
            <Input id="meta-nome" value={nome} maxLength={100} placeholder="Ex.: Reserva de emergência, Viagem" className="h-10"
              onChange={(e) => { setNome(e.target.value); setErro(null); }} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="meta-valor" className={rotulo}>Valor da meta</Label>
              <InputMoeda id="meta-valor" value={valor} onChange={(v) => { setValor(v); setErro(null); }} className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label className={rotulo}>Até</Label>
              <div className="flex gap-2">
                <Select value={mesPrazo} onValueChange={(m) => { setPrazo(`${anoPrazo}-${m}`); setErro(null); }}>
                  <SelectTrigger className="w-full" aria-label="Mês do prazo"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MESES.map((n, i) => <SelectItem key={n} value={String(i + 1).padStart(2, "0")}>{n}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={anoPrazo} onValueChange={(a) => { setPrazo(`${a}-${mesPrazo}`); setErro(null); }}>
                  <SelectTrigger className="w-24 shrink-0" aria-label="Ano do prazo"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {anos.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <p className={rotulo}>Onde o dinheiro fica guardado</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Escolha contas usadas só para guardar (poupança, reserva): elas saem do saldo da projeção. Aplicações já ficam fora dele.
            </p>
            {opcoesContas.length > 0 && (
              <>
                <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Contas</p>
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {opcoesContas.map((c) => renderOpcao(c.id, c.ativo ? c.nome : `${c.nome} (inativa)`, Number(c.saldoAtual), contaIds.includes(c.id),
                    (v) => setContaIds((l) => alternar(l, c.id, v))))}
                </ul>
              </>
            )}
            {opcoesAplicacoes.length > 0 && (
              <>
                <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Aplicações</p>
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {opcoesAplicacoes.map((a) => renderOpcao(a.id, a.resgatada ? `${nomeCompletoAplicacao(a)} (resgatada)` : nomeCompletoAplicacao(a),
                    a.resgatada ? 0 : Number(a.valorAtual), aplicacaoIds.includes(a.id), (v) => setAplicacaoIds((l) => alternar(l, a.id, v)), detalheAplicacao(a)))}
                </ul>
              </>
            )}
          </div>

          {alvo > 0 && contaIds.length + aplicacaoIds.length > 0 && (
            <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300" role="status">
              Guardado hoje: <strong className="tabular-nums">{fmt(guardado)}</strong>.{" "}
              {falta <= 0
                ? "A meta já está atingida."
                : meses > 0
                  ? <>Faltam {fmt(falta)}: guardar <strong className="tabular-nums">{fmt(aporte)}</strong> por mês durante {meses} {meses === 1 ? "mês" : "meses"}.</>
                  : `Faltam ${fmt(falta)}, e o prazo já passou.`}
            </p>
          )}

          {erro && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{erro}</p>}
        </div>

        <div className="flex gap-2 border-t px-4 py-3 dark:border-gray-800">
          <Button type="button" variant="outline" className="h-10 flex-1" onClick={onFechar} disabled={salvar.isPending}>Cancelar</Button>
          <Button type="button" className="h-10 flex-1 bg-blue-700 text-white hover:bg-blue-800" onClick={enviar} disabled={salvar.isPending}>
            {salvar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "CDB · 120% do CDI · vence 10/01/2028": separa aplicações com a mesma descrição */
function detalheAplicacao(a: Aplicacao): string {
  return [
    a.descricao && ehTipoAplicacao(a.tipo) ? TIPO_APLICACAO_CURTO[a.tipo] : null,
    a.descricao ? descreverRentabilidade(a) : null,
    a.dataVencimento ? `vence ${formatarDataParaExibicao(a.dataVencimento)}` : "liquidez diária",
  ].filter(Boolean).join(" · ");
}

/** Prazo sugerido para meta nova: daqui a 12 meses */
function proximoAno(mes: string): string {
  const [a, m] = mes.split("-");
  return `${Number(a) + 1}-${m}`;
}
