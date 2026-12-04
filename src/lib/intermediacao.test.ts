import { describe, expect, it } from "vitest";
import { documentosExigidos } from "./documentos";
import { gerarCobrancas, intermediacao } from "./locacao";
import { base, k } from "./locacao.fixture";
import { REGRAS } from "./regras";
import { relatorioLocacao } from "./relatorioLocacao";

// intermediação: a Sarto só fez a locação; cobrança, repasse e manutenção ficam com o proprietário
describe("intermediação", () => {
  const adm = k("a1");
  const inter = k("i1", { modalidade: "intermediacao", honorarios: 3000 });

  it("não gera cobrança", () => {
    expect(intermediacao(inter)).toBe(true);
    expect(intermediacao(adm)).toBe(false);
    expect(gerarCobrancas([adm, inter], [], "2026-04", () => "x").map((c) => c.contratoId)).toEqual(["a1"]);
  });
  it("fica fora dos números da administração", () => {
    const r = relatorioLocacao(base({ contratos: [adm, inter] }), REGRAS, "2026-04", "2026-04-20");
    expect(r.ativos).toBe(1);
  });
  it("não pede contrato de administração, procuração nem Pix do repasse", () => {
    const ids = (c: typeof adm) => documentosExigidos({ ...c, contratoId: c.id }).map((d) => d.id);
    for (const id of ["imovel:contrato_adm", "imovel:procuracao", "proprietario:pix"]) {
      expect(ids(adm)).toContain(id);
      expect(ids(inter)).not.toContain(id);
    }
    expect(ids(inter)).toContain("imovel:matricula");
  });
});
