import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Perfil } from "@/lib/tipos";

// Supabase de mentira: guarda por caminho e responde como o de verdade
const { quem } = vi.hoisted(() => ({ quem: { perfil: "locacao" as string | null } }));
vi.mock("../quem", async (original) => ({
  ...(await original<typeof import("../quem")>()),
  quemPede: async () => (quem.perfil ? { login: true, eu: { perfil: quem.perfil, acessos: [], trocarSenha: false }, quem: { perfil: quem.perfil as Perfil, acessos: [] } } : null),
}));
const { GET } = await import("./route");
const { PATCH, POST } = await import("./direto/route");

const guardados = new Map<string, Uint8Array>();
const pedidos: string[] = [];
const MB = 1024 * 1024;
const pdf = (tamanho: number) => {
  const b = new Uint8Array(tamanho).map((_, i) => i % 251);
  b.set(new TextEncoder().encode("%PDF-1.4\n"));
  return b;
};

beforeEach(() => {
  guardados.clear();
  pedidos.length = 0;
  quem.perfil = "locacao";
  vi.stubEnv("SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "chave-de-teste");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const { pathname } = new URL(url);
    pedidos.push(`${init.method ?? "GET"} ${pathname}`);
    if (pathname.startsWith("/storage/v1/object/upload/sign/documentos/")) return Response.json({ url: `${pathname.slice("/storage/v1".length)}?token=t1`, token: "t1" });
    const k = pathname.split("/documentos/")[1];
    if (init.method === "DELETE") return guardados.delete(k) ? Response.json({}) : new Response(null, { status: 404 });
    const b = guardados.get(k);
    if (!b) return new Response(null, { status: 400 });
    const faixa = /bytes=0-(\d+)/.exec(new Headers(init.headers).get("range") ?? "");
    if (faixa) return new Response(b.slice(0, Number(faixa[1]) + 1), { status: 206, headers: { "content-range": `bytes 0-${faixa[1]}/${b.length}` } });
    // chega em pedaços pequenos no começo, como numa rede ruim
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(b.slice(0, 3));
          c.enqueue(b.slice(3, 5000));
          for (let i = 5000; i < b.length; i += 300_000) c.enqueue(b.slice(i, i + 300_000));
          c.close();
        },
      }),
    );
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const req = (method: string, corpo: unknown, site = "same-origin") =>
  new Request("https://p.com/api/arquivos/direto", { method, headers: { "sec-fetch-site": site }, body: typeof corpo === "string" ? corpo : JSON.stringify(corpo) });
const pedir = (corpo: object = {}) => POST(req("POST", { pasta: "contrato", tipo: "pdf", tamanho: 9 * MB, ...corpo }));

describe("arquivo grande: endereço de envio", () => {
  it("dá um endereço para um caminho novo, na pasta de quem pode gravar", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    const { chave, envio } = await r.json();
    expect(chave).toMatch(/^nuvem:contratos\/[a-z0-9]{14}\.pdf$/);
    expect(envio).toBe(`https://exemplo.supabase.co/storage/v1/object/upload/sign/documentos/${chave.slice(6)}?token=t1`);
    expect(JSON.stringify({ chave, envio })).not.toContain("chave-de-teste");
  });
  it("aceita até 15 MB exatos e recusa um byte a mais", async () => {
    expect((await pedir({ tamanho: 15 * MB })).status).toBe(200);
    const r = await pedir({ tamanho: 15 * MB + 1 });
    expect(r.status).toBe(413);
    expect((await r.json()).erro).toBe("Arquivo acima de 15 MB");
  });
  it("quem não grava a coleção, quem não entrou e pedido de fora não recebem endereço", async () => {
    quem.perfil = "comercial";
    expect((await pedir()).status).toBe(403);
    quem.perfil = null;
    expect((await pedir()).status).toBe(401);
    quem.perfil = "socios";
    expect((await POST(req("POST", { pasta: "contrato", tipo: "pdf", tamanho: 9 }, "cross-site"))).status).toBe(403);
    expect(pedidos).toEqual([]);
  });
  it("pasta, tipo ou tamanho inventado é recusado", async () => {
    for (const x of [{ pasta: "segredo" }, { pasta: "constructor" }, { tipo: "html" }, { tipo: "toString" }, { tamanho: 0 }, { tamanho: "9" }, { tamanho: 1.5 }])
      expect((await pedir(x)).status, JSON.stringify(x)).toBe(400);
    expect((await POST(req("POST", "não é json"))).status).toBe(400);
    expect((await POST(req("POST", "null"))).status).toBe(400);
    expect(pedidos).toEqual([]);
  });
});

describe("arquivo grande: conferência do que chegou", () => {
  const C = "contratos/abcdef12345678.pdf";
  const conferir = (chave: unknown = `nuvem:${C}`) => PATCH(req("PATCH", { chave }));
  it("PDF de verdade fica guardado", async () => {
    guardados.set(C, pdf(9 * MB));
    const r = await conferir();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ chave: `nuvem:${C}` });
    expect(guardados.has(C)).toBe(true);
  });
  it("página, ou outro tipo com nome de PDF, sai do bucket na hora", async () => {
    for (const conteudo of ["<html><script>alert(1)</script>", "GIF89a"]) {
      guardados.set(C, new TextEncoder().encode(conteudo));
      expect((await conferir()).status).toBe(415);
      expect(guardados.has(C)).toBe(false);
    }
  });
  it("acima de 15 MB sai do bucket mesmo que o endereço tenha sido pedido para menos", async () => {
    guardados.set(C, pdf(15 * MB + 1));
    expect((await conferir()).status).toBe(413);
    expect(guardados.has(C)).toBe(false);
  });
  it("o que não chegou não vira arquivo, e caminho inventado ou sem permissão não é tocado", async () => {
    expect((await conferir()).status).toBe(502);
    expect((await conferir("nuvem:../../segredo.pdf")).status).toBe(400);
    expect((await conferir(7)).status).toBe(400);
    quem.perfil = "comercial";
    guardados.set(C, new TextEncoder().encode("<html>"));
    expect((await conferir()).status).toBe(403);
    expect(guardados.has(C)).toBe(true);
  });
});

describe("arquivo grande: volta inteiro", () => {
  const baixar = (c: string) => GET(new Request(`https://p.com/api/arquivos?k=${encodeURIComponent(`nuvem:${c}`)}`));
  it("sai em partes, com o tipo conferido e sem perder um byte", async () => {
    const original = pdf(9 * MB);
    guardados.set("contratos/abcdef12345678.pdf", original);
    const r = await baixar("contratos/abcdef12345678.pdf");
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(original))).toBe(true);
  });
  it("arquivo menor que o começo lido, e conteúdo que não é do tipo, também voltam certos", async () => {
    guardados.set("contratos/abcdef12345679.pdf", new TextEncoder().encode("<html>oi"));
    const r = await baixar("contratos/abcdef12345679.pdf");
    expect(r.headers.get("content-type")).toBe("application/octet-stream");
    expect(await r.text()).toBe("<html>oi");
    expect((await baixar("contratos/abcdef12345670.pdf")).status).toBe(404);
  });
});
