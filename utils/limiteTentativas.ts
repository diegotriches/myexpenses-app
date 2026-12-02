// utils/limiteTentativas.ts
//
// Limite de tentativas no login, cadastro e envio de e-mails (02/12/2026). Regra pura:
// dadas as tentativas recentes de uma chave, diz se está bloqueada e por quantos
// minutos. A contagem fica no banco (tabela tentativas_acesso, lib/limiteTentativas.ts),
// porque na Vercel cada pedido pode cair numa instância diferente.

export interface RegraLimite {
  /** Tentativas permitidas dentro da janela */
  maximo: number;
  janelaMin: number;
}

export const REGRAS_LIMITE = {
  /** Senha errada para um e-mail: protege a conta */
  loginEmail: { maximo: 5, janelaMin: 15 },
  /** Senha errada a partir de um IP: contra quem testa vários e-mails */
  loginIp: { maximo: 20, janelaMin: 15 },
  /** Contas criadas a partir de um IP */
  cadastroIp: { maximo: 5, janelaMin: 60 },
  /** E-mails de recuperação ou de verificação pedidos para um endereço */
  envioEmail: { maximo: 3, janelaMin: 60 },
  /** E-mails de recuperação ou de verificação pedidos a partir de um IP */
  envioIp: { maximo: 10, janelaMin: 60 },
} satisfies Record<string, RegraLimite>;

/**
 * Minutos até liberar (0 = liberado). Bloqueia ao atingir o máximo dentro da janela;
 * libera quando tentativas antigas saem da janela e a contagem fica abaixo do máximo.
 */
export function minutosParaLiberar(tentativas: Date[], regra: RegraLimite, agora: Date): number {
  const janelaMs = regra.janelaMin * 60_000;
  const recentes = tentativas
    .map((d) => d.getTime())
    // Sem limite superior: horário um pouco à frente (relógios diferentes) ainda conta
    .filter((t) => t > agora.getTime() - janelaMs)
    .sort((a, b) => a - b);
  if (recentes.length < regra.maximo) return 0;
  // Libera quando sair da janela a tentativa que deixa a contagem igual a maximo - 1
  const liberaEm = recentes[recentes.length - regra.maximo] + janelaMs;
  return Math.max(1, Math.ceil((liberaEm - agora.getTime()) / 60_000));
}

export function mensagemBloqueio(minutos: number): string {
  return `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`;
}

/** Erro do login bloqueado: o NextAuth repassa o texto, e a tela lê os minutos */
export const PREFIXO_LOGIN_BLOQUEADO = "MUITAS_TENTATIVAS:";

export function minutosDoErroLogin(erro: string | null | undefined): number | null {
  if (!erro?.startsWith(PREFIXO_LOGIN_BLOQUEADO)) return null;
  const n = Number(erro.slice(PREFIXO_LOGIN_BLOQUEADO.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}
