import { describe, expect, it, vi } from "vitest";
import { copiaLocal, type Loja } from "./copiaLocal";

const lojaNaMemoria = () => {
  const m = new Map<string, unknown>();
  const gravacoes: unknown[] = [];
  const loja: Loja = {
    ler: async (k) => m.get(k),
    gravar: async (k, v) => {
      await Promise.resolve();
      gravacoes.push(v);
      m.set(k, v);
    },
    apagar: async (k) => {
      m.delete(k);
    },
  };
  return { m, gravacoes, loja };
};
const antigoNaMemoria = (inicial: Record<string, string> = {}) => {
  const m = new Map(Object.entries(inicial));
  return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } };
};

describe("cópia do painel no navegador", () => {
  it("a cópia antiga do localStorage passa para o IndexedDB e libera o espaço", async () => {
    const { loja, m } = lojaNaMemoria();
    const antigo = antigoNaMemoria({ "sarto-painel": JSON.stringify({ state: { n: 1 }, version: 4 }) });
    const c = copiaLocal(
      () => loja,
      () => antigo.s,
      { semEspaco: vi.fn() },
    );
    expect(await c.getItem("sarto-painel")).toEqual({ state: { n: 1 }, version: 4 });
    expect(m.get("sarto-painel")).toEqual({ state: { n: 1 }, version: 4 });
    expect(antigo.m.has("sarto-painel")).toBe(false);
  });

  it("o IndexedDB vale mais que um localStorage que voltou a ser preenchido", async () => {
    const { loja, m } = lojaNaMemoria();
    m.set("k", { state: { n: 2 } });
    const antigo = antigoNaMemoria({ k: JSON.stringify({ state: { n: 1 } }) });
    expect(
      await copiaLocal(
        () => loja,
        () => antigo.s,
        { semEspaco: vi.fn() },
      ).getItem("k"),
    ).toEqual({ state: { n: 2 } });
  });

  it("várias mudanças seguidas: grava uma de cada vez e a última sempre fica", async () => {
    const { loja, m, gravacoes } = lojaNaMemoria();
    const gravou = vi.fn();
    const c = copiaLocal<{ n: number }>(
      () => loja,
      () => null,
      { semEspaco: vi.fn(), gravou },
    );
    c.setItem("k", { n: 1 });
    c.setItem("k", { n: 2 });
    await c.setItem("k", { n: 3 });
    expect(m.get("k")).toEqual({ n: 3 });
    // a do meio foi substituída antes de gravar
    expect(gravacoes).toEqual([{ n: 1 }, { n: 3 }]);
    expect(gravou).toHaveBeenCalledTimes(2);
  });

  it("sem IndexedDB, segue no localStorage; sem espaço, avisa em vez de derrubar a tela", async () => {
    const antigo = antigoNaMemoria();
    const semEspaco = vi.fn();
    const c = copiaLocal<{ n: number }>(
      () => null,
      () => antigo.s,
      { semEspaco },
    );
    await c.setItem("k", { n: 1 });
    expect(await c.getItem("k")).toEqual({ n: 1 });
    antigo.s.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    await c.setItem("k", { n: 2 });
    expect(semEspaco).toHaveBeenCalledOnce();
  });

  it("apagar tira dos dois lugares", async () => {
    const { loja, m } = lojaNaMemoria();
    const antigo = antigoNaMemoria({ k: "{}" });
    m.set("k", {});
    const c = copiaLocal(
      () => loja,
      () => antigo.s,
      { semEspaco: vi.fn() },
    );
    await c.removeItem("k");
    expect(m.has("k")).toBe(false);
    expect(antigo.m.has("k")).toBe(false);
    expect(await c.getItem("k")).toBeNull();
  });
});
