"use client";

import { useState } from "react";
import { ExternalLink, Info, KeyRound, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import {
  useConfigAssistente, useRemoverConfigAssistente, useSalvarConfigAssistente, useTestarChaveAssistente,
} from "@/hooks/useAssistente";
import { INFO_PROVEDORES, PROVEDORES_IA, type ProvedorIa } from "@/utils/assistenteIa";

/**
 * Configuração do assistente com IA: provedor, modelo e a chave de API do próprio
 * usuário. A chave guardada nunca volta para a tela (só o final); para trocar,
 * cola-se uma nova. Sem chave nova, salvar só troca o modelo.
 */
export default function AssistenteConfigCard() {
  const { data: config, isLoading } = useConfigAssistente();
  const salvar = useSalvarConfigAssistente();
  const testar = useTestarChaveAssistente();
  const remover = useRemoverConfigAssistente();

  // Escolhas da tela; enquanto o usuário não mexe, valem as guardadas
  const [provedorEscolhido, setProvedorEscolhido] = useState<ProvedorIa | null>(null);
  const [modeloEscolhido, setModeloEscolhido] = useState<string | null>(null);
  const [chave, setChave] = useState("");
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  const provedor: ProvedorIa = provedorEscolhido ?? config?.provedor ?? "gemini";
  const info = INFO_PROVEDORES[provedor];
  const modeloGuardado = config?.provedor === provedor ? config.modelo : null;
  const modelo = modeloEscolhido ?? modeloGuardado ?? info.modelos[0]?.id ?? "";
  const mesmoProvedor = config?.configurado && config.provedor === provedor;
  const precisaChave = !mesmoProvedor && !chave.trim();
  const mudou = !!chave.trim() || modelo !== config?.modelo || provedor !== config?.provedor;

  function aoSalvar() {
    salvar.mutate(
      { provedor, modelo, chave: chave.trim() || undefined },
      { onSuccess: () => { setChave(""); setProvedorEscolhido(null); setModeloEscolhido(null); } },
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="assistente-provedor" className="text-sm font-medium text-gray-700 dark:text-gray-300">Provedor</Label>
          <Select value={provedor} onValueChange={(v: ProvedorIa) => { setProvedorEscolhido(v); setModeloEscolhido(null); }}>
            <SelectTrigger id="assistente-provedor" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PROVEDORES_IA.map((p) => (
                <SelectItem key={p} value={p} disabled={!INFO_PROVEDORES[p].disponivel}>
                  {INFO_PROVEDORES[p].nome} ({INFO_PROVEDORES[p].empresa}){!INFO_PROVEDORES[p].disponivel && " · em breve"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="assistente-modelo" className="text-sm font-medium text-gray-700 dark:text-gray-300">Modelo</Label>
          <Select value={modelo} onValueChange={setModeloEscolhido} disabled={info.modelos.length === 0}>
            <SelectTrigger id="assistente-modelo" className="w-full"><SelectValue placeholder="Escolha o modelo" /></SelectTrigger>
            <SelectContent>
              {info.modelos.map((m) => (
                <SelectItem key={m.id} value={m.id}>{m.rotulo} · {m.descricao}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="assistente-chave" className="text-sm font-medium text-gray-700 dark:text-gray-300">Chave de API</Label>
        <Input
          id="assistente-chave"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={chave}
          onChange={(e) => setChave(e.target.value)}
          placeholder={mesmoProvedor ? `Guardada, termina em …${config?.chaveFinal}. Para trocar, cole uma nova.` : "Cole aqui a sua chave"}
        />
        <a
          href={info.linkChave}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
        >
          Criar uma chave ({info.linkChave.replace("https://", "")}) <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <p className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-600 dark:bg-gray-800/50 dark:text-gray-400">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
        <span>
          {info.observacao} A chave é guardada criptografada e só é usada pelo servidor para as suas perguntas; ela não entra no backup.
        </span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={aoSalvar}
          disabled={salvar.isPending || precisaChave || !mudou || !modelo || !info.disponivel}
          className="bg-blue-700 text-white hover:bg-blue-800"
        >
          {salvar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
          Salvar
        </Button>
        {config?.configurado && (
          <>
            <Button variant="outline" onClick={() => testar.mutate()} disabled={testar.isPending}>
              {testar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Testar chave
            </Button>
            <Button
              variant="ghost"
              className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/30"
              onClick={() => setConfirmarRemocao(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Remover chave
            </Button>
          </>
        )}
      </div>
      {config?.configurado && config.provedor && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Em uso: {INFO_PROVEDORES[config.provedor].nome} · {INFO_PROVEDORES[config.provedor].modelos.find((m) => m.id === config.modelo)?.rotulo ?? config.modelo} · chave terminando em …{config.chaveFinal}
        </p>
      )}

      <ConfirmDialog
        aberto={confirmarRemocao}
        onFechar={() => setConfirmarRemocao(false)}
        titulo="Remover chave"
        descricao="A chave guardada é apagada e o assistente fica desligado até você cadastrar uma de novo."
        textoConfirmar="Remover"
        textoCarregando="Removendo..."
        carregando={remover.isPending}
        onConfirmar={() => remover.mutate(undefined, { onSuccess: () => setConfirmarRemocao(false) })}
      />
    </div>
  );
}
