import { describe, expect, it } from "vitest";
import { chavePessoa, juntarPessoas } from "./pessoas";
import type { Dados } from "./tipos";

const p = (nome: string, doc = "") => ({ nome, doc, tel: "", email: "" });
const base = (d: Partial<Dados>) =>
  ({ pessoas: [], corretores: [], contratos: [], vendas: [], captacoes: [], leads: [], ...d }) as Pick<
    Dados,
    "pessoas" | "corretores" | "contratos" | "vendas" | "captacoes" | "leads"
  >;

describe("cadastro de pessoas", () => {
  it("usa o CPF ou CNPJ e, sem ele, o nome sem acento", () => {
    expect(chavePessoa({ nome: "x", doc: "529.982.247-25" })).toBe("doc:52998224725");
    expect(chavePessoa({ nome: "  João   Silva ", doc: "123" })).toBe("nome:joao silva");
  });

  it("o dono de vários imóveis aparece uma vez, com todos os contratos", () => {
    const contratos = [
      { codigo: "L1", imovel: "", proprietario: { ...p("Fulano Dono", "52998224725"), pix: "" }, inquilino: p("Beltrano") },
      { codigo: "L2", imovel: "", proprietario: { ...p("FULANO DONO", "529.982.247-25"), pix: "" }, inquilino: p("Ciclano") },
    ] as unknown as Dados["contratos"];
    const r = juntarPessoas(base({ contratos }));
    const dono = r.filter((l) => l.tipos.includes("proprietario"));
    expect(dono).toHaveLength(1);
    expect(dono[0].origens.map((o) => o.rotulo)).toEqual(["Contrato L1", "Contrato L2"]);
    expect(r.filter((l) => l.tipos.includes("inquilino")).map((l) => l.nome)).toEqual(["Beltrano", "Ciclano"]);
  });

  it("junta o cadastro com o que aparece nas vendas e mantém pessoas de mesmo nome e documentos diferentes", () => {
    const pessoas = [
      { id: "p1", nome: "Ana Souza", tipos: ["fornecedor"], funcao: "Limpeza", doc: "", email: "ana@x.com", tel: "", endereco: "", obs: "", criadoEm: "2026-01-01" },
    ] as Dados["pessoas"];
    const vendas = [
      { imovelCod: "V1", imovel: "", vendedor: p("Ana Souza", "52998224725"), comprador: p("Rui", "11144477735") },
      { imovelCod: "V2", imovel: "", vendedor: p("Ana Souza", "39053344705"), comprador: p("") },
    ] as unknown as Dados["vendas"];
    const r = juntarPessoas(base({ pessoas, vendas }));
    const anas = r.filter((l) => l.nome === "Ana Souza");
    expect(anas).toHaveLength(2);
    expect(anas.find((l) => l.pessoaId)?.tipos).toEqual(["fornecedor", "proprietario"]);
    expect(anas.find((l) => !l.pessoaId)?.doc).toBe("39053344705");
    expect(r.some((l) => l.nome === "")).toBe(false);
  });

  it("corretores, captações e leads entram nas suas abas", () => {
    const r = juntarPessoas(
      base({
        corretores: [{ id: "c1", nome: "Corretor Um", tel: "", email: "", creci: "", entrada: "2026-01-01", status: "ativo", checklist: {}, obs: "" }],
        captacoes: [{ codigo: "CA1", titulo: "", proprietario: p("Dona Maria") }] as unknown as Dados["captacoes"],
        leads: [{ nome: "Cliente Novo", tel: "62999990000", email: "" }] as unknown as Dados["leads"],
      }),
    );
    expect(r.map((l) => [l.nome, l.tipos[0], l.origens[0]?.href])).toEqual([
      ["Cliente Novo", "cliente", "/leads"],
      ["Corretor Um", "corretor", "/corretores"],
      ["Dona Maria", "proprietario", "/captacao"],
    ]);
    expect(r[1].corretorId).toBe("c1");
  });
});
