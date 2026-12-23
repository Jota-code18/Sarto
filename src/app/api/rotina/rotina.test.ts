import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { novoDespejo } from "@/lib/despejo";
import { REGRAS } from "@/lib/regras";
import type { Op } from "@/lib/sincronia";
import type { Boleto, Cobranca, Contrato, Despejo, Regras } from "@/lib/tipos";

// banco, Sicoob e provedor de e-mail de mentira; nada sai daqui
const { banco, regras, cartas, sicoob } = vi.hoisted(() => ({
  banco: new Map<string, Record<string, unknown>>(),
  regras: { valor: {} as Partial<Regras> },
  cartas: [] as { para: string[]; assunto: string }[],
  sicoob: { ligado: false, conferir: async (b: unknown) => b as Boleto },
}));
vi.mock("@/lib/banco", () => ({
  bancoLigado: () => true,
  lerUm: async (c: string, id: string) => structuredClone(banco.get(`${c}/${id}`) ?? null),
  lerColecao: async (c: string, campo?: string, valor?: string) =>
    [...banco].flatMap(([k, v]) => (k.startsWith(`${c}/`) && (!campo || v[campo] === valor) ? [structuredClone(v)] : [])),
  lerRegras: async () => ({ ...REGRAS, ...regras.valor }),
  gravar: async (ops: Op[]) => {
    for (const o of ops) if (o.op === "salvar") banco.set(`${o.colecao}/${o.id}`, structuredClone(o.dados));
  },
  inserirNovos: async (itens: { colecao: string; id: string; dados: Record<string, unknown> }[]) =>
    itens.flatMap((i) => {
      if (banco.has(`${i.colecao}/${i.id}`)) return [];
      banco.set(`${i.colecao}/${i.id}`, structuredClone(i.dados));
      return [i.id];
    }),
  emailEvento: async (id: string, situacao: string) => {
    const e = banco.get(`emails/${id}`);
    if (e) banco.set(`emails/${id}`, { ...e, situacao });
  },
  registrarAtividades: async () => undefined,
}));
vi.mock("@/lib/sicoob", () => ({ sicoobLigado: () => sicoob.ligado, ambienteSicoob: () => "producao" }));
vi.mock("../boletos/servico", () => ({ conferir: (b: unknown) => sicoob.conferir(b) }));

import { GET } from "./route";

const contrato = {
  id: "k",
  codigo: "L1",
  imovel: "Ap 1",
  proprietario: { nome: "Dono", doc: "", tel: "", email: "", pix: "" },
  inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "lia@exemplo.com" },
  aluguel: 2000,
  condominio: 0,
  iptuMensal: 0,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-01-20",
  fim: "2028-07-20",
  multaPct: 10,
  jurosMes: 1,
  status: "ativo",
  checklist: {},
} as unknown as Contrato;
const fatura = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c",
  contratoId: "k",
  comp: "2026-05",
  vencimento: "2026-05-10",
  aluguel: 2000,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  avisos: [],
  ...p,
});
const guarda = (c: string, x: { id: string }) => banco.set(`${c}/${x.id}`, structuredClone(x) as unknown as Record<string, unknown>);
const rodar = async (segredo = "segredo-da-rotina") => GET(new Request("http://painel.test/api/rotina", { headers: { authorization: `Bearer ${segredo}` } }));
const dia = (d: string) => vi.setSystemTime(new Date(`${d}T08:00:00-03:00`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  dia("2026-05-09");
  vi.stubEnv("CRON_SECRET", "segredo-da-rotina");
  vi.stubEnv("RESEND_API_KEY", "chave-de-teste");
  vi.stubEnv("EMAIL_REMETENTE", "Sarto <aluguel@exemplo.com>");
  vi.stubEnv("RESEND_BASE", "https://correio.test");
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const m = JSON.parse(String(init.body));
    cartas.push({ para: m.to, assunto: m.subject });
    return Response.json({ id: "p1" });
  });
  banco.clear();
  cartas.length = 0;
  regras.valor = {};
  sicoob.ligado = false;
  guarda("contratos", contrato);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("rotina diária", () => {
  it("só abre com o segredo", async () => {
    expect((await rodar("outro")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await rodar("")).status).toBe(503);
  });
  it("desligada em Configurações, não gera fatura nem manda e-mail", async () => {
    guarda("cobrancas", fatura());
    expect(await (await rodar()).json()).toEqual({ faturas: 0, boletosPagos: 0, emails: 0, falhas: 0 });
    expect(cartas).toEqual([]);
  });
  it("gera a fatura no prazo uma vez só, e a cancelada não volta", async () => {
    regras.valor = { faturaAuto: true };
    dia("2026-05-30");
    expect((await (await rodar()).json()).faturas).toBe(0);
    // 10 dias antes de 10/06
    dia("2026-05-31");
    expect((await (await rodar()).json()).faturas).toBe(1);
    expect((await (await rodar()).json()).faturas).toBe(0);
    const [id, f] = [...banco].find(([x]) => x.startsWith("cobrancas/")) ?? [];
    expect(f).toMatchObject({ comp: "2026-06", vencimento: "2026-06-10" });
    banco.set(String(id), { ...f, cancelada: { em: "", por: "", motivo: "" } });
    expect((await (await rodar()).json()).faturas).toBe(0);
  });
  it("manda o aviso do dia uma vez só; o que não saiu é tentado de novo", async () => {
    regras.valor = { emailAuto: true };
    guarda("cobrancas", fatura());
    expect((await (await rodar()).json()).emails).toBe(1);
    expect((await (await rodar()).json()).emails).toBe(0);
    expect(cartas).toEqual([{ para: ["lia@exemplo.com"], assunto: "Aluguel de maio de 2026: Ap 1, vence em 10/05/2026" }]);
    const [id, e] = [...banco].find(([x]) => x.startsWith("emails/")) ?? [];
    banco.set(String(id), { ...e, situacao: "falhou" });
    expect((await (await rodar()).json()).emails).toBe(1);
  });
  it("com ação de despejo aberta, o contrato não recebe cobrança automática; encerrado o caso, volta", async () => {
    regras.valor = { emailAuto: true };
    guarda("cobrancas", fatura());
    guarda("despejos", novoDespejo("d1", "k", "2026-05-01"));
    expect((await (await rodar()).json()).emails).toBe(0);
    expect(cartas).toEqual([]);
    guarda("despejos", { ...novoDespejo("d1", "k", "2026-05-01"), fim: { em: "2026-05-08", como: "pagou" } } as Despejo);
    expect((await (await rodar()).json()).emails).toBe(1);
  });
  it("confere o boleto antes de cobrar: pago não recebe aviso, e sem resposta do banco também não", async () => {
    regras.valor = { emailAuto: true };
    guarda("cobrancas", fatura());
    guarda("boletos", { id: "b", cobrancaId: "c", situacao: "aberto", ambiente: "producao" } as Boleto);
    sicoob.ligado = true;
    sicoob.conferir = async () => {
      throw new Error("fora do ar");
    };
    expect(await (await rodar()).json()).toMatchObject({ emails: 0, falhas: 1 });
    sicoob.conferir = async (b) => {
      guarda("cobrancas", fatura({ pagoEm: "2026-05-08", valorPago: 2000 }));
      return { ...(b as Boleto), situacao: "pago" };
    };
    expect(await (await rodar()).json()).toMatchObject({ boletosPagos: 1, emails: 0 });
    expect(cartas).toEqual([]);
  });
});
