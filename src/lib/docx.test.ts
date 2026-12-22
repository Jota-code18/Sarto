import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { docxDeTexto, preencherDocx, textoDoDocx } from "./docx";

/** Um .docx de teste com o miolo escolhido */
async function docx(corpo: string) {
  const z = new PizZip(await (await docxDeTexto("x")).arrayBuffer());
  z.file("word/document.xml", `<w:document xmlns:w="w" xmlns:mc="mc"><w:body>${corpo}</w:body></w:document>`);
  return new Blob([z.generate({ type: "uint8array" }) as BlobPart]);
}
const p = (...t: string[]) => `<w:p>${t.map((x) => `<w:r>${x.startsWith("<") ? x : `<w:t xml:space="preserve">${x}</w:t>`}</w:r>`).join("")}</w:p>`;

describe("texto do modelo em Word", () => {
  it("cada parágrafo fica na sua linha, como a Gabi escreveu", async () => {
    const texto = "CONTRATO DE EXEMPLO\n\nCLÁUSULA 1ª\n1.1. Preço de {{preco}} & demais <condições>";
    expect(await textoDoDocx(await docxDeTexto(texto))).toBe(texto);
  });
  it("campo que o Word partiu em pedaços volta inteiro", async () => {
    expect(await textoDoDocx(await docx(p("Nome: {{propo", "nente_nome", "}}") + p("fim")))).toBe("Nome: {{proponente_nome}}\nfim");
  });
  it("quebra de linha e tabulação dentro do parágrafo", async () => {
    expect(await textoDoDocx(await docx(p("a", "<w:br/>", "b", "<w:tab/>", "c")))).toBe("a\nb c");
  });
  it("não lê duas vezes a caixa de texto que o Word guarda em dobro", async () => {
    expect(await textoDoDocx(await docx(`${p("a")}<mc:Fallback>${p("a")}</mc:Fallback>${p("b")}`))).toBe("a\nb");
  });
  it("campo mal fechado é recusado", async () => {
    await expect(textoDoDocx(await docx(p("Nome: {{nome")))).rejects.toThrow();
  });
  it("o texto do contrato preenchido confere com o do modelo", async () => {
    const pronto = await preencherDocx(await docxDeTexto("Unidade {{unidade}}\nFim"), { unidade: "702" });
    expect(await textoDoDocx(pronto)).toBe("Unidade 702\nFim");
  });
});
