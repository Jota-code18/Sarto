import { describe, expect, it } from "vitest";
import { itemPeloNome, recebeArquivo } from "./arquivoNoItem";
import { documentosExigidos, novoDocumento, type Partes, situacaoDocumentos } from "./documentos";
import type { Documento } from "./tipos";

// pessoas inventadas
const f = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const p: Partes = {
  contratacaoId: "c1",
  imovel: "Casa teste",
  proprietario: { ...pessoa("Marcos Dono"), pix: "" } as Partes["proprietario"],
  inquilino: pessoa("Lia Souza"),
  outrosInquilinos: [{ id: "o1", ...pessoa("Rui Souza") }],
  fiador: pessoa("Beto Aval"),
  garantiaTipo: "fiador",
  docsSelecao: { feita: f, extras: [{ id: "x1", nome: "Laudo do condomínio", dono: "imovel" }] },
} as Partes;
const anexado = (id: string): Documento => {
  const item = documentosExigidos(p).find((i) => i.id === id);
  if (!item) throw new Error(`sem o item ${id}`);
  return novoDocumento(item, p, { chave: `nuvem:documentos/${id}.pdf`, nome: `${id}.pdf`, ...f }, `d-${id}`);
};
const lista = (docs: Documento[] = [], partes = p) => situacaoDocumentos(partes, docs, "2026-12-10");
/** o tipo e o dono do item sugerido, ou nada */
const sugere = (nome: string, docs: Documento[] = [], partes = p) => {
  const s = lista(docs, partes);
  const x = s.find((y) => y.item.id === itemPeloNome(nome, s, partes));
  return x ? `${x.item.dono}:${x.item.tipo}` : undefined;
};

describe("o item de um arquivo pelo nome", () => {
  it("reconhece o que é do imóvel, com acento, traço e maiúscula", () => {
    expect(sugere("Matrícula-atualizada.PDF")).toBe("imovel:matricula");
    expect(sugere("IPTU 2026.pdf")).toBe("imovel:iptu");
    expect(sugere("talao_saneago_nov.pdf")).toBe("imovel:talao_agua");
    expect(sugere("conta de luz.jpg")).toBe("imovel:talao_energia");
  });
  it("usa o nome da pessoa ou o papel dela para saber de quem é", () => {
    expect(sugere("cnh lia souza.pdf")).toBe("inquilino:identidade");
    expect(sugere("cnh rui souza.pdf")).toBe("outro_inquilino:identidade");
    expect(sugere("RG do proprietário.pdf")).toBe("proprietario:identidade");
    expect(sugere("rg_fiador.jpg")).toBe("fiador:identidade");
    expect(sugere("comprovante de residencia beto.pdf")).toBe("fiador:residencia");
  });
  it("a conta de luz com o nome de alguém é o comprovante de residência dele", () => {
    expect(sugere("conta de luz beto aval.pdf")).toBe("fiador:residencia");
  });
  it("na dúvida entre duas pessoas não sugere ninguém", () => {
    expect(sugere("cnh.pdf")).toBeUndefined();
    expect(sugere("rg souza.pdf")).toBeUndefined();
  });
  it("entre dois lugares iguais, fica com o que ainda falta", () => {
    const doc = lista().find((x) => x.item.dono === "inquilino" && x.item.tipo === "identidade");
    expect(sugere("rg souza.pdf", [anexado(doc?.item.id ?? "")])).toBe("outro_inquilino:identidade");
  });
  it("análise de crédito, resumo da negociação e guia de condomínio", () => {
    expect(sugere("Consulta Serasa - inquilina Lia.pdf")).toBe("inquilino:analise_credito");
    expect(sugere("analise de ficha fiador.pdf")).toBe("fiador:analise_credito");
    expect(sugere("Resumo de Locação.docx")).toBe("contrato:resumo_negociacao");
    expect(sugere("Guia de Condomínio dezembro.pdf")).toBe("imovel:guia_condominio");
    // de quem é a consulta, o nome não diz
    expect(sugere("serasa.pdf")).toBeUndefined();
  });
  it("nome que não diz nada fica para a pessoa escolher", () => {
    expect(sugere("scan0001.pdf")).toBeUndefined();
    expect(sugere("")).toBeUndefined();
  });
  it("o documento incluído só neste contrato vale pelo nome dado a ele", () => {
    expect(sugere("laudo do condominio assinado.pdf")).toMatch(/^imovel:extra:/);
  });
  it("não sugere o que saiu da seleção nem o que é dado do cadastro", () => {
    const iptu = lista().find((x) => x.item.tipo === "iptu")?.item.id ?? "";
    expect(sugere("iptu.pdf", [], { ...p, docsDispensados: { [iptu]: f } })).toBeUndefined();
    expect(
      lista()
        .filter(recebeArquivo)
        .some((x) => x.item.dado),
    ).toBe(false);
  });
});
