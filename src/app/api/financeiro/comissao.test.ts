import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hoje } from "@/lib/datas";
import { titulosDaComissao } from "@/lib/fin/comissao";
import { CONTAS } from "@/lib/fin/exemplo.fixture";
import type { Livro } from "@/lib/fin/painel";
import type { Evento, Titulo } from "@/lib/fin/tipos";
import type { Empreendimento, Perfil, ReservaLancamento } from "@/lib/tipos";

// banco de mentira; empreendimento, pessoas e valores inventados
const { registros, livro, quem, falha } = vi.hoisted(() => ({
  registros: new Map<string, unknown>(),
  livro: { titulos: [] as unknown[], eventos: [] as unknown[] },
  quem: { perfil: "socios", acessos: [] as string[] },
  falha: { gravar: null as (() => void) | null },
}));
const titulos = () => livro.titulos as Titulo[];
const muda = (id: string, x: Partial<Titulo>) => {
  livro.titulos = titulos().map((t) => (t.id === id ? { ...t, ...x } : t));
};
vi.mock("@/lib/banco", () => ({
  bancoLigado: () => true,
  lerRegistros: async (filtro: string) => {
    const f = Object.fromEntries(new URLSearchParams(filtro.slice(1)));
    const dados = registros.get(`${f.colecao.slice(3)}/${f.id.slice(3)}`);
    return dados ? [{ dados }] : [];
  },
  lerLivro: async (): Promise<Livro> => ({ contas: CONTAS, titulos: titulos(), eventos: livro.eventos as Evento[], compromissos: [] }),
  lerComissoes: async () => titulos().filter((t) => t.origem),
  garantirContas: async () => undefined,
  registrarAtividades: async () => undefined,
  gravarTitulos: async (ts: Titulo[]) => {
    falha.gravar?.();
    livro.titulos = [...titulos(), ...ts];
  },
  cancelarComissoes: async (ids: string[]) => {
    const abertas = titulos().filter((t) => ids.includes(t.id) && t.situacao === "aberto");
    for (const c of abertas) for (const t of titulos()) if (t.id === c.id || (t.origem?.id === c.id && t.situacao === "aberto")) muda(t.id, { situacao: "cancelado" });
    return abertas.length;
  },
  vencerRepasses: async (id: string, dia: string) => {
    for (const t of titulos()) if (t.origem?.id === id && t.situacao === "aberto") muda(t.id, { vencimento: dia });
  },
  aprovarTitulo: async (id: string, por: string) => {
    muda(id, { aprovado: { em: "2027-01-10T12:00:00.000Z", por } });
    return true;
  },
  lancar: async (e: Evento) => {
    livro.eventos = [...livro.eventos, e];
    if (e.tituloId) muda(e.tituloId, { situacao: e.tipo === "estorno" ? "aberto" : "quitado" });
    return e.id;
  },
}));
vi.mock("../quem", async () => {
  const { posso } = await import("@/lib/permissao");
  return {
    quemPede: async () => ({ login: true, eu: { nome: "Pessoa Teste" }, quem: { ...quem } }),
    pode: (p: { quem: { perfil: Perfil; acessos: string[] } }, c: string, g: boolean) => posso(p.quem, c, g),
    naoEntrou: () => Response.json({}, { status: 401 }),
    semPermissao: () => Response.json({ erro: "Sem permissão" }, { status: 403 }),
  };
});

import { GET } from "./comissao/route";
import { POST } from "./route";

const emp = { id: "e1", nome: "Torre Teste", incorporadora: "Construtora Teste", obs: "", criadoEm: "2026-12-01" } as Empreendimento;
const reserva = {
  id: "r1",
  empreendimento: "e1",
  unidade: "702",
  cliente: "Ana Exemplo Teste",
  colunas: ["Valor final"],
  valores: [200000],
  confirmada: { em: "2026-12-01T12:00:00.000Z", por: "Igor" },
  promessaEm: "2026-12-10",
  corretorId: "c1",
} as unknown as ReservaLancamento;
const corretor = { id: "c1", nome: "Corretora Teste" };
const PEDIDO = "00000000-0000-4000-8000-000000000001";

const pedir = async (corpo: unknown) => {
  const r = await POST(new Request("https://painel.test/api/financeiro", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify(corpo) }));
  return { status: r.status, ...((await r.json()) as { erro?: string; total?: number; canceladas?: number }) };
};
const lancar = (x: object = {}) => pedir({ acao: "comissao", reservaId: "r1", vezes: 2, primeiro: "2027-01-10", ...x });
const baixar = (id: string, x: object = {}) => pedir({ acao: "pagar", id, contaId: "banco:a", data: hoje(), pedido: PEDIDO, ...x });
const sou = (perfil: Perfil, ...acessos: string[]) => Object.assign(quem, { perfil, acessos });

beforeEach(() => {
  registros.clear();
  livro.titulos = [];
  livro.eventos = [];
  falha.gravar = null;
  sou("socios");
  registros.set("empreendimentos/e1", emp);
  registros.set("reservas/r1", reserva);
  registros.set("corretores/c1", { ...corretor, email: "corretora@exemplo.com" });
});

describe("lançar a comissão", () => {
  it("calcula com o que está no banco: valor e nomes do navegador não valem nada", async () => {
    expect(await lancar({ valor: 1, total: 1, corretor: "Outro", pct: 99 })).toEqual({ status: 200, total: 1000000 });
    expect(titulos().map((t) => [t.id, t.valor])).toEqual([
      ["com:r1:1:1", 500000],
      ["com:r1:1:1:corretor", 300000],
      ["com:r1:1:1:gestor", 50000],
      ["com:r1:1:2", 500000],
      ["com:r1:1:2:corretor", 300000],
      ["com:r1:1:2:gestor", 50000],
    ]);
  });
  it("uma vez só, mesmo com dois envios juntos", async () => {
    await lancar();
    expect(await lancar()).toMatchObject({ status: 409, erro: "A comissão desta reserva já está no financeiro." });
    expect(titulos()).toHaveLength(6);
    // o outro envio gravou entre a leitura e a gravação deste: o banco recusa, e a resposta diz o que houve
    livro.titulos = [];
    falha.gravar = () => {
      livro.titulos = titulosDaComissao({ reserva, empreendimento: emp, corretor }, 2, "2027-01-10", []);
      throw new Error("banco respondeu 409");
    };
    expect(await lancar()).toMatchObject({ status: 409, erro: "A comissão desta reserva já está no financeiro." });
    // banco fora do ar: erro genérico, sem o detalhe de dentro
    livro.titulos = [];
    falha.gravar = () => {
      throw new Error("banco respondeu 500");
    };
    expect(await lancar()).toEqual({ status: 502, erro: "Não consegui gravar no financeiro" });
  });
  it("recusa sem promessa, sem corretor, reserva que não existe e pedido torto", async () => {
    registros.set("reservas/r1", { ...reserva, promessaEm: undefined });
    expect(await lancar()).toMatchObject({ status: 409, erro: expect.stringMatching(/promessa/) });
    registros.set("reservas/r1", { ...reserva, corretorId: "sumiu" });
    expect(await lancar()).toMatchObject({ status: 409, erro: expect.stringMatching(/corretor/) });
    expect(await lancar({ reservaId: "r9" })).toMatchObject({ status: 404 });
    for (const x of [{ reservaId: "r1&id=neq.x" }, { reservaId: 1 }, { vezes: 0 }, { vezes: 61 }, { vezes: 1.5 }, { vezes: "2" }, { primeiro: "2027-02-30" }, { primeiro: "" }])
      expect((await lancar(x)).status, JSON.stringify(x)).toBe(400);
    expect(titulos()).toEqual([]);
  });
  it("lança quem cuida das vendas e tem o acesso de financeiro; cancela só quem aprova", async () => {
    for (const [perfil, acessos] of [
      ["comercial", []],
      ["corretor", ["financeiro"]],
      ["locacao", ["financeiro"]],
      ["juridico", ["financeiro"]],
      ["administrativo", []],
    ] as [Perfil, string[]][]) {
      sou(perfil, ...acessos);
      expect((await lancar()).status, perfil).toBe(403);
      expect((await GET()).status, perfil).toBe(403);
    }
    sou("comercial", "financeiro");
    expect((await lancar()).status).toBe(200);
    expect(await pedir({ acao: "cancelarComissao", reservaId: "r1" })).toMatchObject({ status: 403 });
    expect((await (await GET()).json()).podeCancelar).toBe(false);
  });
});

describe("receber e repassar", () => {
  it("o repasse só se aprova e se paga depois que a parcela entra, e vence nesse dia", async () => {
    await lancar();
    const doCorretor = "com:r1:1:2:corretor";
    muda(doCorretor, { aprovado: { em: "2027-01-01T12:00:00.000Z", por: "S" } });
    expect(await pedir({ acao: "aprovar", id: doCorretor })).toMatchObject({ status: 409, erro: expect.stringMatching(/espera a comissão/) });
    expect(await baixar(doCorretor)).toMatchObject({ status: 409, erro: expect.stringMatching(/espera a comissão/) });
    expect((await baixar("com:r1:1:2")).status).toBe(200);
    expect(titulos().find((t) => t.id === doCorretor)?.vencimento).toBe(hoje());
    // a outra parcela não anda junto
    expect(titulos().find((t) => t.id === "com:r1:1:1:corretor")?.vencimento).toBe("2027-01-10");
    muda(doCorretor, { aprovado: undefined });
    expect((await pedir({ acao: "aprovar", id: doCorretor })).status).toBe(200);
    expect((await baixar(doCorretor)).status).toBe(200);
  });
  it("não estorna o recebimento com o repasse já pago", async () => {
    await lancar();
    await baixar("com:r1:1:1");
    const recebimento = (livro.eventos as Evento[])[0].id;
    muda("com:r1:1:1:corretor", { situacao: "quitado" });
    expect(await pedir({ acao: "estornar", eventoId: recebimento })).toMatchObject({ status: 409, erro: expect.stringMatching(/Estorne o repasse antes/) });
    muda("com:r1:1:1:corretor", { situacao: "aberto" });
    expect((await pedir({ acao: "estornar", eventoId: recebimento })).status).toBe(200);
    expect((await pedir({ acao: "aprovar", id: "com:r1:1:1:corretor" })).status).toBe(409);
  });
  it("cancelar leva o que falta receber com os repasses, e o que entrou fica", async () => {
    await lancar({ vezes: 3 });
    await baixar("com:r1:1:1");
    // pela tela do mês, uma parcela
    expect((await pedir({ acao: "cancelar", id: "com:r1:1:2" })).status).toBe(200);
    expect(
      titulos()
        .filter((t) => t.situacao === "cancelado")
        .map((t) => t.id),
    ).toEqual(["com:r1:1:2", "com:r1:1:2:corretor", "com:r1:1:2:gestor"]);
    // pela reserva, tudo o que falta
    expect(await pedir({ acao: "cancelarComissao", reservaId: "r1" })).toEqual({ status: 200, canceladas: 1 });
    expect(await pedir({ acao: "cancelarComissao", reservaId: "r1" })).toMatchObject({ status: 409 });
    expect(await (await GET()).json()).toEqual({
      podeCancelar: true,
      reservas: {
        r1: [
          {
            vencimento: "2027-01-10",
            valor: 333334,
            recebida: true,
            repasses: [
              { papel: "corretor", nome: "Corretora Teste", valor: 200000, pago: false },
              { papel: "gestor", nome: "Igor", valor: 33334, pago: false },
            ],
          },
        ],
      },
    });
  });
});

describe("o dia do lançamento", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  it("depois das 21h ainda é hoje no Brasil: na virada do ano, o estorno não vai para janeiro", async () => {
    await lancar();
    expect(await baixar("com:r1:1:1")).toMatchObject({ status: 200 });
    const baixa = (livro.eventos as Evento[])[0];
    // o servidor da Vercel roda em UTC, onde já é 1º de janeiro
    vi.stubEnv("TZ", "UTC");
    vi.useFakeTimers({ now: new Date("2026-12-31T22:30:00-03:00"), toFake: ["Date"] });
    expect(await pedir({ acao: "estornar", eventoId: baixa.id })).toMatchObject({ status: 200 });
    expect((livro.eventos as Evento[]).at(-1)).toMatchObject({ estorna: baixa.id, data: "2026-12-31" });
  });
});
