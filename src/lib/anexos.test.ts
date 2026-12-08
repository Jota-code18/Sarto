import { describe, expect, it } from "vitest";
import { arquivosDe, juntarArquivos } from "./anexos";

const arq = (chave: string) => ({ chave, nome: `${chave}.pdf`, por: "Teste", em: "2026-01-01T10:00:00Z" });

describe("vários arquivos num anexo", () => {
  it("lê o anexo antigo, de um arquivo só, como lista de um", () => {
    expect(arquivosDe(arq("a"))).toEqual([arq("a")]);
    expect(arquivosDe(undefined)).toEqual([]);
  });
  it("guarda o primeiro no anexo e os outros em mais, com a observação", () => {
    const a = juntarArquivos([arq("a"), arq("b"), arq("c")], " parede trincada ");
    expect(a).toEqual({ ...arq("a"), mais: [arq("b"), arq("c")], obs: "parede trincada" });
    expect(arquivosDe(a).map((x) => x.chave)).toEqual(["a", "b", "c"]);
  });
  it("tirar o primeiro passa o segundo para o lugar dele; tirar todos apaga o anexo", () => {
    const a = juntarArquivos([arq("a"), arq("b")]);
    expect(juntarArquivos(arquivosDe(a).slice(1))).toEqual(arq("b"));
    expect(juntarArquivos([], "obs")).toBeUndefined();
    expect(juntarArquivos([arq("a")], "  ")).toEqual(arq("a"));
  });
});
