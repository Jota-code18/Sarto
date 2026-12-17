import { describe, expect, it, vi } from "vitest";
import { copiaLocal, type Loja } from "./copiaLocal";

/** IndexedDB de mentira; com `lenta`, a gravação só termina quando o teste soltar */
const lojaNaMemoria = (lenta = false) => {
  const m = new Map<string, unknown>();
  const gravacoes: unknown[] = [];
  const soltar: (() => void)[] = [];
  const loja: Loja = {
    ler: async (k) => m.get(k),
    gravar: async (k, v) => {
      await (lenta ? new Promise<void>((r) => soltar.push(r)) : Promise.resolve());
      gravacoes.push((v as { valor: unknown }).valor);
      m.set(k, v);
    },
    apagar: async (k) => {
      m.delete(k);
    },
  };
  return { m, gravacoes, loja, soltar };
};
const antigoNaMemoria = (inicial: Record<string, string> = {}) => {
  const m = new Map(Object.entries(inicial));
  return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } };
};
let t = 1000;
const relogio = () => t++;

describe("cópia do painel no navegador", () => {
  it("a cópia antiga do localStorage passa para o IndexedDB e libera o espaço", async () => {
    const { loja, m } = lojaNaMemoria();
    const antigo = antigoNaMemoria({ "sarto-painel": JSON.stringify({ state: { n: 1 }, version: 4 }) });
    const c = copiaLocal(
      () => loja,
      () => antigo.s,
      { semEspaco: vi.fn() },
      relogio,
    );
    expect(await c.getItem("sarto-painel")).toEqual({ state: { n: 1 }, version: 4 });
    expect(m.get("sarto-painel")).toEqual({ em: 0, valor: { state: { n: 1 }, version: 4 } });
    expect(antigo.m.has("sarto-painel")).toBe(false);
  });

  it("o IndexedDB vale mais que uma cópia antiga que voltou ao localStorage", async () => {
    const { loja, m } = lojaNaMemoria();
    m.set("k", { em: 5, valor: { state: { n: 2 } } });
    const antigo = antigoNaMemoria({ k: JSON.stringify({ state: { n: 1 } }) });
    const c = copiaLocal(
      () => loja,
      () => antigo.s,
      { semEspaco: vi.fn() },
      relogio,
    );
    expect(await c.getItem("k")).toEqual({ state: { n: 2 } });
  });

  it("a página recarrega com uma mudança ainda gravando: ela foi para o localStorage e a abertura seguinte fica com ela", async () => {
    const { loja, m, soltar } = lojaNaMemoria(true);
    const antigo = antigoNaMemoria();
    const antes = copiaLocal<{ n: number }>(
      () => loja,
      () => antigo.s,
      { semEspaco: vi.fn() },
      relogio,
    );
    void antes.setItem("k", { n: 1 });
    void antes.setItem("k", { n: 2 });
    // window.location.assign: a página some antes de o IndexedDB terminar
    antes.salvarAgora();
    // a gravação que já tinha começado termina (a de { n: 1 }); a seguinte nunca chega
    soltar.shift()?.();
    await new Promise((r) => setTimeout(r));
    expect((m.get("k") as { valor: unknown }).valor).toEqual({ n: 1 });
    // e não apagou a cópia de emergência, que é mais nova
    expect(antigo.m.has("k")).toBe(true);
    const rapida = lojaNaMemoria();
    const depois = copiaLocal<{ n: number }>(
      () => ({ ...rapida.loja, ler: async (k) => m.get(k), gravar: async (k, v) => void m.set(k, v) }),
      () => antigo.s,
      { semEspaco: vi.fn() },
      relogio,
    );
    expect(await depois.getItem("k")).toEqual({ n: 2 });
    expect((m.get("k") as { valor: unknown }).valor).toEqual({ n: 2 });
    expect(antigo.m.has("k")).toBe(false);
  });

  it("reler na mesma aba espera a gravação em andamento", async () => {
    const { loja, soltar } = lojaNaMemoria(true);
    const c = copiaLocal<{ n: number }>(
      () => loja,
      () => null,
      { semEspaco: vi.fn() },
      relogio,
    );
    void c.setItem("k", { n: 7 });
    const lido = c.getItem("k");
    soltar.shift()?.();
    expect(await lido).toEqual({ n: 7 });
  });

  it("várias mudanças seguidas: grava uma de cada vez e a última sempre fica", async () => {
    const { loja, m, gravacoes } = lojaNaMemoria();
    const gravou = vi.fn();
    const c = copiaLocal<{ n: number }>(
      () => loja,
      () => null,
      { semEspaco: vi.fn(), gravou },
      relogio,
    );
    c.setItem("k", { n: 1 });
    c.setItem("k", { n: 2 });
    await c.setItem("k", { n: 3 });
    expect((m.get("k") as { valor: unknown }).valor).toEqual({ n: 3 });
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
      relogio,
    );
    await c.setItem("k", { n: 1 });
    expect(await c.getItem("k")).toEqual({ n: 1 });
    antigo.s.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    await c.setItem("k", { n: 2 });
    expect(semEspaco).toHaveBeenCalledOnce();
  });

  it("apagar tira dos dois lugares e não deixa nada para salvar ao sair", async () => {
    const { loja, m } = lojaNaMemoria();
    const antigo = antigoNaMemoria({ k: "{}" });
    m.set("k", { em: 1, valor: {} });
    const c = copiaLocal(
      () => loja,
      () => antigo.s,
      { semEspaco: vi.fn() },
      relogio,
    );
    await c.removeItem("k");
    c.salvarAgora();
    expect(m.has("k")).toBe(false);
    expect(antigo.m.has("k")).toBe(false);
    expect(await c.getItem("k")).toBeNull();
  });
});
