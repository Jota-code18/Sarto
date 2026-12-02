import { describe, expect, it } from "vitest";
import { emailValido, lerContasNovas, lerMudanca, podeMexer } from "./contas";
import { posso, senhaFraca } from "./permissao";
import { gestor, podeVer } from "./telas";

const ID = "0f8c7b1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b";
const SENHA = "inicial-da-sarto-2026";

describe("contas novas", () => {
  it("aceita só os campos esperados e normaliza o e-mail", () => {
    const r = lerContasNovas({ nome: " Cris ", email: " Cris@Exemplo.COM ", perfil: "administrativo", acessos: [], senha: SENHA, papel: "socios", ativo: false });
    expect(r).toEqual({ contas: [{ nome: "Cris", email: "cris@exemplo.com", tel: "", perfil: "administrativo", acessos: [] }], senha: SENHA });
  });
  it("cria várias de uma vez com a mesma senha", () => {
    const r = lerContasNovas({
      contas: [
        { nome: "A", email: "a@x.com", perfil: "socios" },
        { nome: "B", email: "b@x.com", perfil: "locacao", acessos: ["financeiro"] },
      ],
      senha: SENHA,
    });
    expect("contas" in r && r.contas.map((c) => c.acessos)).toEqual([[], ["financeiro"]]);
  });
  it("recusa perfil inventado, acesso inventado, e-mail repetido e senha fraca", () => {
    expect(lerContasNovas({ nome: "X", email: "x@x.com", perfil: "admin", senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas({ nome: "X", email: "x@x.com", perfil: "socios", acessos: ["tudo"], senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas({ nome: "X", email: "x@x.com", perfil: "constructor", senha: SENHA })).toHaveProperty("erro");
    expect(
      lerContasNovas({
        contas: [
          { nome: "A", email: "a@x.com", perfil: "socios" },
          { nome: "B", email: "A@x.com", perfil: "locacao" },
        ],
        senha: SENHA,
      }),
    ).toEqual({ erro: "Há e-mail repetido na lista." });
    expect(lerContasNovas({ nome: "X", email: "x@x.com", perfil: "socios", senha: "curta" })).toHaveProperty("erro");
    expect(lerContasNovas({ contas: [], senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas(null)).toHaveProperty("erro");
  });
  it("cada linha precisa de nome e e-mail válido; no máximo 30 de uma vez", () => {
    const linha = (i: number) => ({ nome: `P${i}`, email: `p${i}@x.com`, perfil: "corretor" });
    expect(lerContasNovas({ contas: [linha(1), { ...linha(2), email: "sem-arroba" }], senha: SENHA })).toEqual({ erro: "Confira nome, e-mail e perfil de cada pessoa." });
    expect(lerContasNovas({ contas: [linha(1), { ...linha(2), nome: "   " }], senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas({ contas: [linha(1)], senha: 12345678901 })).toHaveProperty("erro");
    expect(lerContasNovas({ contas: [linha(1)], acessos: "financeiro", senha: SENHA })).toHaveProperty("contas");
    expect(lerContasNovas({ contas: [{ ...linha(1), acessos: "financeiro" }], senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas({ contas: [{ ...linha(1), acessos: [1] }], senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas({ contas: [{ ...linha(1), perfil: 1 }], senha: SENHA })).toHaveProperty("erro");
    expect(lerContasNovas({ contas: Array.from({ length: 30 }, (_, i) => linha(i)), senha: SENHA })).toHaveProperty("contas");
    expect(lerContasNovas({ contas: Array.from({ length: 31 }, (_, i) => linha(i)), senha: SENHA })).toEqual({ erro: "Pedido inválido" });
    expect(lerContasNovas("texto")).toEqual({ erro: "Pedido inválido" });
  });
  it("limpa telefone e corta nome comprido", () => {
    const r = lerContasNovas({ nome: "N".repeat(100), email: "n@x.com", perfil: "corretor", tel: " (62) 9999-0000<b> ", senha: SENHA });
    expect("contas" in r && r.contas[0]).toMatchObject({ nome: "N".repeat(80), tel: "(62) 9999-0000" });
  });
  it("confere e-mail", () => {
    expect(emailValido("pessoa@sarto.com.br")).toBe(true);
    expect(emailValido("pessoa@sarto")).toBe(false);
    expect(emailValido("pes soa@sarto.com")).toBe(false);
  });
});

describe("mudança de conta", () => {
  it("só o id certo e os campos conhecidos", () => {
    expect(lerMudanca({ id: ID, perfil: "locacao", email: "outro@x.com", trocar_senha: false })).toEqual({ id: ID, perfil: "locacao" });
    expect(lerMudanca({ id: "1 or 1=1", ativo: false })).toBeNull();
    expect(lerMudanca({ id: ID, perfil: "dono" })).toBeNull();
    expect(lerMudanca({ id: ID, ativo: "sim" })).toBeNull();
    expect(lerMudanca({ id: ID, nome: "  " })).toBeNull();
    expect(lerMudanca({ id: ID, senha: "123" })).toBeNull();
    expect(lerMudanca({ id: ID, acessos: ["financeiro", "financeiro"] })).toEqual({ id: ID, acessos: ["financeiro"] });
    expect(lerMudanca({ id: ID, acessos: "financeiro" })).toBeNull();
    expect(lerMudanca({ id: 42 })).toBeNull();
    expect(lerMudanca("texto")).toBeNull();
    expect(lerMudanca(null)).toBeNull();
  });
  it("aceita cada campo válido", () => {
    expect(lerMudanca({ id: ID, nome: " Novo nome ", tel: "62 9999-0000x" })).toEqual({ id: ID, nome: "Novo nome", tel: "62 9999-0000" });
    expect(lerMudanca({ id: ID, ativo: false })).toEqual({ id: ID, ativo: false });
    expect(lerMudanca({ id: ID, perfil: "administrativo" })).toEqual({ id: ID, perfil: "administrativo" });
    expect(lerMudanca({ id: ID, senha: SENHA })).toEqual({ id: ID, senha: SENHA });
    expect(lerMudanca({ id: ID, senha: 12345678901 })).toBeNull();
  });
});

describe("quem mexe em conta", () => {
  const socio = { id: "s", perfil: "socios" as const };
  const adm = { id: "a", perfil: "administrativo" as const };
  it("sócios e administrativo; os outros não", () => {
    expect(podeMexer(socio, { perfis: ["corretor"] }, true)).toBe(true);
    expect(podeMexer(adm, { perfis: ["corretor"] }, true)).toBe(true);
    expect(podeMexer({ id: "l", perfil: "locacao" }, { perfis: ["corretor"] }, false)).toBe(false);
  });
  it("administrativo não cria nem mexe em sócio, nem promove alguém a sócio", () => {
    expect(podeMexer(adm, { perfis: ["socios"] }, true)).toBe(false);
    expect(podeMexer(adm, { id: "x", perfis: ["corretor", "socios"] }, true)).toBe(false);
    expect(podeMexer(adm, { id: "x", perfis: ["socios", undefined] }, false)).toBe(false);
  });
  it("ninguém muda o próprio perfil, acesso ou situação, mas pode mudar o próprio nome", () => {
    expect(podeMexer(socio, { id: "s", perfis: ["socios", "corretor"] }, true)).toBe(false);
    expect(podeMexer(adm, { id: "a", perfis: ["administrativo"] }, true)).toBe(false);
    expect(podeMexer(adm, { id: "a", perfis: ["administrativo"] }, false)).toBe(true);
  });
  it("sem login ligado, o painel cria as primeiras contas como sócio", () => {
    expect(podeMexer({ perfil: "socios" }, { perfis: ["socios"] }, true)).toBe(true);
  });
});

describe("permissões por pessoa", () => {
  it("financeiro abre pelo acesso, não pelo perfil de locação", () => {
    expect(posso({ perfil: "locacao", acessos: [] }, "lancamentos", false)).toBe(false);
    expect(posso({ perfil: "locacao", acessos: ["financeiro"] }, "lancamentos", true)).toBe(true);
    expect(posso({ perfil: "comercial", acessos: ["financeiro"] }, "contasPagar", false)).toBe(true);
    expect(posso({ perfil: "administrativo", acessos: [] }, "contasPagar", true)).toBe(true);
    expect(posso({ perfil: "corretor", acessos: [] }, "contratos", false)).toBe(false);
  });
  it("regras do painel: todos leem, só sócios mudam", () => {
    expect(posso({ perfil: "corretor", acessos: [] }, "config", false)).toBe(true);
    expect(posso({ perfil: "administrativo", acessos: ["financeiro"] }, "config", true)).toBe(false);
    expect(posso({ perfil: "socios", acessos: [] }, "config", true)).toBe(true);
  });
  it("as telas seguem o mesmo acesso", () => {
    expect(podeVer("locacao", "/financeiro")).toBe(false);
    expect(podeVer("locacao", "/financeiro", ["financeiro"])).toBe(true);
    expect(podeVer("administrativo", "/financeiro")).toBe(true);
    expect(podeVer("administrativo", "/usuarios")).toBe(true);
    expect(podeVer("corretor", "/config")).toBe(true);
    expect(gestor("corretor")).toBe(false);
    expect(gestor("administrativo")).toBe(true);
  });
});

describe("senha", () => {
  it("pede tamanho, sem o e-mail e sem um caractere só", () => {
    expect(senhaFraca("curta")).toMatch(/10/);
    expect(senhaFraca("a".repeat(12))).toMatch(/repetir/);
    expect(senhaFraca("fulana-2026!", "fulana@exemplo.com")).toMatch(/e-mail/);
    expect(senhaFraca(`${"x".repeat(73)}y`)).toMatch(/72/);
    expect(senhaFraca("lua cheia no cerrado")).toBeNull();
    expect(senhaFraca("abcdefghij")).toBeNull();
    expect(senhaFraca("abcdefghi")).toMatch(/10/);
    expect(senhaFraca("ab".repeat(36))).toBeNull();
    expect(senhaFraca("aabcdefghij")).toBeNull();
    expect(senhaFraca("abcdefghijj")).toBeNull();
    expect(senhaFraca("ana e o cerrado", "ana@exemplo.com")).toMatch(/e-mail/);
    expect(senhaFraca("bo e o cerrado", "bo@exemplo.com")).toBeNull();
  });
});
