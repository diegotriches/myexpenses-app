import { describe, expect, it } from "vitest";
import { adicionarMeses, dataUtc, diasAteData, intervaloMesUtc, isoDoDia } from "@/utils/dateUtils";
import { calcularIntervaloAno } from "@/utils/periodoAno";
import { ehDiaUtilB3, ehDiaUtilBancario } from "@/utils/calendarioB3";
import { diasEntre, somarDias } from "@/utils/aplicacaoSimulacao";

const mais = (data: string, meses: number) =>
  adicionarMeses(new Date(`${data}T00:00:00Z`), meses).toISOString().slice(0, 10);

describe("adicionarMeses", () => {
  it("não transborda o dia em meses curtos", () => {
    expect(mais("2026-01-31", 1)).toBe("2026-02-28");
    expect(mais("2028-01-31", 1)).toBe("2028-02-29");
    expect(mais("2026-03-31", 1)).toBe("2026-04-30");
  });

  it("mantém o dia original nas parcelas seguintes", () => {
    expect(mais("2026-01-31", 2)).toBe("2026-03-31");
    expect(mais("2026-01-31", 3)).toBe("2026-04-30");
  });

  it("vira o ano e aceita meses negativos", () => {
    expect(mais("2026-12-15", 1)).toBe("2027-01-15");
    expect(mais("2026-01-15", 12)).toBe("2027-01-15");
    expect(mais("2026-03-31", -1)).toBe("2026-02-28");
  });
});

describe("calendário da B3", () => {
  it("feriados móveis de 2026: Carnaval, Sexta-feira Santa e Corpus Christi", () => {
    for (const d of ["2026-02-16", "2026-02-17", "2026-04-03", "2026-06-04"]) {
      expect(ehDiaUtilBancario(d)).toBe(false);
    }
    expect(ehDiaUtilBancario("2026-02-18")).toBe(true); // Quarta de Cinzas
  });

  it("Consciência Negra é feriado nacional a partir de 2024", () => {
    expect(ehDiaUtilBancario("2026-11-20")).toBe(false);
    expect(ehDiaUtilBancario("2023-11-20")).toBe(true);
  });

  it("fim de semana não é dia útil", () => {
    expect(ehDiaUtilBancario("2026-11-14")).toBe(false);
    expect(ehDiaUtilBancario("2026-11-15")).toBe(false);
  });

  it("24 e 31/12 não têm pregão, mas os bancos funcionam", () => {
    expect(ehDiaUtilBancario("2026-12-24")).toBe(true);
    expect(ehDiaUtilB3("2026-12-24")).toBe(false);
    expect(ehDiaUtilB3("2026-12-31")).toBe(false);
    expect(ehDiaUtilB3("2026-12-23")).toBe(true);
  });
});

describe("diasEntre e somarDias", () => {
  it("conta dias corridos sem depender de fuso", () => {
    expect(diasEntre("2026-01-01", "2026-12-31")).toBe(364);
    expect(diasEntre("2026-03-01", "2026-02-01")).toBe(0);
  });

  it("soma dias atravessando fevereiro", () => {
    expect(somarDias("2026-02-28", 1)).toBe("2026-03-01");
    expect(somarDias("2028-02-28", 1)).toBe("2028-02-29");
    expect(somarDias("2026-01-01", -1)).toBe("2025-12-31");
  });
});

// Limites de mês em UTC (01/12/2026: com o servidor em Brasília, um lançamento de
// 1º de dezembro aparecia em novembro, porque o mês era montado no fuso do processo)
describe("datas em UTC, independentes do fuso do servidor", () => {
  const meiaNoite = (iso: string) => new Date(`${iso}T00:00:00Z`);

  it("intervalo do mês: dia 1º entra no mês, o 1º do seguinte fica de fora", () => {
    const { inicio, fimExclusivo } = intervaloMesUtc(2026, 12);
    expect(inicio.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(fimExclusivo.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    const noMes = (iso: string) => meiaNoite(iso) >= inicio && meiaNoite(iso) < fimExclusivo;
    expect(noMes("2026-12-01")).toBe(true);
    expect(noMes("2026-12-31")).toBe(true);
    expect(noMes("2026-11-30")).toBe(false);
    expect(noMes("2027-01-01")).toBe(false);
  });

  it("intervalo com meses anteriores atravessa a virada de ano", () => {
    expect(intervaloMesUtc(2027, 1, 1).inicio.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(intervaloMesUtc(2026, 3, 11).inicio.toISOString()).toBe("2025-04-01T00:00:00.000Z");
  });

  it("dataUtc e isoDoDia: meia-noite UTC, com o dia anterior ao 1º no mês anterior", () => {
    expect(dataUtc(2026, 12, 1).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(isoDoDia(2026, 3, 0)).toBe("2026-02-28");
    expect(isoDoDia(2026, 12, 9)).toBe("2026-12-09");
  });

  it("diasAteData: positivo antes, zero no dia, negativo depois", () => {
    expect(diasAteData("2026-11-30", "2026-12-01")).toBe(1);
    expect(diasAteData("2026-12-10", "2026-12-10")).toBe(0);
    expect(diasAteData("2026-12-11", "2026-12-10")).toBe(-1);
    expect(diasAteData("2026-12-20", "2027-01-05")).toBe(16);
  });

  it("intervalo do ano em UTC: 1º de janeiro e o último instante do mês atual", () => {
    const i = calcularIntervaloAno(2026, new Date(2026, 11, 1));
    expect(i.inicio.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(i.fim.toISOString()).toBe("2026-12-31T23:59:59.999Z");
    expect(calcularIntervaloAno(2025, new Date(2026, 11, 1)).fimAno.toISOString()).toBe("2025-12-31T23:59:59.999Z");
  });
});
