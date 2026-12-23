import { beforeEach, describe, expect, it, vi } from "vitest";
import { hojeNoBrasil } from "@/lib/datas";
import { FONTE, tabelaDoTour, tour } from "@/lib/siteLancamento.fixture";
import type { Perfil } from "@/lib/tipos";

// banco e site de mentira; tudo inventado
const { registros, leituras, quem, banco } = vi.hoisted(() => ({
  registros: new Map<string, Record<string, unknown>>(),
  leituras: new Map<string, unknown>(),
  quem: { perfil: "comercial", acessos: [] as string[], entrou: true },
  banco: { ligado: true },
}));
vi.mock("@/lib/banco", () => ({
  bancoLigado: () => banco.ligado,
  lerRegistros: async (filtro: string) => {
    const f = Object.fromEntries(new URLSearchParams(filtro.slice(1)));
    return [...registros].filter(([id]) => !f.id || f.id === `eq.${id}`).map(([id, dados]) => ({ colecao: "empreendimentos", id, dados }));
  },
  lerLeituras: async (e: string, desde: string) => [...leituras].filter(([k]) => k.startsWith(`${e}/`) && k.slice(e.length + 1) >= desde).map(([, l]) => l),
  guardarLeitura: async (e: string, l: { dia: string }) => void leituras.set(`${e}/${l.dia}`, l),
}));
vi.mock("../quem", async () => {
  const { posso } = await import("@/lib/permissao");
  return {
    quemPede: async () => (quem.entrou ? { login: true, eu: null, quem: { ...quem } } : null),
    pode: (p: { quem: { perfil: Perfil; acessos: string[] } }, c: string, g: boolean) => posso(p.quem, c, g),
    naoEntrou: () => Response.json({ erro: "Entre de novo" }, { status: 401 }),
    semPermissao: () => Response.json({ erro: "Sem permissão" }, { status: 403 }),
  };
});

import { GET as agendada } from "../agendada/lancamentos/route";
import { GET as ritmo } from "./ritmo/route";
import { GET as planta } from "./site/planta/route";
import { GET as site } from "./site/route";
import { GET as situacao } from "./situacao/route";

const WEBP = new Uint8Array([...new TextEncoder().encode("RIFF0000WEBPVP8 "), 1, 2, 3]);
/** o que cada endereço devolve; o que não está aqui não responde */
const internet = new Map<string, BodyInit>();
const pedidos: { url: string; init: RequestInit }[] = [];
const BASE = FONTE.replace("tour.json", "");
let vez = 0;
/** cada teste usa um endereço próprio: as rotas guardam a última leitura por endereço */
const cadastrar = (x: Record<string, unknown> = {}) => {
  const base = BASE.replace("torre.example.com", `torre${++vez}.example.com`);
  registros.set("e1", { nome: "Torre Teste", fonteTour: `${base}tour.json`, fonteSituacao: `${base}situacao`, ...x });
  internet.set(`${base}tour.json`, JSON.stringify(tour()));
  internet.set(`${base}uploads/tabela.json`, JSON.stringify(tabelaDoTour()));
  internet.set(`${base}plantas/tipo.webp`, WEBP);
  internet.set(`${base}situacao`, JSON.stringify({ unidades: { "101": "reservada", "102": "bloqueada" }, vagas_ocupadas: ["002"] }));
  return base;
};
const pedir = (rota: (r: Request) => Promise<Response>, query = "id=e1", headers: HeadersInit = {}) => rota(new Request(`https://painel.test/api?${query}`, { headers }));

beforeEach(() => {
  registros.clear();
  leituras.clear();
  internet.clear();
  pedidos.length = 0;
  Object.assign(quem, { perfil: "comercial", entrou: true });
  banco.ligado = true;
  vi.unstubAllEnvs();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    pedidos.push({ url, init });
    const corpo = internet.get(url);
    return corpo === undefined ? new Response(null, { status: 404 }) : new Response(corpo);
  });
});

describe("quem pode ler o site de um lançamento", () => {
  it("sem login, sem permissão, com id estranho ou sem o cadastro, nada é lido lá fora", async () => {
    cadastrar();
    for (const rota of [situacao, site, planta, ritmo]) {
      quem.entrou = false;
      expect((await pedir(rota)).status).toBe(401);
      quem.entrou = true;
      quem.perfil = "locacao";
      expect((await pedir(rota)).status).toBe(403);
      quem.perfil = "comercial";
      expect((await pedir(rota, "id=../x")).status).toBe(400);
      expect((await pedir(rota, "id=outro")).status).toBe(404);
      banco.ligado = false;
      expect((await pedir(rota)).status).toBe(503);
      banco.ligado = true;
    }
    expect(pedidos).toEqual([]);
  });
  it("o endereço vem do cadastro, nunca do pedido, e precisa ser público", async () => {
    const base = cadastrar();
    await pedir(site, "id=e1&fonteTour=https://invasor.example.com/tour.json&url=https://invasor.example.com");
    expect(pedidos.map((p) => p.url)).toEqual([`${base}tour.json`, `${base}uploads/tabela.json`]);
    expect(pedidos.every((p) => p.init.redirect === "error")).toBe(true);
    pedidos.length = 0;
    for (const ruim of [undefined, "http://torre.example.com/tour.json", "https://127.0.0.1/tour.json", "https://banco.internal/tour.json"]) {
      cadastrar({ fonteTour: ruim, fonteSituacao: ruim });
      for (const rota of [situacao, site, planta]) expect((await pedir(rota, "id=e1&planta=2")).status).toBe(400);
    }
    expect(pedidos).toEqual([]);
  });
});

describe("tabela, vagas e plantas", () => {
  it("devolve o que o site publica, sem o endereço das imagens", async () => {
    cadastrar();
    const r = await pedir(site);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    const j = await r.json();
    expect(j.tabela.unidades).toHaveLength(3);
    expect(j).toMatchObject({ tabela: { versao: "V4" }, descontos: { vista: 10 }, vagas: [{ n: "010" }, { n: "002" }] });
    expect(JSON.stringify(j)).not.toContain(".webp");
  });
  it("tour que aponta a tabela para outro site não é seguido", async () => {
    const base = cadastrar();
    internet.set(`${base}tour.json`, JSON.stringify({ ...tour(), salesTable: { src: "https://invasor.example.com/t.json" } }));
    const j = await (await pedir(site)).json();
    expect(j.tabela).toBeNull();
    expect(pedidos.map((p) => p.url)).toEqual([`${base}tour.json`]);
  });
  it("site fora do ar ou resposta que não é o tour: erro simples, sem detalhe", async () => {
    const base = cadastrar();
    internet.delete(`${base}tour.json`);
    const r = await pedir(site);
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ erro: "O site da incorporadora não respondeu. Tento de novo em alguns minutos." });
    internet.set(`${cadastrar()}tour.json`, "[]");
    expect((await pedir(site)).status).toBe(502);
    internet.set(`${cadastrar()}tour.json`, `{"a":"${"x".repeat(3_000_001)}"}`);
    expect((await pedir(site)).status).toBe(502);
  });
  it("a planta sai como imagem conferida pelo conteúdo; página disfarçada não passa", async () => {
    const base = cadastrar();
    const r = await pedir(planta, "id=e1&planta=2");
    expect(r.status).toBe(200);
    expect(Object.fromEntries(r.headers)).toMatchObject({ "content-type": "image/webp", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" });
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(WEBP);
    internet.set(`${base}plantas/tipo.webp`, "<html><script>alert(1)</script></html>");
    expect((await pedir(planta, "id=e1&planta=2")).status).toBe(502);
    expect((await pedir(planta, "id=e1&planta=40")).status).toBe(404);
    for (const n of ["", "-1", "1.5", "x", "201", "1e1"]) expect((await pedir(planta, `id=e1&planta=${n}`)).status, n).toBe(400);
  });
});

describe("leitura da noite", () => {
  it("guarda uma leitura por dia, só com o que está ocupado, e não lê o site duas vezes", async () => {
    cadastrar();
    registros.set("e2", { nome: "Sem site" });
    const r = await pedir(agendada);
    expect(r.status).toBe(204);
    expect(await r.text()).toBe("");
    const dia = hojeNoBrasil();
    expect([...leituras]).toEqual([[`e1/${dia}`, { dia, ocupadas: ["101"], vagas: 1 }]]);
    await pedir(agendada);
    expect(pedidos).toHaveLength(1);
    expect(await (await pedir(ritmo)).json()).toEqual({ leituras: [{ dia, ocupadas: ["101"], vagas: 1 }] });
  });
  it("um site fora do ar não impede os outros", async () => {
    registros.set("e0", { fonteSituacao: "https://parada.example.com/situacao" });
    cadastrar();
    expect((await pedir(agendada)).status).toBe(502);
    expect(leituras.size).toBe(1);
  });
  it("com o segredo da Vercel ligado, chamada sem ele não faz nada", async () => {
    cadastrar();
    vi.stubEnv("CRON_SECRET", "de-teste");
    expect((await pedir(agendada)).status).toBe(401);
    expect(pedidos).toEqual([]);
    expect((await pedir(agendada, "", { authorization: "Bearer de-teste" })).status).toBe(204);
  });
});
