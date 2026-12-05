import { describe, expect, it } from "vitest";
import { esquemaMeta, esquemaNovoItem, esquemaOrcamento } from "@/lib/validators/planejamento";

// Os formatos de mês são regex: um escape perdido (^d{4} no lugar de ^\d{4}) recusaria tudo
describe("validadores do planejamento", () => {
  it("orçamento aceita valores por mês em AAAA-MM e recusa outro formato", () => {
    const ok = esquemaOrcamento.safeParse({ categoria: "Presentes", valor: 150, valoresMes: { "2026-12": 800, "2027-01": 300 } });
    expect(ok.success).toBe(true);
    expect(esquemaOrcamento.safeParse({ categoria: "Presentes", valor: 150, valoresMes: { "2026-13": 800 } }).success).toBe(false);
    expect(esquemaOrcamento.safeParse({ categoria: "Presentes", valor: 150, valoresMes: { "2026-12": 0 } }).success).toBe(false);
    expect(esquemaOrcamento.safeParse({ categoria: "Presentes", valor: 150 }).success).toBe(true);
  });

  it("meta aceita prazo AAAA-MM e exige onde guardar", () => {
    const base = { nome: "Viagem", valorAlvo: 1000, prazo: "2027-06", contaIds: ["0b6f2a62-3a1e-4c55-9d7e-0d8c6a1f2b3c"] };
    expect(esquemaMeta.safeParse(base).success).toBe(true);
    expect(esquemaMeta.safeParse({ ...base, prazo: "2027-6" }).success).toBe(false);
    expect(esquemaMeta.safeParse({ ...base, contaIds: [] }).success).toBe(false);
  });

  it("item planejado aceita mês AAAA-MM", () => {
    const r = esquemaNovoItem.safeParse({ mes: "2026-12", tipo: "saida", descricao: "Ceia", valor: 100, repetirMeses: 1 });
    expect(r.success).toBe(true);
  });
});
