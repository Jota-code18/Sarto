import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { escreverXlsx, lerXlsx } from "./planilha";

describe("planilha", () => {
  it("escreve um .xlsx que volta igual na leitura, com número como número", async () => {
    const b = await escreverXlsx(
      [
        ["Imóvel", "Valor", "Obs"],
        ["Casa <A> & B", 1500.5, "=1+1"],
        ["Apto", 900, "linha\u0001com controle"],
      ],
      "Relatório: maio/2026",
    );
    expect(await lerXlsx(b)).toEqual([
      { imovel: "Casa <A> & B", valor: "1500.5", obs: "=1+1" },
      { imovel: "Apto", valor: "900", obs: "linhacom controle" },
    ]);
    const z = new PizZip(b);
    const aba = z.file("xl/worksheets/sheet1.xml")?.asText() ?? "";
    // número sem t="inlineStr", para somar no Excel; texto com "=" nunca vira fórmula
    expect(aba).toContain('<c r="B2"><v>1500.5</v></c>');
    expect(aba).not.toContain("<f>");
    expect(z.file("xl/workbook.xml")?.asText()).toContain('name="Relatório  maio 2026"');
  });
  it("passa de 26 colunas com AA, AB", async () => {
    const b = await escreverXlsx([Array.from({ length: 28 }, (_, i) => `c${i}`)]);
    expect(new PizZip(b).file("xl/worksheets/sheet1.xml")?.asText()).toContain('r="AB1"');
  });
});
