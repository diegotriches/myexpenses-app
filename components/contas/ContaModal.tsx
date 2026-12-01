"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import BancoPickerModal from "@/components/contas/BancoPickerModal";
import { Conta, CreateContaDTO, UpdateContaDTO } from "@/types/conta";
import { empresaOptions } from "@/utils/cartaoOptions";
import { AlertCircle, Lock, Building2, ChevronRight } from "lucide-react";
import Image from "next/image";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSalvar: (conta: CreateContaDTO | UpdateContaDTO) => void;
  contaInicial?: Conta;
}

const defaultForm: CreateContaDTO = {
  nome: "",
  ativo: true,
  banco: "",
  saldoInicial: 0,
};

type FormErrors = {
  nome?: string;
  saldoInicial?: string;
};

export default function ContaModal({
  open,
  onSalvar,
  onOpenChange,
  contaInicial,
}: Props) {
  const isEdit = Boolean(contaInicial);

  const [form, setForm] = useState<CreateContaDTO>(defaultForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [bancoPickerOpen, setBancoPickerOpen] = useState(false);
  
  // ✅ Input calculadora - armazena os dígitos digitados
  const [digitosValor, setDigitosValor] = useState<string>("");

  // Ajusta o estado durante o render quando as dependências mudam (inclusive na montagem)
  const [depsAnteriores, setDepsAnteriores] = useState<readonly unknown[] | null>(null);
  const depsAtuais: readonly unknown[] = [contaInicial, open, isEdit];
  if (!depsAnteriores || depsAtuais.some((d, i) => !Object.is(d, depsAnteriores[i]))) {
    setDepsAnteriores(depsAtuais);
    if (open) {
      const dadosIniciais = contaInicial ?? defaultForm;
      setForm({
        ...dadosIniciais,
        banco: dadosIniciais.banco || "",
      });
      
      // ✅ Inicializa input calculadora
      if (isEdit) {
        setDigitosValor(""); // Não permite editar saldo
      } else {
        const valorCentavos = Math.round((dadosIniciais.saldoInicial || 0) * 100);
        setDigitosValor(valorCentavos > 0 ? String(valorCentavos) : "");
      }
      
      setErrors({});
    }
  }

  // ✅ Formata valor para exibição (123 → "1,23" | 12345 → "123,45")
  const formatarValorCalculadora = (digitos: string): string => {
    if (!digitos || digitos === "0") return "0,00";
    
    const numero = digitos.padStart(3, "0"); // Garante pelo menos 3 dígitos
    const inteiros = numero.slice(0, -2) || "0";
    const decimais = numero.slice(-2);
    
    // Formata inteiros com separador de milhar
    const inteirosFormatados = parseInt(inteiros).toLocaleString("pt-BR");
    
    return `${inteirosFormatados},${decimais}`;
  };

  // ✅ Handler do input calculadora
  const handleValorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target.value.replace(/\D/g, ""); // Remove não-dígitos
    
    if (input.length <= 15) { // Limita a 999.999.999.999,99
      setDigitosValor(input);
      
      // Converte para número decimal (centavos → reais)
      const valorCentavos = parseInt(input || "0");
      const valorReais = valorCentavos / 100;
      
      handleChange("saldoInicial", valorReais);
      
      // Limpa erro ao digitar
      if (errors.saldoInicial) {
        setErrors((prev) => ({ ...prev, saldoInicial: undefined }));
      }
    }
  };

  const handleChange = <K extends keyof CreateContaDTO>(
    key: K,
    value: CreateContaDTO[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    
    // Limpa erro do campo
    if (errors[key as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const validarFormulario = (): boolean => {
    const novosErros: FormErrors = {};

    if (!form.nome || form.nome.trim() === "") {
      novosErros.nome = "Nome da conta é obrigatório";
    }

    // Valida saldo inicial apenas na criação
    if (!isEdit && (form.saldoInicial === undefined || form.saldoInicial === null)) {
      novosErros.saldoInicial = "Informe o saldo inicial";
    }

    setErrors(novosErros);
    return Object.keys(novosErros).length === 0;
  };

  const handleDialogChange = (open: boolean) => {
    if (!open) {
      setForm(defaultForm);
      setDigitosValor("");
      setErrors({});
    }
    onOpenChange(open);
  };

  const handleCancel = () => {
    setForm(defaultForm);
    setDigitosValor("");
    setErrors({});
    onOpenChange(false);
  };

  const handleSubmit = () => {
    if (!validarFormulario()) {
      return;
    }

    let dadosParaSalvar: CreateContaDTO | UpdateContaDTO;

    if (isEdit) {
      // Edição: NÃO envia saldoInicial
      dadosParaSalvar = {
        nome: form.nome.trim(),
        ativo: form.ativo ?? true,
        banco: form.banco && form.banco.trim() !== "" ? form.banco.trim() : undefined,
      };
    } else {
      // Criação: Envia saldoInicial
      dadosParaSalvar = {
        nome: form.nome.trim(),
        ativo: true, // Sempre ativo na criação
        saldoInicial: Number(form.saldoInicial) || 0,
        banco: form.banco && form.banco.trim() !== "" ? form.banco.trim() : undefined,
      };
    }

    onSalvar(dadosParaSalvar);

    setForm(defaultForm);
    setDigitosValor("");
    setErrors({});
  };

  // Busca dados do banco selecionado
  const bancoSelecionado = empresaOptions.find((b) => b.value === form.banco);

  // Erro corrigido fica com valor undefined (a chave continua): conta só os que têm texto.
  // Contar as chaves deixava "Adicionar" desabilitado depois do primeiro erro.
  const temErros = Object.values(errors).some(Boolean);

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogChange}>
        {/* Do tamanho do conteúdo também no celular: são só três campos */}
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] flex flex-col p-0 gap-0 dark:bg-gray-900 dark:border-gray-800 rounded-lg">
          {/* Header */}
          <DialogHeader className="flex-shrink-0 px-4 pt-4 pb-3 border-b dark:border-gray-800">
            <DialogTitle className="text-base font-semibold text-gray-900 dark:text-white">
              {isEdit ? "Editar Conta" : "Nova Conta"}
            </DialogTitle>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {isEdit ? "Altere as informações da conta" : "Adicione uma nova conta bancária"}
            </p>
          </DialogHeader>

          {/* Form: nome e banco lado a lado a partir de 640 px; saldo na linha de baixo */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-4 content-start">
            {/* Nome da Conta */}
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="nome" className="text-sm font-medium text-gray-900 dark:text-white">
                Nome da Conta
              </Label>
              <Input
                id="nome"
                value={form.nome}
                onChange={(e) => handleChange("nome", e.target.value)}
                placeholder="Ex: Nubank, PicPay, Carteira"
                className={`h-10 ${
                  errors.nome
                    ? "border-red-500 dark:border-red-500"
                    : "dark:bg-gray-800 dark:border-gray-700 dark:text-white"
                }`}
              />
              {errors.nome && (
                <div className="flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
                  <AlertCircle size={12} />
                  <span>{errors.nome}</span>
                </div>
              )}
            </div>

            {/* Banco/Instituição: o logo fica dentro do botão de seleção */}
            <div className="space-y-1.5 min-w-0">
              <Label className="text-sm font-medium text-gray-900 dark:text-white">
                Banco/Instituição
              </Label>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBancoPickerOpen(true)}
                className="w-full h-10 justify-start gap-2 px-2.5 text-left font-normal dark:bg-gray-800 dark:border-gray-700 dark:hover:bg-gray-700"
              >
                <span className="w-6 h-6 rounded-md bg-gray-100 dark:bg-gray-700 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {bancoSelecionado?.imgSrc ? (
                    <Image
                      src={bancoSelecionado.imgSrc}
                      alt=""
                      width={24}
                      height={24}
                      className="object-contain"
                    />
                  ) : (
                    <Building2 size={14} className="text-gray-400 dark:text-gray-500" />
                  )}
                </span>
                <span className={`flex-1 truncate ${bancoSelecionado ? "" : "text-gray-500 dark:text-gray-400"}`}>
                  {bancoSelecionado ? bancoSelecionado.label : "Selecionar banco"}
                </span>
                <ChevronRight className="h-4 w-4 text-gray-400 flex-shrink-0" />
              </Button>
            </div>

            {/* Saldo Inicial: na edição não muda (correções pelo "Ajustar saldo" do card) */}
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="saldo" className="flex items-center gap-1.5 text-sm font-medium text-gray-900 dark:text-white">
                Saldo Inicial
                {isEdit && <Lock className="h-3 w-3 text-gray-400 dark:text-gray-500" />}
              </Label>
              {isEdit ? (
                <p className="text-xs text-gray-500 dark:text-gray-400 leading-snug">
                  Não pode ser alterado. Use &quot;Ajustar saldo&quot; no card da conta.
                </p>
              ) : (
                <>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 text-sm font-medium">
                      R$
                    </span>
                    <Input
                      id="saldo"
                      type="text"
                      inputMode="numeric"
                      value={formatarValorCalculadora(digitosValor)}
                      onChange={handleValorChange}
                      placeholder="0,00"
                      className={`h-10 pl-10 font-medium ${
                        errors.saldoInicial
                          ? "border-red-500 dark:border-red-500"
                          : "dark:bg-gray-800 dark:border-gray-700"
                      } dark:text-white`}
                    />
                  </div>
                  {errors.saldoInicial && (
                    <div className="flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
                      <AlertCircle size={12} />
                      <span>{errors.saldoInicial}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Footer - Botões lado a lado */}
          <div className="flex-shrink-0 flex gap-2 px-4 py-3 border-t dark:border-gray-800 bg-background dark:bg-gray-900">
            <Button
              type="button"
              variant="outline"
              onClick={handleCancel}
              className="flex-1 h-11 sm:h-10 text-sm font-medium touch-manipulation dark:border-gray-700 dark:hover:bg-gray-800"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={temErros}
              className="flex-1 h-11 sm:h-10 text-sm font-semibold touch-manipulation bg-blue-700 text-white hover:bg-blue-900"
            >
              {isEdit ? "Salvar" : "Adicionar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de seleção de banco */}
      <BancoPickerModal
        aberto={bancoPickerOpen}
        onClose={() => setBancoPickerOpen(false)}
        onSelect={(bancoValue) => handleChange("banco", bancoValue)}
        bancoAtual={form.banco}
      />
    </>
  );
}