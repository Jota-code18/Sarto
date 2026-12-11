import { describe, expect, it } from "vitest";
import { CHAVE_FILA, guardarFila, lerFila } from "./filaGuardada";
import { apagarRascunho, chaveRascunho, guardarRascunho, lerRascunho, limparRascunhos, mesmoConteudo, VALIDADE_RASCUNHO_MS } from "./rascunho";

function guarda(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("rascunho da gaveta", () => {
  const k = chaveRascunho("contrato", "c1");
  it("guarda o que foi digitado e devolve depois de fechar a aba", () => {
    const g = guarda();
    guardarRascunho(g, k, { aluguel: 2000 }, 1000);
    expect(lerRascunho(g, k, 2000)).toEqual({ valor: { aluguel: 2000 }, em: 1000 });
  });
  it("some depois de 7 dias, ao salvar e ao sair do aparelho", () => {
    const g = guarda();
    guardarRascunho(g, k, { a: 1 }, 0);
    expect(lerRascunho(g, k, VALIDADE_RASCUNHO_MS + 1)).toBeNull();
    guardarRascunho(g, k, { a: 1 }, 0);
    apagarRascunho(g, k);
    expect(lerRascunho(g, k, 1)).toBeNull();
    guardarRascunho(g, k, { a: 1 }, 0);
    g.setItem("sarto-painel", "x");
    limparRascunhos(g);
    expect(lerRascunho(g, k, 1)).toBeNull();
    expect(g.getItem("sarto-painel")).toBe("x");
  });
  it("compara pelo conteúdo, sem ligar para a ordem nem para campo vazio", () => {
    expect(mesmoConteudo({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1, d: undefined })).toBe(true);
    expect(mesmoConteudo({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe("fila guardada no aparelho", () => {
  it("volta depois de a aba fechar, para a mesma pessoa", () => {
    const g = guarda();
    guardarFila(g, { dono: "a@x", ops: [{ id: "1" }], atividades: [] });
    expect(lerFila(g, "a@x")?.ops).toEqual([{ id: "1" }]);
  });
  it("outra pessoa neste navegador não herda a fila, e fila vazia não ocupa espaço", () => {
    const g = guarda();
    guardarFila(g, { dono: "a@x", ops: [{ id: "1" }], atividades: [] });
    expect(lerFila(g, "b@x")).toBeNull();
    expect(g.getItem(CHAVE_FILA)).toBeNull();
    guardarFila(g, { dono: "a@x", ops: [{ id: "1" }], atividades: [] });
    guardarFila(g, { dono: "a@x", ops: [], atividades: [] });
    expect(g.getItem(CHAVE_FILA)).toBeNull();
  });
});
