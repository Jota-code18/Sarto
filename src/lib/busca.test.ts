import { describe, expect, it } from "vitest";
import { bate, buscarTudo } from "./busca";
import type { Dados } from "./tipos";

describe("a busca das telas", () => {
  it("ignora acento e maiúscula e acha cada palavra em qualquer ordem", () => {
    expect(bate("joao", "João da Silva")).toBe(true);
    expect(bate("SILVA joão", "João da Silva", "Centro")).toBe(true);
    expect(bate("silva jundiai", "João da Silva", "Centro")).toBe(false);
    expect(bate("   ", "qualquer coisa")).toBe(true);
  });
  it("CPF e telefone batem com ou sem máscara", () => {
    expect(bate("123.456.789-01", "Ana", "12345678901")).toBe(true);
    expect(bate("12345678901", "Ana", "123.456.789-01")).toBe(true);
    expect(bate("(62) 99999-1234", "Ana", "62999991234")).toBe(true);
    // número curto demais não vira busca por dígito, e palavra com letra não perde as letras
    expect(bate("1-2", "Casa 12")).toBe(false);
    expect(bate("apto 304", "Apartamento 304")).toBe(false);
  });
  it("campo vazio não atrapalha", () => {
    expect(bate("ana", undefined, null, false, "Ana")).toBe(true);
  });
});

describe("a busca geral", () => {
  const dados = {
    contratos: [
      {
        id: "k1",
        codigo: "L-10",
        imovel: "Casa Jundiaí",
        codigos: { iptu: "000.111.0222" },
        inquilino: { nome: "Maria Souza", doc: "11122233344" },
        proprietario: { nome: "José" },
      },
    ],
    leads: [{ id: "l1", nome: "Maria Lima", tel: "62988887777" }],
    pessoas: [],
    contasPagar: [{ id: "c1", fornecedor: "Saneago", descricao: "Água" }],
  } as unknown as Partial<Dados>;
  const tudo = () => true;

  it("procura em várias seções e leva à tela de cada uma", () => {
    const r = buscarTudo(dados, "maria", tudo);
    expect(r.map((s) => [s.nome, s.href, s.total])).toEqual([
      ["Contratos de locação", "/locacao", 1],
      ["Leads", "/leads", 1],
    ]);
    expect(r[0].achados[0]).toMatchObject({ id: "k1", titulo: "Casa Jundiaí" });
    expect(buscarTudo(dados, "111.222.333-44", tudo)[0].achados[0].id).toBe("k1");
    // pela inscrição municipal
    expect(buscarTudo(dados, "000.111.0222", tudo).map((s) => s.achados[0].id)).toEqual(["k1"]);
  });
  it("não mostra o que a pessoa não pode abrir", () => {
    expect(buscarTudo(dados, "agua", tudo).map((s) => s.href)).toEqual(["/financeiro"]);
    expect(buscarTudo(dados, "agua", (h) => h !== "/financeiro")).toEqual([]);
  });
  it("uma letra só não busca, e coleção que ainda não chegou não quebra", () => {
    expect(buscarTudo(dados, "m", tudo)).toEqual([]);
    expect(buscarTudo({}, "maria", tudo)).toEqual([]);
  });
});
