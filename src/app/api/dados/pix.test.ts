import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Op } from "@/lib/sincronia";
import type { Contrato, Perfil } from "@/lib/tipos";

// banco de mentira; pessoas e chaves inventadas
const { banco, selo } = vi.hoisted(() => ({ banco: new Map<string, Record<string, unknown>>(), selo: { valor: "" } }));
vi.mock("@/lib/banco", () => ({
  bancoLigado: () => true,
  lerRegistros: async (filtro: string) => {
    const f = Object.fromEntries(new URLSearchParams(filtro.slice(1)));
    const ids = [...f.id.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    return ids.flatMap((id) => {
      const dados = banco.get(`${f.colecao.slice(3)}/${id}`);
      return dados ? [{ colecao: f.colecao.slice(3), id, dados }] : [];
    });
  },
  gravar: async (ops: Op[]) => {
    for (const o of ops) if (o.op === "salvar") banco.set(`${o.colecao}/${o.id}`, o.dados);
  },
  registrarAtividades: async () => undefined,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (selo.valor ? { value: selo.valor } : undefined) }) }));
vi.mock("../quem", async () => {
  const { posso } = await import("@/lib/permissao");
  return {
    quemPede: async () => ({ login: true, eu: { id: "u1", nome: "Verônica Teste" }, quem: { perfil: "locacao", acessos: [] } }),
    pode: (p: { quem: { perfil: Perfil; acessos: string[] } }, c: string, g: boolean) => posso(p.quem, c, g),
    naoEntrou: () => Response.json({}, { status: 401 }),
    semPermissao: () => Response.json({}, { status: 403 }),
  };
});

import { fazerSelo } from "@/lib/confirmacao";
import { POST } from "./route";

const contrato = (pix: string, mais: object = {}) =>
  ({ id: "k1", imovel: "Ap 1", proprietario: { nome: "Ana Teste", doc: "", tel: "", email: "", pix }, ...mais }) as unknown as Contrato;
const mandar = async (...cs: object[]) => {
  const ops = cs.map((dados) => ({ op: "salvar", colecao: "contratos", id: (dados as { id: string }).id, dados }));
  const r = await POST(
    new Request("http://painel.test/api/dados", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify({ quem: "x", ops, atividades: [] }) }),
  );
  return r.json();
};
const guardado = (id = "k1") => banco.get(`contratos/${id}`) as unknown as Contrato;

beforeEach(() => {
  banco.clear();
  selo.valor = "";
  banco.set("contratos/k1", contrato("ana@pix") as unknown as Record<string, unknown>);
});

describe("mudar o Pix do repasse pede a senha de novo", () => {
  it("sem a senha, a chave não muda e a tela fica sabendo; o resto do pacote entra", async () => {
    expect(await mandar(contrato("golpe@pix"), { ...contrato("bia@pix"), id: "k2" })).toMatchObject({ ok: true, confirmar: 1 });
    expect(guardado().proprietario.pix).toBe("ana@pix");
    expect(guardado("k2").proprietario.pix).toBe("bia@pix");
  });
  it("com a senha confirmada, muda e o servidor anota quem mudou", async () => {
    selo.valor = fazerSelo("u1");
    expect(await mandar(contrato("nova@pix"))).toEqual({ ok: true, recusadas: 0 });
    expect(guardado().pixMudou).toMatchObject({ por: "Verônica Teste" });
    // a confirmação de outra conta não serve
    selo.valor = fazerSelo("u2");
    expect(await mandar(contrato("golpe@pix"))).toMatchObject({ confirmar: 1 });
  });
  it("a conta no banco segue a mesma regra: trocar, inativar ou pôr outra na frente pede a senha", async () => {
    const conta = (n: string, mais: object = {}) => ({ id: `b${n}`, tipo: "corrente", banco: "756", agencia: "1234", conta: n, pixTipo: "", pix: "", ...mais });
    const com = (...contas: object[]) => contrato("", { proprietario: { nome: "Ana Teste", doc: "", tel: "", email: "", contas } });
    banco.set("contratos/k1", com(conta("111")) as unknown as Record<string, unknown>);
    for (const golpe of [
      com(conta("999")),
      com(conta("999"), conta("111")),
      com(conta("111", { inativa: true }), conta("999")),
      com(conta("111", { pixTipo: "email", pix: "golpe@exemplo.com" })),
    ])
      expect(await mandar(golpe)).toMatchObject({ confirmar: 1 });
    expect(guardado().proprietario.contas).toMatchObject([{ conta: "111" }]);
    // uma conta a mais, guardada atrás da que recebe, não muda o destino
    expect(await mandar(com(conta("111"), conta("222")))).toEqual({ ok: true, recusadas: 0 });
    selo.valor = fazerSelo("u1");
    expect(await mandar(com(conta("222"), conta("111")))).toEqual({ ok: true, recusadas: 0 });
    expect(guardado().pixMudou).toMatchObject({ por: "Verônica Teste" });
  });
  it("tirar o proprietário e pôr de volta com outra chave não contorna", async () => {
    const { proprietario: _, ...sem } = contrato("");
    expect(await mandar(sem)).toMatchObject({ confirmar: 1 });
    expect(await mandar(contrato(""))).toMatchObject({ confirmar: 1 });
    expect(guardado().proprietario.pix).toBe("ana@pix");
  });
  it("a tela não apaga nem inventa a marca de quem mudou o Pix", async () => {
    await mandar(contrato("ana@pix", { obs: "x", pixMudou: { em: "2026-01-01", por: "Ninguém" } }));
    expect(guardado()).not.toHaveProperty("pixMudou");
    selo.valor = fazerSelo("u1");
    await mandar(contrato("nova@pix"));
    const marca = guardado().pixMudou;
    selo.valor = "";
    await mandar(contrato("nova@pix", { obs: "y" }));
    expect(guardado().pixMudou).toEqual(marca);
  });
  it("mudar outra coisa do contrato não pede senha", async () => {
    expect(await mandar(contrato("ana@pix", { obs: "reajuste em maio" }))).toEqual({ ok: true, recusadas: 0 });
  });
});
