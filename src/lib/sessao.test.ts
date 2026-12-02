import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entrar, expiraEm, loginLigado, mudarConta } from "./sessao";

const ID = "0f8c7b1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b";
type Chamada = { url: string; metodo: string; corpo: unknown; cabecalhos: Record<string, string> };

function simular(responder: (c: Chamada) => Response) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const c = { url, metodo: init.method ?? "GET", corpo: init.body ? JSON.parse(String(init.body)) : undefined, cabecalhos: init.headers as Record<string, string> };
      chamadas.push(c);
      return responder(c);
    }),
  );
  return chamadas;
}

describe("sessão no Supabase", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://exemplo.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "chave-de-teste");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("senha nova dada pelo administrador volta a ser inicial, mesmo sem mudar mais nada", async () => {
    const chamadas = simular(() => Response.json({}));
    await mudarConta(ID, { senha: "lua cheia no cerrado" });
    const linha = chamadas.find((c) => c.url.includes("/rest/v1/usuarios"));
    expect(linha?.metodo).toBe("PATCH");
    expect(linha?.corpo).toEqual({ trocar_senha: true });
    expect(chamadas.find((c) => c.url.endsWith(`/admin/users/${ID}`))?.corpo).toEqual({ password: "lua cheia no cerrado" });
  });

  it("desativar bloqueia a conta no Auth; mudar só o nome não mexe no Auth", async () => {
    let chamadas = simular(() => Response.json({}));
    await mudarConta(ID, { ativo: false });
    expect(chamadas.find((c) => c.url.includes("/admin/users/"))?.corpo).toEqual({ ban_duration: "876000h" });
    chamadas = simular(() => Response.json({}));
    await mudarConta(ID, { nome: "Outro nome" });
    expect(chamadas.some((c) => c.url.includes("/auth/v1/"))).toBe(false);
  });

  it("a chave secreta vai só como apikey, nunca no Authorization", async () => {
    const chamadas = simular(() => Response.json({}, { status: 400 }));
    expect(await entrar("pessoa@exemplo.com", "qualquer senha longa")).toBeNull();
    expect(chamadas[0].cabecalhos.apikey).toBe("chave-de-teste");
    expect(chamadas[0].cabecalhos.Authorization).toBeUndefined();
  });

  it("sem resposta do banco, o login fica ligado (fecha em vez de abrir)", async () => {
    simular(() => {
      throw new Error("fora do ar");
    });
    expect(await loginLigado()).toBe(true);
  });

  it("lê a validade do token sem confiar nele", () => {
    const token = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.y`;
    expect(expiraEm(token(2_000_000_000))).toBe(2_000_000_000_000);
    expect(expiraEm("lixo")).toBe(0);
    expect(expiraEm("")).toBe(0);
  });
});
