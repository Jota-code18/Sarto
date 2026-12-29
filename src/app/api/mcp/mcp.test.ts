import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dadosDemo } from "@/lib/exemplo.fixture";
import { quemE } from "@/lib/sessao";
import { GET, POST } from "./route";

const ID = "0f8c7b1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
let n = 0;
const token = (extra: object = { client_id: "app-de-teste" }) => `${b64({ alg: "x" })}.${b64({ sub: ID, exp: Date.now() / 1000 + 600, n: ++n, ...extra })}.assinatura`;
let anotadas: { ferramenta: string; resumo: string; resultado: string }[] = [];
let anotar = true;
let guardados: unknown[] = [];
let conta: Record<string, unknown> = {};
let gravacoes: { metodo: string; url: string; corpo: unknown }[] = [];
let emails = 0;

beforeEach(() => {
  anotadas = [];
  anotar = true;
  gravacoes = [];
  emails = 0;
  guardados = [{ colecao: "contratos", id: "k1", dados: { id: "k1", imovel: "Casa de teste", proprietario: { nome: "Dona", pix: "chave-secreta" } } }];
  conta = { id: ID, nome: "Ana Teste", email: "ana@example.com", perfil: "locacao", ativo: true, acessos: [], trocar_senha: false };
  vi.stubEnv("SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "chave-de-teste");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.includes("/auth/v1/user")) return Response.json({ id: ID });
      if (url.includes("/rest/v1/usuarios")) return Response.json([conta]);
      if (url.includes("/rest/v1/ia_acoes")) {
        if (!anotar) return new Response("", { status: 500 });
        anotadas.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 201 });
      }
      if (url.includes("/rest/v1/atividades")) return new Response(null, { status: 201 });
      if (url.includes("/rpc/email_evento")) return Response.json(true);
      if (url.includes("api.resend.com")) {
        emails++;
        return Response.json({ id: "e1" });
      }
      if (url.includes("/rest/v1/registros") && init.method && init.method !== "GET") {
        gravacoes.push({ metodo: init.method, url, corpo: init.body ? JSON.parse(String(init.body)) : null });
        const corpo = gravacoes[gravacoes.length - 1].corpo;
        // o banco devolve o que entrou
        return Response.json(Array.isArray(corpo) ? corpo : [{ id: "x" }]);
      }
      if (url.includes("/rest/v1/registros")) {
        const u = new URL(url);
        const igual = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "");
        return Response.json(
          (guardados as { colecao: string; id: string }[]).filter((r) => (!igual("colecao") || r.colecao === igual("colecao")) && (!igual("id") || r.id === igual("id"))),
        );
      }
      return new Response("", { status: 404 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const pedir = (method: string, params: object = {}, t: string | null = token()) =>
  POST(
    new Request("https://painel.test/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
        ...(t ? { Authorization: `Bearer ${t}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
/** A resposta pode vir em JSON ou como um evento */
async function corpo(r: Response) {
  const t = await r.text();
  return JSON.parse(t.startsWith("{") ? t : (/^data: (\{.*)$/m.exec(t)?.[1] ?? "null"));
}
const usar = async (name: string, args: object = {}) => {
  const { result } = await corpo(await pedir("tools/call", { name, arguments: args }));
  return { erro: !!result.isError, dados: JSON.parse(result.content[0].text) };
};

describe("porta das IAs", () => {
  it("sem token, com o token do painel ou vencido: 401 que ensina onde entrar", async () => {
    for (const t of [null, token({}), token({ client_id: "x", exp: 1 })]) {
      const r = await pedir("tools/list", {}, t);
      expect(r.status).toBe(401);
      expect(r.headers.get("WWW-Authenticate")).toBe('Bearer resource_metadata="https://painel.test/.well-known/oauth-protected-resource/api/mcp"');
    }
    expect((await GET(new Request("https://painel.test/api/mcp"))).status).toBe(401);
  });
  it("o token de uma IA não abre o painel", async () => {
    expect(await quemE(token())).toBeNull();
    expect(await quemE(token({}))).toMatchObject({ nome: "Ana Teste" });
  });
  it("conta desativada ou com a senha inicial não lê", async () => {
    conta.ativo = false;
    expect((await pedir("tools/list")).status).toBe(401);
    conta = { ...conta, ativo: true, trocar_senha: true };
    expect((await pedir("tools/list")).status).toBe(403);
  });
  it("conversa no protocolo: apresenta-se e diz o que lê e o que muda", async () => {
    const i = await corpo(await pedir("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "teste", version: "1" } }));
    expect(i.result).toMatchObject({ protocolVersion: "2025-11-25", serverInfo: { name: "painel-sarto" } });
    const { result } = await corpo(await pedir("tools/list"));
    expect(result.tools.map((t: { name: string }) => t.name)).toEqual([
      "secoes",
      "pendencias_do_dia",
      "buscar",
      "listar",
      "abrir",
      "financeiro_do_mes",
      "mudar",
      "apagar",
      "enviar",
    ]);
    const que_mudam = result.tools.filter(
      (t: { annotations: { readOnlyHint: boolean; destructiveHint: boolean } }) => !t.annotations.readOnlyHint && t.annotations.destructiveHint,
    );
    expect(que_mudam.map((t: { name: string }) => t.name)).toEqual(["mudar", "apagar", "enviar"]);
  });
  it("lê com a permissão da pessoa, sem o Pix, e anota", async () => {
    const r = await usar("abrir", { id: "k1" });
    expect(r.dados.achados[0].registro).toEqual({ id: "k1", imovel: "Casa de teste", proprietario: { nome: "Dona" } });
    expect(anotadas).toEqual([{ ferramenta: "abrir", resumo: "Ana Teste: abriu o registro k1", resultado: "feito" }]);
  });
  it("pendências do dia são as do Início, com o link da tela", async () => {
    guardados = Object.entries(dadosDemo()).flatMap(([colecao, l]) =>
      colecao === "logs" || colecao === "leads" ? [] : (l as { id: string }[]).map((x) => ({ colecao, id: x.id, dados: x })),
    );
    const r = await usar("pendencias_do_dia");
    expect(r.erro).toBe(false);
    expect(r.dados.total).toBeGreaterThan(0);
    expect(r.dados.pendencias[0].tela).toMatch(/^https:\/\/painel\.test\//);
  });
  it("financeiro sem acesso é recusado e fica anotado", async () => {
    expect(await usar("financeiro_do_mes")).toMatchObject({ erro: true });
    expect(anotadas[0].resultado).toBe("recusado");
  });
  it("se não der para anotar, o dado não sai", async () => {
    anotar = false;
    const r = await usar("abrir", { id: "k1" });
    expect(r.erro).toBe(true);
    expect(JSON.stringify(r.dados)).not.toContain("Casa de teste");
  });
});

describe("mudar, apagar e enviar", () => {
  const chamado = { id: "c1", contratoId: "k1", titulo: "Torneira", descricao: "", quemPaga: "a definir", custo: 90, status: "aberto", abertoEm: "2026-12-01" };
  const pedido = { secao: "chamados", id: "c1", campos: { status: "concluido" } };
  beforeEach(() => {
    guardados = [
      { colecao: "chamados", id: "c1", dados: chamado },
      { colecao: "funil", id: "f1", dados: { id: "f1", imovel: "Casa do funil" } },
    ];
  });

  it("a primeira chamada só mostra; com o código, grava só o campo pedido e anota", async () => {
    const previa = await usar("mudar", pedido);
    expect(previa.dados).toMatchObject({ feito: false, previa: { mudancas: [{ campo: "status", antes: "aberto", depois: "concluido" }] } });
    expect(gravacoes).toEqual([]);
    const r = await usar("mudar", { ...pedido, codigo: previa.dados.codigo });
    expect(r).toEqual({ erro: false, dados: { feito: true } });
    expect(gravacoes[0].corpo).toEqual([{ colecao: "chamados", id: "c1", dados: { ...chamado, status: "concluido" }, quem: "Ana Teste" }]);
    expect(anotadas.map((a) => a.resultado)).toEqual(["pendente", "pendente", "feito"]);
  });
  it("o código não serve para outro pedido nem depois que o registro mudou", async () => {
    const { codigo } = (await usar("mudar", pedido)).dados;
    expect((await usar("mudar", { ...pedido, campos: { status: "orcamento" }, codigo })).dados.feito).toBe(false);
    guardados = [{ colecao: "chamados", id: "c1", dados: { ...chamado, custo: 500 } }];
    expect((await usar("mudar", { ...pedido, codigo })).dados.feito).toBe(false);
    expect(gravacoes).toEqual([]);
  });
  it("apaga com o código", async () => {
    const p = { secao: "captacao_locacao", id: "f1" };
    const { codigo } = (await usar("apagar", p)).dados;
    expect(gravacoes).toEqual([]);
    expect((await usar("apagar", { ...p, codigo })).dados).toEqual({ feito: true });
    expect(gravacoes).toMatchObject([{ metodo: "DELETE" }]);
  });
  it("quem não tem o acesso não muda, não apaga e não envia", async () => {
    conta.perfil = "marketing";
    for (const [n, a] of [
      ["mudar", pedido],
      ["apagar", { secao: "captacao_locacao", id: "f1" }],
      ["enviar", { tipo: "aviso", id: "b1" }],
    ] as const)
      expect(await usar(n, a)).toMatchObject({ erro: true });
    expect(gravacoes).toEqual([]);
  });
  it("sem anotar, nada muda", async () => {
    const { codigo } = (await usar("mudar", pedido)).dados;
    anotar = false;
    expect((await usar("mudar", { ...pedido, codigo })).erro).toBe(true);
    expect(gravacoes).toEqual([]);
  });
  it("o envio mostra para quem vai e só sai com o código", async () => {
    vi.stubEnv("RESEND_API_KEY", "chave-de-teste");
    vi.stubEnv("EMAIL_REMETENTE", "Sarto <teste@example.com>");
    const d = dadosDemo();
    const c = d.cobrancas.find((x) => !x.pagoEm && !x.cancelada) as (typeof d.cobrancas)[number];
    const k = d.contratos.find((x) => x.id === c.contratoId) as (typeof d.contratos)[number];
    guardados = [
      { colecao: "cobrancas", id: c.id, dados: c },
      { colecao: "contratos", id: k.id, dados: { ...k, inquilino: { ...k.inquilino, email: "inquilino@example.com" } } },
    ];
    const p = { tipo: "aviso", id: c.id };
    const previa = await usar("enviar", p);
    expect(previa.dados).toMatchObject({ feito: false, previa: { para: ["inquilino@example.com"] } });
    expect(emails).toBe(0);
    expect((await usar("enviar", { ...p, codigo: previa.dados.codigo })).dados).toEqual({ feito: true });
    expect(emails).toBe(1);
  });
});
