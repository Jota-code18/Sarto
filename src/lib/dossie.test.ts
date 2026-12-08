import { describe, expect, it } from "vitest";
import { certidoesPadrao, montarDossie, ondeFicaODossie, parteDoNegocio } from "./certidoes";

describe("dossiê no card e no contrato", () => {
  it("a parte do negócio sai com o tipo pelo documento", () => {
    expect(parteDoNegocio("Inquilino", { nome: "Pessoa Teste", doc: "000.000.000-00" }, "p1")).toMatchObject({ id: "p1", papel: "Inquilino", tipo: "PF" });
    expect(parteDoNegocio("Inquilino", { nome: "Empresa Teste", doc: "00.000.000/0000-00" }, "p2").tipo).toBe("PJ");
    expect(parteDoNegocio("Imóvel", { nome: "Casa Teste", doc: "123" }, "p3")).toMatchObject({ tipo: "IMOVEL", doc: "" });
  });
  it("o dossiê novo traz as certidões a emitir de cada parte", () => {
    let n = 0;
    const id = () => `id${n++}`;
    const partes = [parteDoNegocio("Inquilino", { nome: "Pessoa Teste" }, "a"), parteDoNegocio("Fiador", { nome: "Outra Pessoa" }, "b")];
    const d = montarDossie({ titulo: "Locação: Pessoa Teste", origem: "locacao", origemId: "card1", partes }, id, "2026-12-01");
    expect(d).toMatchObject({ id: "id0", origem: "locacao", origemId: "card1", risco: "a_analisar", criadoEm: "2026-12-01", parecer: "" });
    expect(d.certidoes).toHaveLength(certidoesPadrao("PF").length * 2);
    expect(d.certidoes.every((c) => c.status === "pendente")).toBe(true);
    expect(new Set(d.certidoes.map((c) => c.parteId))).toEqual(new Set(["a", "b"]));
    const im = montarDossie({ titulo: "x", origem: "captacao", partes: [parteDoNegocio("Imóvel", { nome: "Casa" }, "c")], comCondominio: true }, id);
    expect(im.certidoes.map((c) => c.tipo)).toEqual(certidoesPadrao("IMOVEL", true));
  });
  it("a consulta aponta para a aba Dossiê de onde ele é montado", () => {
    const contratos = [{ id: "k1" }];
    expect(ondeFicaODossie({ id: "d", origem: "locacao", origemId: "k1" }, contratos)).toBe("/locacao?c=k1&aba=dossie");
    expect(ondeFicaODossie({ id: "d", origem: "locacao", origemId: "card9" }, contratos)).toBe("/locacao/contratacao?c=card9&aba=dossie");
    expect(ondeFicaODossie({ id: "d", origem: "venda", origemId: "v1" }, contratos)).toBe("/pos-venda/contrato?v=v1&aba=dossie");
    expect(ondeFicaODossie({ id: "d", origem: "captacao", origemId: "c 1" }, contratos)).toBe("/captacao?c=c%201&aba=dossie");
    expect(ondeFicaODossie({ id: "d 2", origem: "avulso" }, contratos)).toBe("/certidoes?d=d%202");
    expect(ondeFicaODossie({ id: "d", origem: "venda" }, contratos)).toBe("/certidoes?d=d");
  });
});
