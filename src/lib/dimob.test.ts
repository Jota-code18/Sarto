import { describe, expect, it } from "vitest";
import { entraNaDimob, linhasDimob, pendenciasDimob, planilhaDimob } from "./dimob";
import { k } from "./locacao.fixture";
import type { Cobranca, Repasse } from "./tipos";

// documentos fictícios, válidos só pelo dígito
const CPF = "52998224725";
const CNPJ = "11222333000181";
const completo = (id: string, x: object = {}) =>
  k(id, {
    proprietario: { nome: "Dono", doc: CPF, tel: "", email: "", pix: "" },
    inquilino: { nome: "Inquilino", doc: CPF, tel: "", email: "" },
    endereco: "Rua de teste, 1",
    cep: "75000000",
    cidade: "Anápolis",
    uf: "GO",
    ...x,
  });
const cob = (contratoId: string, comp: string, pagoEm: string | undefined, aluguel = 2000): Cobranca => ({
  id: `${contratoId}-${comp}`,
  contratoId,
  comp,
  vencimento: `${comp}-10`,
  aluguel,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  pagoEm,
  avisos: [],
});
const rep = (contratoId: string, comp: string, bruto: number, taxa: number, encargos?: number): Repasse => ({
  id: `r-${contratoId}-${comp}`,
  contratoId,
  comp,
  bruto,
  taxaPct: 10,
  taxa,
  descontos: 0,
  descontoMotivo: "",
  liquido: bruto - taxa - (encargos ?? 0),
  previsto: `${comp}-15`,
  status: "pago",
  ...(encargos ? { encargos } : {}),
});

describe("DIMOB", () => {
  it("entra quem a Sarto administra; a intermediação só se marcar", () => {
    expect(entraNaDimob({})).toBe(true);
    expect(entraNaDimob({ modalidade: "intermediacao" })).toBe(false);
    expect(entraNaDimob({ modalidade: "intermediacao", dimob: true })).toBe(true);
    expect(entraNaDimob({ dimob: false })).toBe(false);
  });

  it("cada aluguel entra no mês em que foi pago, sem o condomínio que a Sarto paga", () => {
    const a = completo("a1");
    const cobs = [cob("a1", "2026-11", "2026-12-05"), cob("a1", "2026-12", "2027-01-08"), cob("a1", "2026-10", "2026-10-09")];
    const reps = [rep("a1", "2026-11", 2000, 200, 300), rep("a1", "2026-12", 2000, 200), rep("a1", "2026-10", 2000, 200)];
    const [l] = linhasDimob([a], cobs, reps, "2026");
    expect(l.meses[11]).toEqual({ aluguel: 1700, comissao: 200, imposto: 0 });
    expect(l.meses[9]).toEqual({ aluguel: 2000, comissao: 200, imposto: 0 });
    // o de dezembro, pago em janeiro, fica para a DIMOB do ano seguinte
    expect(l.total).toEqual({ aluguel: 3700, comissao: 400, imposto: 0 });
    expect(l.pendencias).toEqual([]);
  });

  it("fica de fora quem não entra, não pagou no ano ou desmarcou", () => {
    const cobs = [cob("i1", "2026-05", "2026-05-10"), cob("a2", "2026-05", undefined), cob("a3", "2026-05", "2026-05-10")];
    const l = linhasDimob([completo("i1", { modalidade: "intermediacao" }), completo("a2"), completo("a3", { dimob: false })], cobs, [], "2026");
    expect(l).toEqual([]);
  });

  it("aponta o que falta antes de mandar ao contador", () => {
    const vazio = completo("a1", { proprietario: { nome: "Dono", doc: "", tel: "", email: "", pix: "" }, cep: "", uf: "" });
    expect(pendenciasDimob(vazio)).toEqual(["CPF ou CNPJ do proprietário", "CEP", "cidade e UF"]);
    // inquilino empresa e dono pessoa física: há IR retido para conferir
    expect(pendenciasDimob(completo("a1", { inquilino: { nome: "Empresa", doc: CNPJ, tel: "", email: "" } }))).toEqual([
      "IR retido pelo inquilino empresa: marque no contrato (confira com o contador)",
    ]);
    // aluguel pago sem repasse: a comissão não aparece
    const [l] = linhasDimob([completo("a1")], [cob("a1", "2026-03", "2026-03-10")], [], "2026");
    expect(l.total.aluguel).toBe(2000);
    expect(l.pendencias[0]).toMatch(/sem repasse calculado/);
  });

  it("a planilha tem os doze meses de aluguel, comissão e IR", () => {
    const [l] = linhasDimob([completo("a1")], [cob("a1", "2026-03", "2026-03-10")], [rep("a1", "2026-03", 2000, 200)], "2026");
    const [cab, linha] = planilhaDimob([l]);
    expect(cab).toHaveLength(13 + 36 + 4);
    expect(cab[cab.indexOf("Mar aluguel")]).toBe("Mar aluguel");
    expect(linha[cab.indexOf("Mar aluguel")]).toBe(2000);
    expect(linha[cab.indexOf("Mar comissão")]).toBe(200);
    expect(linha[cab.indexOf("CEP")]).toBe("75000000");
    expect(linha[cab.indexOf("Imóvel urbano ou rural")]).toBe("Urbano");
  });
});
