// utils/sugestaoCategoria.ts
//
// Sugestão de categoria (e estabelecimento) no formulário de movimentação.
// Primeiro o histórico do próprio usuário, que é grátis e instantâneo; a IA só
// entra quando o histórico não resolve. A sugestão nunca preenche sozinha (o
// usuário clica em "Usar") e só vale com categoria e estabelecimento que já
// existem no cadastro dele.

export interface MovimentacaoHistorico {
  descricao: string | null;
  categoria: string | null;
  estabelecimentoId: string | null;
  tipo: string; // "entrada" | "saida" | "estorno"
  data: number; // ms, para escolher a mais recente
}

export interface SugestaoCategoria {
  categoria: string;
  estabelecimentoId: string | null;
  origem: "historico" | "ia";
}

/** Minúsculas, sem acento e com espaços simples, para comparar descrições */
export function normalizarTexto(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const primeiraPalavra = (t: string) => t.split(" ")[0] ?? "";

/** Tamanho mínimo da descrição para buscar sugestão */
export const MIN_CARACTERES_SUGESTAO = 3;

/**
 * Sugestão pelo histórico, em ordem de confiança: (1) mesma descrição; (2) mesmo
 * estabelecimento; (3) mesma primeira palavra (com 4 letras ou mais, ex.: "ifood
 * jantar" acha "ifood almoço"). Em cada regra vale a movimentação mais recente.
 * Só movimentações do mesmo tipo (despesa com despesa, receita com receita) e com
 * categoria que ainda existe.
 */
export function sugerirPeloHistorico(
  entrada: { descricao: string; tipo: "entrada" | "saida"; estabelecimentoId?: string | null },
  historico: MovimentacaoHistorico[],
  categoriasValidas: string[],
): SugestaoCategoria | null {
  const validas = new Set(categoriasValidas);
  const candidatas = historico
    .filter((m) => m.tipo === entrada.tipo && m.categoria && validas.has(m.categoria))
    .sort((a, b) => b.data - a.data);

  const desc = normalizarTexto(entrada.descricao);
  const usar = (m: MovimentacaoHistorico | undefined): SugestaoCategoria | null =>
    m && m.categoria ? { categoria: m.categoria, estabelecimentoId: m.estabelecimentoId, origem: "historico" } : null;

  if (desc.length >= MIN_CARACTERES_SUGESTAO) {
    const exata = candidatas.find((m) => m.descricao && normalizarTexto(m.descricao) === desc);
    if (exata) return usar(exata);
  }
  if (entrada.estabelecimentoId) {
    const doEstabelecimento = candidatas.find((m) => m.estabelecimentoId === entrada.estabelecimentoId);
    if (doEstabelecimento) return usar(doEstabelecimento);
  }
  const palavra = primeiraPalavra(desc);
  if (palavra.length >= 4) {
    const parecida = candidatas.find((m) => m.descricao && primeiraPalavra(normalizarTexto(m.descricao)) === palavra);
    if (parecida) return usar(parecida);
  }
  return null;
}

/**
 * Confere a resposta da IA: só aceita categoria e estabelecimento que existem no
 * cadastro (comparando sem acento e sem diferenciar maiúsculas). Categoria fora da
 * lista invalida a sugestão; estabelecimento fora da lista só é ignorado.
 */
export function validarSugestaoIa(
  resposta: unknown,
  categorias: string[],
  estabelecimentos: { id: string; nome: string }[],
): SugestaoCategoria | null {
  if (typeof resposta !== "object" || resposta === null) return null;
  const { categoria, estabelecimento } = resposta as { categoria?: unknown; estabelecimento?: unknown };
  if (typeof categoria !== "string" || !categoria.trim()) return null;

  const cat = categorias.find((c) => normalizarTexto(c) === normalizarTexto(categoria));
  if (!cat) return null;
  const est = typeof estabelecimento === "string" && estabelecimento.trim()
    ? estabelecimentos.find((e) => normalizarTexto(e.nome) === normalizarTexto(estabelecimento))
    : undefined;
  return { categoria: cat, estabelecimentoId: est?.id ?? null, origem: "ia" };
}
