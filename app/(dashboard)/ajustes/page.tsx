"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import PreferenciasCard from "@/components/ajustes/PreferenciasCard";
import ExportarDadosCard from "@/components/ajustes/ExportarDadosCard";
import ImportarDadosCard from "@/components/ajustes/ImportarDadosCard";
import BackupsCard from "@/components/ajustes/BackupsCard";
import AssistenteConfigCard from "@/components/ajustes/AssistenteConfigCard";
import {
  Settings,
  AlertCircle,
  Download,
  Upload,
  Sliders,
  Database,
  Sparkles,
} from "lucide-react";
import { BsFillGearFill } from "react-icons/bs";
import { PageHeader } from "@/components/common/PageHeader";
import { AbasSecao } from "@/components/common/AbasSecao";

type Aba = "preferencias" | "dados" | "assistente";

// ?tab= aceita também os nomes antigos das abas (links das notificações de backup)
const ABA_DO_PARAMETRO: Record<string, Aba> = {
  preferencias: "preferencias",
  dados: "dados",
  exportar: "dados",
  importar: "dados",
  assistente: "assistente",
};

/**
 * useSearchParams() fica neste componente interno, envolvido por <Suspense>
 * no componente exportado (abaixo); sem isso o build falha ao pré-renderizar /ajustes.
 */
function AjustesContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<Aba>((tabParam && ABA_DO_PARAMETRO[tabParam]) || "preferencias");

  // Atualiza a aba se a página já aberta receber outro ?tab= (ex.: clicar em outra notificação).
  // Ajusta o estado durante o render quando o parâmetro muda (inclusive na montagem)
  const [tabAnterior, setTabAnterior] = useState<string | null>(tabParam);
  if (tabParam !== tabAnterior) {
    setTabAnterior(tabParam);
    const aba = tabParam ? ABA_DO_PARAMETRO[tabParam] : undefined;
    if (aba) setActiveTab(aba);
  }

  return (
    <div className="page-container p-4 md:p-6 space-y-6">
      <PageHeader
        icone={BsFillGearFill}
        titulo="Ajustes"
        descricao="Aparência, notificações, backup, importação de dados e assistente com IA"
      />

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as Aba)} className="space-y-6">
        <AbasSecao
          ariaLabel="Seções dos ajustes"
          abas={[
            { id: "preferencias", rotulo: "Preferências", icone: Sliders },
            { id: "dados", rotulo: "Dados", icone: Database },
            { id: "assistente", rotulo: "Assistente", icone: Sparkles },
          ] as const}
          ativa={activeTab}
          onChange={setActiveTab}
        />

        {/* PREFERÊNCIAS */}
        <TabsContent value="preferencias" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings size={20} className="text-blue-600 dark:text-blue-400" />
                Preferências
              </CardTitle>
              <CardDescription>
                Aparência do aplicativo e avisos automáticos. As mudanças valem na hora.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PreferenciasCard />
            </CardContent>
          </Card>

          <Card className="border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 dark:border-blue-800">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-white">
                    Procurando por outras configurações?
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Suas informações pessoais, foto de perfil e configurações de segurança estão na página{" "}
                    <Link href="/perfil" className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium underline">
                      Meu Perfil
                    </Link>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ASSISTENTE: provedor de IA, modelo e a chave do próprio usuário */}
        <TabsContent value="assistente" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles size={20} className="text-violet-600 dark:text-violet-300" />
                Assistente com IA
              </CardTitle>
              <CardDescription>
                Um chat que responde perguntas sobre os seus gastos, faturas, saldos e investimentos, usando a sua própria chave de um provedor de IA. Ele só consulta: não cadastra nem altera nada.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AssistenteConfigCard />
            </CardContent>
          </Card>
        </TabsContent>

        {/* DADOS: exportar, backups automáticos e importar/restaurar */}
        <TabsContent value="dados" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Download className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <CardTitle>Exportar dados</CardTitle>
              </div>
              <CardDescription>
                Baixe uma cópia completa dos seus dados financeiros
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ExportarDadosCard />
            </CardContent>
          </Card>

          <BackupsCard />

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Upload className="h-5 w-5 text-green-600 dark:text-green-400" />
                <CardTitle>Importar dados</CardTitle>
              </div>
              <CardDescription>
                Restaure seus dados a partir de um arquivo exportado
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ImportarDadosCard />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function AjustesPage() {
  return (
    <Suspense
      fallback={
        <div className="page-container p-4 md:p-6 space-y-6">
          <div className="space-y-2">
            <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-48 animate-pulse" />
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-96 animate-pulse" />
          </div>
        </div>
      }
    >
      <AjustesContent />
    </Suspense>
  );
}
