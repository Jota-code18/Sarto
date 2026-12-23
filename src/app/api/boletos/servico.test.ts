import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGRAS } from "@/lib/regras";
import type { Op } from "@/lib/sincronia";
import type { Boleto, Cobranca, Contrato, Repasse } from "@/lib/tipos";

// banco de mentira na memória; o Sicoob é um fetch de mentira, no ambiente de teste do banco
const { banco } = vi.hoisted(() => ({ banco: new Map<string, Record<string, unknown>>() }));
vi.mock("@/lib/banco", () => {
  const da = (c: string) => [...banco].filter(([k]) => k.startsWith(`${c}/`)).map(([, v]) => structuredClone(v));
  return {
    lerUm: async (c: string, id: string) => structuredClone(banco.get(`${c}/${id}`) ?? null),
    lerColecao: async (c: string, campo?: string, valor?: string) => da(c).filter((x) => !campo || x[campo] === valor),
    lerRegras: async () => REGRAS,
    gravar: async (ops: Op[]) => {
      for (const o of ops) if (o.op === "salvar") banco.set(`${o.colecao}/${o.id}`, structuredClone(o.dados));
    },
    inserirNovos: async (itens: { colecao: string; id: string; dados: Record<string, unknown> }[]) =>
      itens.flatMap((i) => {
        if (banco.has(`${i.colecao}/${i.id}`)) return [];
        banco.set(`${i.colecao}/${i.id}`, structuredClone(i.dados));
        return [i.id];
      }),
    trocarSeIgual: async (c: string, id: string, campo: string, valor: string, dados: Record<string, unknown>) => {
      if (banco.get(`${c}/${id}`)?.[campo] !== valor) return false;
      banco.set(`${c}/${id}`, structuredClone(dados));
      return true;
    },
    registrarAtividades: async () => undefined,
  };
});

import { baixar, conferir, emitir } from "./servico";

const contrato = {
  id: "k",
  codigo: "L1",
  imovel: "Ap 1",
  endereco: "Rua de Teste, 1",
  bairro: "Centro",
  cep: "75000000",
  cidade: "Anápolis",
  uf: "GO",
  proprietario: { nome: "Dono", doc: "", tel: "", email: "", pix: "dono@pix" },
  inquilino: { nome: "Inquilino", doc: "52998224725", tel: "", email: "" },
  aluguel: 2000,
  condominio: 0,
  iptuMensal: 0,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-01-20",
  fim: "2028-07-20",
  imoveisDoDono: 1,
  multaPct: 10,
  jurosMes: 1,
  status: "ativo",
  checklist: {},
} as unknown as Contrato;
const fatura: Cobranca = { id: "c", contratoId: "k", comp: "2026-05", vencimento: "2026-05-10", aluguel: 2000, encargos: 0, extra: 0, extraMotivo: "", avisos: [] };
const guarda = (c: string, x: { id: string }) => banco.set(`${c}/${x.id}`, structuredClone(x) as unknown as Record<string, unknown>);
const boleto = () => banco.get("boletos/bol-c-1") as unknown as Boleto;

/** respostas do banco, por método e trecho do caminho */
let respostas: Record<string, () => { status: number; corpo?: unknown } | Promise<never>>;
let pedidos: { rota: string; corpo?: Record<string, unknown> }[];
const vezes = (r: string) => pedidos.filter((p) => p.rota.startsWith(r)).length;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-05-02T12:00:00-03:00"), toFake: ["Date"] });
  vi.stubEnv("SICOOB_CLIENT_ID", "app-de-teste");
  vi.stubEnv("SICOOB_NUMERO_CLIENTE", "7");
  vi.stubEnv("SICOOB_CONTA", "99-1");
  vi.stubEnv("SICOOB_TOKEN_TESTE", "token-de-teste");
  vi.stubEnv("SICOOB_BASE", "https://banco.test");
  vi.stubEnv("SICOOB_AMBIENTE", "");
  banco.clear();
  pedidos = [];
  guarda("contratos", contrato);
  guarda("cobrancas", fatura);
  respostas = {
    "POST /boletos": () => ({ status: 200, corpo: { resultado: { nossoNumero: 123, linhaDigitavel: "756", qrCode: "pix-copia-e-cola" } } }),
    "GET /boletos": () => ({ status: 200, corpo: { resultado: { nossoNumero: 123, situacaoBoleto: "Em Aberto" } } }),
    "GET /pagadores/52998224725/boletos": () => ({ status: 204 }),
    "POST /boletos/123/baixar": () => ({ status: 204 }),
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const rota = `${init.method} ${new URL(url).pathname}`;
    pedidos.push({ rota, corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    const r = await respostas[rota]();
    return new Response(r.corpo ? JSON.stringify(r.corpo) : null, { status: r.status });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const semResposta = () => Promise.reject(new Error("tempo esgotado"));

describe("emitir boleto", () => {
  it("emite com o valor da fatura e, repetido, devolve o mesmo", async () => {
    const b = await emitir("c", "V");
    expect(b).toMatchObject({ situacao: "aberto", nossoNumero: "123", pix: "pix-copia-e-cola", valor: 2000, vencimento: "2026-05-10", ambiente: "teste" });
    expect(await emitir("c", "V")).toEqual(b);
    expect(vezes("POST /boletos")).toBe(1);
  });
  it("dois pedidos ao mesmo tempo: um boleto só", async () => {
    const r = await Promise.allSettled([emitir("c", "V"), emitir("c", "G")]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(vezes("POST /boletos")).toBe(1);
  });
  it("sem resposta do banco: espera, confere se entrou e não emite de novo", async () => {
    respostas["POST /boletos"] = semResposta;
    await expect(emitir("c", "V")).rejects.toThrow("O Sicoob não respondeu");
    expect(boleto().situacao).toBe("enviando");
    await expect(emitir("c", "V")).rejects.toThrow(/2 minutos/);
    vi.setSystemTime(new Date("2026-05-02T12:03:00-03:00"));
    const { seuNumero } = await import("@/lib/sicoob");
    respostas["GET /pagadores/52998224725/boletos"] = () => ({ status: 200, corpo: { resultado: [{ seuNumero: seuNumero("bol-c-1"), nossoNumero: 123, linhaDigitavel: "756" }] } });
    expect(await emitir("c", "V")).toMatchObject({ situacao: "aberto", nossoNumero: "123" });
    expect(vezes("POST /boletos")).toBe(1);
  });
  it("não entrou da primeira vez: dois cliques depois da espera mandam um só", async () => {
    respostas["POST /boletos"] = semResposta;
    await expect(emitir("c", "V")).rejects.toThrow();
    vi.setSystemTime(new Date("2026-05-02T12:03:00-03:00"));
    respostas["POST /boletos"] = () => ({ status: 200, corpo: { resultado: { nossoNumero: 123 } } });
    const r = await Promise.allSettled([emitir("c", "V"), emitir("c", "G")]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(vezes("POST /boletos")).toBe(2);
    expect(boleto().situacao).toBe("aberto");
  });
  it("sem conseguir conferir o envio anterior, não emite outro", async () => {
    respostas["POST /boletos"] = semResposta;
    await expect(emitir("c", "V")).rejects.toThrow();
    vi.setSystemTime(new Date("2026-05-02T12:03:00-03:00"));
    respostas["GET /pagadores/52998224725/boletos"] = () => ({ status: 400 });
    await expect(emitir("c", "V")).rejects.toThrow(/conferir/);
    expect(vezes("POST /boletos")).toBe(1);
  });
  it("o banco recusou: fica o motivo no histórico, e dá para tentar outro", async () => {
    respostas["POST /boletos"] = () => ({ status: 400, corpo: { mensagens: [{ mensagem: "CEP inválido" }] } });
    await expect(emitir("c", "V")).rejects.toThrow("O Sicoob recusou: CEP inválido");
    expect(boleto()).toMatchObject({ situacao: "recusado", erro: "CEP inválido" });
    respostas["POST /boletos"] = () => ({ status: 200, corpo: { resultado: { nossoNumero: 124 } } });
    expect((await emitir("c", "V")).id).toBe("bol-c-2");
  });
  it("a fatura mudou de valor: pede a baixa do boleto antigo antes de outro", async () => {
    await emitir("c", "V");
    guarda("cobrancas", { ...fatura, extra: 50 } as Cobranca);
    await expect(emitir("c", "V")).rejects.toThrow(/outro valor/);
  });
});

describe("baixa automática", () => {
  const pago = () => {
    respostas["GET /boletos"] = () => ({
      status: 200,
      corpo: { resultado: { nossoNumero: 123, situacaoBoleto: "Liquidado", listaHistorico: [{ dataHistorico: "2026-05-08", descricaoHistorico: "Liquidação R$ 2.000,00" }] } },
    });
  };
  it("boleto de teste pago não mexe na fatura", async () => {
    const b = await emitir("c", "V");
    pago();
    expect(await conferir(b, "Sicoob")).toMatchObject({ situacao: "pago", pagoEm: "2026-05-08", valorPago: 2000 });
    expect(banco.get("cobrancas/c")).not.toHaveProperty("pagoEm");
    expect([...banco.keys()].filter((k) => k.startsWith("repasses/"))).toEqual([]);
  });
  it("boleto de um ambiente não é conferido no outro", async () => {
    const b = { ...(await emitir("c", "V")), ambiente: "producao" as const };
    await expect(conferir(b, "Sicoob")).rejects.toThrow(/ambiente de teste/);
  });
  it("baixar confere antes: se já foi pago, não tira de circulação", async () => {
    const b = await emitir("c", "V");
    pago();
    expect((await baixar(b, "V", "cancelada")).situacao).toBe("pago");
    expect(vezes("POST /boletos/123/baixar")).toBe(0);
  });
  it("baixar em aberto tira do banco e registra o motivo", async () => {
    const b = await emitir("c", "V");
    const r = await baixar(b, "V", "pago por outro meio");
    expect(r.situacao).toBe("baixado");
    expect(r.historico.at(-1)?.texto).toBe("Baixado por V: pago por outro meio");
    // já baixado: repetir não chama o banco
    await baixar(r, "V", "");
    expect(vezes("POST /boletos/123/baixar")).toBe(1);
  });
});

describe("baixa automática no ambiente de verdade", () => {
  it("dá baixa na fatura e calcula o repasse uma vez só; pago duas vezes vira aviso", async () => {
    vi.resetModules();
    vi.doMock("@/lib/sicoob", () => ({
      ambienteSicoob: () => "producao",
      RecusaSicoob: class extends Error {},
      consultarBoleto: async () => ({
        nossoNumero: "123",
        linha: "",
        pix: "",
        situacaoBoleto: "Liquidado",
        listaHistorico: [{ dataHistorico: "2026-05-08", descricaoHistorico: "Liquidação R$ 2.000,00" }],
      }),
    }));
    const s = await import("./servico");
    const b = {
      id: "b1",
      cobrancaId: "c",
      contratoId: "k",
      comp: "2026-05",
      ambiente: "producao",
      situacao: "aberto",
      valor: 2000,
      valorFatura: 2000,
      vencimento: "2026-05-10",
      multaPct: 10,
      jurosMes: 1,
      nossoNumero: "123",
      em: "1",
      por: "V",
      historico: [],
    } as Boleto;
    expect(await s.conferir(b, "Sicoob")).toMatchObject({ situacao: "pago" });
    expect(banco.get("cobrancas/c")).toMatchObject({ pagoEm: "2026-05-08", valorPago: 2000 });
    const reps = () => [...banco].filter(([k]) => k.startsWith("repasses/")).map(([, v]) => v as unknown as Repasse);
    expect(reps()).toHaveLength(1);
    expect(reps()[0]).toMatchObject({ liquido: 1800, status: "calculado" });
    // a gravação do boleto falhou no fim e a rotina repetiu: nada dobra
    expect(await s.conferir(b, "Sicoob")).not.toHaveProperty("erro");
    expect(reps()).toHaveLength(1);
    // alguém já tinha dado baixa à mão com outra data: não mexe e pede conferência
    banco.set("cobrancas/c", { ...(fatura as unknown as Record<string, unknown>), pagoEm: "2026-05-05", valorPago: 2000 });
    expect((await s.conferir(b, "Sicoob")).erro).toMatch(/paga duas vezes/);
    expect(banco.get("cobrancas/c")).toMatchObject({ pagoEm: "2026-05-05" });
    banco.set("cobrancas/c", { ...(fatura as unknown as Record<string, unknown>), cancelada: { em: "", por: "", motivo: "" } });
    expect((await s.conferir(b, "Sicoob")).erro).toMatch(/cancelada/);
    vi.doUnmock("@/lib/sicoob");
  });
});
