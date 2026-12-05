import { describe, expect, it } from "vitest";
import { formatarMoeda } from "@/utils/formatadores";
import {
  mediaPorCategoria, mesesDoHorizonte, ocorrenciasRecorrencia, parcelasSimuladas, projetarPlanejamento, realizadoPorMes, rotuloMes, situacaoOrcamento, somarMeses, valorOrcamentoNoMes,
  type CartaoPlanejamento, type GastoVariavel, type ItemPlanejado, type MetaEconomia, type RecorrenciaPlanejamento,
} from "@/utils/planejamento";

const HOJE = "2026-12-04";

const rec = (extra: Partial<RecorrenciaPlanejamento>): RecorrenciaPlanejamento => ({
  id: "r1", descricao: "Salário", categoria: "Salário", valor: 5000, tipo: "entrada", formaPagamento: "pix",
  diaDoMes: 5, dataInicio: "2026-01-05", ativa: true, repeticoesTotal: null, repeticoesGeradas: 0,
  ultimaGeracaoMes: null, ultimaGeracaoAno: null, cartaoId: null, ...extra,
});

const credito: CartaoPlanejamento = { id: 7, nome: "Nubank", tipo: "credito", diaFechamento: 5, diaVencimento: 12 };

const vazio = { saldoAtual: 0, faturas: [], cartoes: [credito], recorrencias: [], gastosVariaveis: [], itens: [] };

describe("meses", () => {
  it("horizonte de 12 meses a partir do mês atual, atravessando o ano", () => {
    const m = mesesDoHorizonte(HOJE);
    expect(m).toHaveLength(12);
    expect(m[0]).toBe("2026-12");
    expect(m[11]).toBe("2027-11");
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(rotuloMes("2027-03")).toBe("mar/2027");
  });
});

describe("ocorrenciasRecorrencia", () => {
  it("uma por mês, a partir de hoje, com o dia limitado ao fim do mês", () => {
    expect(ocorrenciasRecorrencia(rec({ diaDoMes: 31 }), "2027-01-15", "2027-04")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("dia de hoje já passado fica para o mês seguinte; mês já gerado também", () => {
    expect(ocorrenciasRecorrencia(rec({ diaDoMes: 2 }), HOJE, "2027-02")).toEqual(["2027-01-02", "2027-02-02"]);
    expect(ocorrenciasRecorrencia(rec({ diaDoMes: 10, ultimaGeracaoMes: 12, ultimaGeracaoAno: 2026 }), HOJE, "2027-01")).toEqual(["2027-01-10"]);
  });

  it("respeita o total de repetições, o início e a recorrência inativa", () => {
    expect(ocorrenciasRecorrencia(rec({ repeticoesTotal: 10, repeticoesGeradas: 8 }), HOJE, "2027-06")).toEqual(["2026-12-05", "2027-01-05"]);
    expect(ocorrenciasRecorrencia(rec({ dataInicio: "2027-03-01" }), HOJE, "2027-04")).toEqual(["2027-03-05", "2027-04-05"]);
    expect(ocorrenciasRecorrencia(rec({ ativa: false }), HOJE, "2027-04")).toEqual([]);
  });
});

describe("mediaPorCategoria", () => {
  const g = (data: string, valor: number, categoria = "Mercado", tipo = "saida"): GastoVariavel => ({ data, valor, categoria, tipo });

  it("média dos meses completos anteriores, só desde o primeiro gasto, com estorno abatendo", () => {
    const { medias, mesesConsiderados } = mediaPorCategoria([
      g("2026-10-10", 300), g("2026-11-03", 500), g("2026-11-20", 100, "Mercado", "estorno"),
      g("2026-12-01", 999), // mês atual: fora da média
    ], HOJE);
    expect(mesesConsiderados).toBe(2); // outubro e novembro
    expect(medias).toEqual([{ categoria: "Mercado", media: 350, sentido: "saida" }]);
  });
});

describe("receitas variáveis", () => {
  it("receita lançada à mão todo mês entra pela média; no mês atual, só o que falta", () => {
    const lancamentos: GastoVariavel[] = [
      { data: "2026-10-05", valor: 4000, categoria: "Salário", tipo: "entrada" },
      { data: "2026-11-05", valor: 5000, categoria: "Salário", tipo: "entrada" },
      { data: "2026-12-01", valor: 1000, categoria: "Salário", tipo: "entrada" },
    ];
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, saldoAtual: 0, gastosVariaveis: lancamentos });
    expect(r.medias).toEqual([{ categoria: "Salário", media: 4500, sentido: "entrada" }]);
    expect(r.meses[0]).toMatchObject({ entradas: 3500, estimativaEntradas: 3500, saidas: 0 });
    expect(r.meses[1]).toMatchObject({ entradas: 4500, saldoFinal: 8000 });
  });

  it("item planejado de receita na mesma categoria desconta a estimativa", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE,
      gastosVariaveis: [{ data: "2026-11-05", valor: 4000, categoria: "Salário", tipo: "entrada" }],
      itens: [{ id: "x", grupoId: null, mes: "2027-01-01", tipo: "entrada", descricao: "13º", valor: 1500, categoria: "Salário", realizado: false }],
    });
    expect(r.meses[1].estimativaEntradas).toBe(2500);
    expect(r.meses[1].entradas).toBe(4000);
  });
});

describe("projetarPlanejamento", () => {
  it("saldo acumula mês a mês com entradas e saídas", () => {
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, saldoAtual: 1000, recorrencias: [rec({}), rec({ id: "r2", descricao: "Aluguel", categoria: "Moradia", valor: 2000, tipo: "saida", diaDoMes: 10 })] });
    expect(r.meses[0]).toMatchObject({ mes: "2026-12", saldoInicial: 1000, entradas: 5000, saidas: 2000, saldoFinal: 4000 });
    expect(r.meses[1]).toMatchObject({ saldoInicial: 4000, saldoFinal: 7000 });
  });

  it("fatura no mês do vencimento; atrasada no mês atual; total zero ou crédito não entra", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE,
      faturas: [
        { cartaoId: 7, nomeCartao: "Nubank", mes: 1, ano: 2027, total: 800, diaVencimento: 12 },
        { cartaoId: 7, nomeCartao: "Nubank", mes: 11, ano: 2026, total: 300, diaVencimento: 12 },
        { cartaoId: 7, nomeCartao: "Nubank", mes: 2, ano: 2027, total: -50, diaVencimento: 12 },
      ],
    });
    expect(r.meses[0].saidas).toBe(300); // novembro atrasada → dezembro
    expect(r.meses[0].linhas[0].detalhe).toContain("atrasada");
    expect(r.meses[1].saidas).toBe(800); // janeiro
    expect(r.meses[2].saidas).toBe(0);
  });

  it("recorrência no crédito entra no mês do vencimento da fatura em que cai", () => {
    // Dia 20 com fechamento no dia 5: cai na fatura do mês seguinte, que vence no dia 12 dela
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, recorrencias: [rec({ id: "s", descricao: "Streaming", valor: 40, tipo: "saida", formaPagamento: "cartao", cartaoId: 7, diaDoMes: 20 })] });
    expect(r.meses[0].saidas).toBe(0);
    expect(r.meses[1].linhas.find((l) => l.descricao === "Streaming")?.detalhe).toContain("Fatura Nubank");
    expect(r.meses[1].saidas).toBe(40);
  });

  it("estimativa: média por mês; no mês atual, só o que falta; planejado na categoria abate", () => {
    const gastos: GastoVariavel[] = [
      { data: "2026-11-10", valor: 600, categoria: "Mercado", tipo: "saida" },
      { data: "2026-12-02", valor: 250, categoria: "Mercado", tipo: "saida" },
    ];
    const itens: ItemPlanejado[] = [
      { id: "i1", grupoId: null, mes: "2027-01-01", tipo: "saida", descricao: "Ceia", valor: 200, categoria: "Mercado", realizado: false },
    ];
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, gastosVariaveis: gastos, itens });
    expect(r.meses[0].estimativa).toBe(350); // 600 − 250 já gastos
    expect(r.meses[1].estimativa).toBe(400); // 600 − 200 planejados
    expect(r.meses[1].saidas).toBe(600); // 400 + 200 do item
    expect(r.meses[2].estimativa).toBe(600);
  });

  it("item lançado aparece mas não soma; de mês passado e não lançado, conta no mês atual", () => {
    const itens: ItemPlanejado[] = [
      { id: "a", grupoId: null, mes: "2026-12-01", tipo: "entrada", descricao: "Bônus", valor: 1000, categoria: null, realizado: true },
      { id: "b", grupoId: null, mes: "2026-10-01", tipo: "saida", descricao: "IPVA", valor: 900, categoria: null, realizado: false },
    ];
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, itens });
    expect(r.meses[0].entradas).toBe(0);
    expect(r.meses[0].saidas).toBe(900);
    expect(r.meses[0].linhas.find((l) => l.descricao === "IPVA")).toMatchObject({ atrasado: true });
    expect(r.meses[0].linhas.find((l) => l.descricao === "Bônus")).toMatchObject({ realizado: true });
  });
});

describe("orçamento por categoria", () => {
  const g = (data: string, valor: number, categoria: string, extra: Partial<GastoVariavel> = {}): GastoVariavel => ({ data, valor, categoria, tipo: "saida", ...extra });

  it("troca a média pelo restante do orçamento, descontando lançado, recorrências e planejado", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE,
      gastosVariaveis: [
        g("2026-11-10", 1000, "Restaurantes"),              // média seria 1000
        g("2026-12-02", 150, "Restaurantes"),               // já gasto no mês atual
        g("2027-01-15", 100, "Restaurantes", { fixo: true }), // parcela futura em janeiro
      ],
      recorrencias: [rec({ id: "clube", descricao: "Clube do vinho", categoria: "Restaurantes", valor: 50, tipo: "saida", diaDoMes: 20 })],
      itens: [{ id: "j", grupoId: null, mes: "2027-02-01", tipo: "saida", descricao: "Jantar", valor: 200, categoria: "Restaurantes", realizado: false }],
      orcamentos: [{ categoria: "Restaurantes", valor: 600 }],
    });
    // dez: 600 − 150 gastos − 50 da recorrência dia 20
    expect(r.meses[0].linhas.find((l) => l.porOrcamento)?.valor).toBe(400);
    // jan: 600 − 100 da parcela − 50 da recorrência
    expect(r.meses[1].linhas.find((l) => l.porOrcamento)?.valor).toBe(450);
    // fev: 600 − 50 − 200 planejados
    expect(r.meses[2].linhas.find((l) => l.porOrcamento)?.valor).toBe(350);
    // a média da categoria não entra mais
    expect(r.meses[3].linhas.filter((l) => l.categoria === "Restaurantes" && l.origem === "estimativa")).toHaveLength(1);
    expect(r.meses[3].linhas.find((l) => l.porOrcamento)?.detalhe).toMatch(/Restante do orçamento de R\$\s600,00/);
  });

  it("acompanhamento do mês atual: gasto (tudo da categoria), previsto e percentual", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE,
      gastosVariaveis: [
        g("2026-12-01", 300, "Mercado"),
        g("2026-12-03", 200, "Mercado", { fixo: true }),     // parcela do mês conta no orçamento
        g("2026-12-03", 50, "Mercado", { tipo: "estorno" }),  // estorno abate
      ],
      itens: [{ id: "c", grupoId: null, mes: "2026-12-01", tipo: "saida", descricao: "Ceia", valor: 100, categoria: "Mercado", realizado: false }],
      orcamentos: [{ categoria: "Mercado", valor: 500 }, { categoria: "Lazer", valor: 0 }],
    });
    expect(r.orcamentos).toEqual([{ categoria: "Mercado", orcamento: 500, padrao: 500, valoresMes: {}, gasto: 450, previsto: 550, percentual: 90 }]);
    expect(situacaoOrcamento(90)).toBe("atencao");
    expect(situacaoOrcamento(79)).toBe("ok");
    expect(situacaoOrcamento(101)).toBe("estourado");
  });

  it("sugestão de orçamento: média de tudo o que se gastou na categoria, com parcelas e recorrências", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE,
      gastosVariaveis: [g("2026-10-10", 300, "Assinaturas", { fixo: true }), g("2026-11-10", 100, "Assinaturas")],
    });
    expect(r.mediasTotais).toEqual([{ categoria: "Assinaturas", media: 200, sentido: "saida" }]);
    expect(r.medias).toEqual([{ categoria: "Assinaturas", media: 50, sentido: "saida" }]); // só a variável
  });
});

describe("simulação de compra", () => {
  it("parcelado no crédito: centavos nas primeiras e cada parcela no vencimento da fatura em que cai", () => {
    // Compra dia 20 com fechamento dia 5: cai na fatura do mês seguinte
    const p = parcelasSimuladas({ descricao: "TV", valor: 100, parcelas: 3, data: "2026-12-20", forma: "credito", cartaoId: 7, categoria: null }, [credito]);
    expect(p.map((x) => x.valor)).toEqual([33.34, 33.33, 33.33]);
    expect(p.map((x) => x.data)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
    expect(p.map((x) => x.mes)).toEqual(["2027-01", "2027-02", "2027-03"]);
  });

  it("na conta, cada parcela no mês da própria data; à vista é uma só", () => {
    expect(parcelasSimuladas({ descricao: "", valor: 500, parcelas: 1, data: "2027-03-10", forma: "conta", cartaoId: null, categoria: null }, [credito]))
      .toEqual([{ parcela: 1, data: "2027-03-10", mes: "2027-03", valor: 500 }]);
  });

  it("entra na projeção por cima de tudo e baixa o saldo dos meses seguintes", () => {
    const base = projetarPlanejamento({ ...vazio, hoje: HOJE, saldoAtual: 1000 });
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE, saldoAtual: 1000,
      simulacao: { descricao: "TV", valor: 300, parcelas: 3, data: "2026-12-20", forma: "credito", cartaoId: 7, categoria: null },
    });
    expect(r.meses[0].saidas).toBe(0);
    expect(r.meses[1].linhas[0]).toMatchObject({ origem: "simulacao", descricao: "TV", detalhe: "parcela 1/3 · fatura Nubank", valor: 100 });
    expect(r.meses[3].saldoFinal).toBe(base.meses[3].saldoFinal - 300);
    expect(r.meses[11].saldoFinal).toBe(700);
  });
});

describe("planejado x realizado", () => {
  const g = (data: string, valor: number, categoria: string, tipo = "saida", fixo = false): GastoVariavel => ({ data, valor, categoria, tipo, fixo });

  it("meses completos do mais recente ao mais antigo, com entradas, gastos e orçado x gasto", () => {
    const h = realizadoPorMes(
      [
        g("2026-11-05", 5000, "Salário", "entrada"),
        g("2026-11-10", 400, "Mercado"),
        g("2026-11-12", 300, "Mercado", "saida", true), // parcela conta
        g("2026-11-20", 50, "Mercado", "estorno"),       // estorno abate
        g("2026-11-25", 100, "Lazer"),
        g("2026-12-02", 999, "Mercado"),                 // mês atual: fora
      ],
      [{ categoria: "Mercado", valor: 500 }, { categoria: "Viagem", valor: 1000 }],
      [{ id: "i", grupoId: null, mes: "2026-11-01", tipo: "saida", descricao: "IPVA", valor: 900, categoria: null, realizado: true }],
      HOJE, 3,
    );
    expect(h.map((m) => m.mes)).toEqual(["2026-11", "2026-10", "2026-09"]);
    expect(h[0]).toMatchObject({ entradas: 5000, saidas: 750, resultado: 4250 });
    expect(h[0].categorias).toEqual([
      { categoria: "Mercado", orcamento: 500, gasto: 650, percentual: 130 },
      { categoria: "Viagem", orcamento: 1000, gasto: 0, percentual: 0 },
    ]);
    expect(h[0].itens.map((i) => i.descricao)).toEqual(["IPVA"]);
    expect(h[1]).toMatchObject({ entradas: 0, saidas: 0, itens: [] });
  });

  it("vem no resultado da projeção", () => {
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, gastosVariaveis: [g("2026-11-10", 200, "Lazer")] });
    expect(r.historico).toHaveLength(6);
    expect(r.historico[0]).toMatchObject({ mes: "2026-11", saidas: 200 });
  });
});

describe("categorias fora da estimativa", () => {
  const g = (data: string, valor: number, categoria: string, tipo = "saida"): GastoVariavel => ({ data, valor, categoria, tipo });
  const lancamentos = [
    g("2026-11-05", 4000, "Salário", "entrada"),
    g("2026-11-10", 2600, "Investimentos", "entrada"),
    g("2026-11-12", 1200, "Utensílios"),
    g("2026-11-15", 600, "Mercado"),
  ];

  it("categoria fora sai da estimativa, mas a média continua listada e marcada", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE, gastosVariaveis: lancamentos,
      foraDaEstimativa: [{ categoria: "Investimentos", sentido: "entrada" }, { categoria: "Utensílios", sentido: "saida" }],
    });
    expect(r.meses[1]).toMatchObject({ estimativaEntradas: 4000, estimativa: 600 });
    expect(r.medias.find((m) => m.categoria === "Investimentos")).toMatchObject({ media: 2600, fora: true });
    expect(r.medias.find((m) => m.categoria === "Salário")?.fora).toBeUndefined();
  });

  it("o sentido conta: tirar a despesa não tira a receita de mesmo nome", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE, gastosVariaveis: lancamentos,
      foraDaEstimativa: [{ categoria: "Investimentos", sentido: "saida" }],
    });
    expect(r.meses[1].estimativaEntradas).toBe(6600);
  });

  it("categoria com orçamento segue pelo orçamento, mesmo marcada fora", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE, gastosVariaveis: lancamentos,
      orcamentos: [{ categoria: "Utensílios", valor: 300 }],
      foraDaEstimativa: [{ categoria: "Utensílios", sentido: "saida" }],
    });
    expect(r.meses[1].linhas.find((l) => l.categoria === "Utensílios")).toMatchObject({ porOrcamento: true, valor: 300 });
  });
});

describe("metas de economia", () => {
  const meta = (extra: Partial<MetaEconomia>): MetaEconomia => ({
    id: "m1", nome: "Viagem", valorAlvo: 6000, prazo: "2027-05",
    guardadoEmContas: 0, guardadoFora: 0, contaIds: [], aplicacaoIds: [], ...extra,
  });

  it("divide o que falta pelos meses até o prazo, mês atual incluído, e tira as contas da meta do saldo", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE, saldoAtual: 10000,
      metas: [meta({ guardadoEmContas: 1000, guardadoFora: 2000 })],
    });
    expect(r.saldoAtual).toBe(9000);
    expect(r.reservadoMetas).toBe(1000);
    // falta 3000 em 6 meses (dez/2026 a mai/2027)
    expect(r.metas[0]).toMatchObject({ guardado: 3000, falta: 3000, mesesRestantes: 6, aporteMensal: 500, percentual: 50, status: "no_caminho", mesNegativo: null });
    expect(r.meses[0].linhas.find((l) => l.origem === "meta")).toMatchObject({ valor: 500, sentido: "saida", detalhe: "1/6" });
    expect(r.meses[5].saidas).toBe(500);
    expect(r.meses[6].saidas).toBe(0);
    expect(r.meses[5].saldoFinal).toBe(6000);
  });

  it("divisão não exata: os centavos que sobram vão nos primeiros meses", () => {
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, saldoAtual: 5000, metas: [meta({ valorAlvo: 1000, prazo: "2027-02" })] });
    const valores = r.meses.slice(0, 3).map((m) => m.saidas);
    expect(valores).toEqual([333.34, 333.33, 333.33]);
    expect(r.metas[0].aporteMensal).toBe(333.34);
  });

  it("apertado quando o saldo disponível fica negativo até o prazo", () => {
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, saldoAtual: 1200, metas: [meta({})] });
    expect(r.metas[0]).toMatchObject({ status: "apertado", mesNegativo: "2027-01" });
  });

  it("atingida não reserva nada; prazo passado fica vencida", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE, saldoAtual: 100,
      metas: [meta({ id: "a", guardadoFora: 7000 }), meta({ id: "b", nome: "Carro", prazo: "2026-10", guardadoFora: 500 })],
    });
    expect(r.meses.every((m) => m.saidas === 0)).toBe(true);
    expect(r.metas.find((m) => m.id === "a")).toMatchObject({ status: "atingida", aporteMensal: 0, percentual: 100 });
    expect(r.metas.find((m) => m.id === "b")).toMatchObject({ status: "vencida", mesesRestantes: 0, falta: 5500 });
  });

  it("prazo além do horizonte: só os meses do horizonte entram na projeção", () => {
    const r = projetarPlanejamento({ ...vazio, hoje: HOJE, saldoAtual: 50000, metas: [meta({ valorAlvo: 24000, prazo: "2028-11" })] });
    expect(r.metas[0]).toMatchObject({ mesesRestantes: 24, aporteMensal: 1000 });
    expect(r.meses.reduce((s, m) => s + m.saidas, 0)).toBe(12000);
  });
});

describe("orçamento com valor por mês", () => {
  const presentes = { categoria: "Presentes", valor: 150, valoresMes: { "2026-12": 800, "2027-01": 300, "2026-10": 500 } };

  it("valorOrcamentoNoMes: o do mês, se houver; senão o base", () => {
    expect(valorOrcamentoNoMes(presentes, "2026-12")).toBe(800);
    expect(valorOrcamentoNoMes(presentes, "2027-02")).toBe(150);
    expect(valorOrcamentoNoMes({ categoria: "X", valor: 100 }, "2026-12")).toBe(100);
  });

  it("projeção e acompanhamento usam o valor do mês", () => {
    const r = projetarPlanejamento({
      ...vazio, hoje: HOJE,
      gastosVariaveis: [{ data: "2026-12-02", valor: 100, categoria: "Presentes", tipo: "saida" }],
      orcamentos: [presentes],
    });
    const linha = (i: number) => r.meses[i].linhas.find((l) => l.categoria === "Presentes");
    expect(linha(0)).toMatchObject({ valor: 700, detalhe: `Restante do orçamento de ${formatarMoeda(800)} (valor deste mês)` });
    expect(linha(1)?.valor).toBe(300);
    expect(linha(2)).toMatchObject({ valor: 150, detalhe: `Restante do orçamento de ${formatarMoeda(150)}` });
    expect(r.orcamentos[0]).toMatchObject({ orcamento: 800, padrao: 150, gasto: 100, percentual: 13 });
  });

  it("realizado dos meses passados usa o valor daquele mês", () => {
    const h = realizadoPorMes([{ data: "2026-10-05", valor: 250, categoria: "Presentes", tipo: "saida" }], [presentes], [], HOJE, 3);
    expect(h.find((m) => m.mes === "2026-10")?.categorias[0]).toMatchObject({ orcamento: 500, percentual: 50 });
    expect(h.find((m) => m.mes === "2026-11")?.categorias[0]).toMatchObject({ orcamento: 150 });
  });
});
