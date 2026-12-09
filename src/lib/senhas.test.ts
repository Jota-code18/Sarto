import { describe, expect, it } from "vitest";
import { deQuem, donosNaLista, filtrarSenhas, idValido, LIMITES, lerMudancaSenha, lerSenhaNova, type SenhaItem } from "./senhas";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const BASE = { nome: "Google", tipo: "google", donoTipo: "sarto", senha: "x" };
const DADOS = { nome: "Google", tipo: "google", donoTipo: "sarto", dono: "", login: "", obs: "" };

describe("banco de senhas: o que a rota aceita", () => {
  it("cadastro pede nome, tipo, de quem e senha; login e observação são opcionais e campo a mais some", () => {
    expect(
      lerSenhaNova({
        nome: "  Porta do escritório ",
        tipo: "porta",
        donoTipo: "sarto",
        dono: "ignorado",
        login: "  ",
        senha: " 12 34 ",
        obs: " tem alarme ",
        perfil: "socios",
        id: ID,
      }),
    ).toEqual({ nome: "Porta do escritório", tipo: "porta", donoTipo: "sarto", dono: "", login: "", senha: " 12 34 ", obs: "tem alarme" });
    expect(lerSenhaNova(BASE)).toEqual({ ...DADOS, senha: "x" });
    expect(lerSenhaNova({ ...BASE, nome: "  " })).toEqual({ erro: "Diga a que a senha se refere." });
    expect(lerSenhaNova({ ...BASE, senha: "" })).toEqual({ erro: "Preencha a senha." });
    expect(lerSenhaNova({ ...BASE, senha: 123 })).toEqual({ erro: "Preencha a senha." });
    expect(lerSenhaNova({ ...BASE, obs: 5 })).toEqual({ erro: "Pedido inválido" });
    expect(lerSenhaNova({ ...BASE, login: 5 })).toEqual({ erro: "Pedido inválido" });
    expect(lerSenhaNova(null)).toEqual({ erro: "Pedido inválido" });
    expect(lerSenhaNova(["Google", "x"])).toEqual({ erro: "Pedido inválido" });
  });
  it("tipo e dono vêm da lista; setor é um dos setores e pessoa precisa de nome", () => {
    expect(lerSenhaNova({ ...BASE, tipo: "" })).toEqual({ erro: "Escolha o tipo da senha." });
    expect(lerSenhaNova({ ...BASE, tipo: "toString" })).toEqual({ erro: "Escolha o tipo da senha." });
    expect(lerSenhaNova({ ...BASE, donoTipo: "admin" })).toEqual({ erro: "Diga de quem é a senha." });
    expect(lerSenhaNova({ ...BASE, donoTipo: "setor", dono: "Financeiro", login: " financeiro@exemplo.com " })).toEqual({
      ...DADOS,
      donoTipo: "setor",
      dono: "Financeiro",
      login: "financeiro@exemplo.com",
      senha: "x",
    });
    expect(lerSenhaNova({ ...BASE, donoTipo: "setor", dono: "Diretoria" })).toEqual({ erro: "Escolha o setor." });
    expect(lerSenhaNova({ ...BASE, tipo: "alarme", donoTipo: "pessoa", dono: " Pessoa A " })).toMatchObject({ tipo: "alarme", donoTipo: "pessoa", dono: "Pessoa A" });
    expect(lerSenhaNova({ ...BASE, donoTipo: "pessoa", dono: "  " })).toEqual({ erro: "Diga de quem é a senha." });
  });
  it("respeita os limites de tamanho", () => {
    const cheio = { ...BASE, nome: "a".repeat(LIMITES.nome), senha: "s".repeat(LIMITES.senha), obs: "o".repeat(LIMITES.obs), login: "l".repeat(LIMITES.login) };
    expect(lerSenhaNova(cheio)).not.toHaveProperty("erro");
    expect(lerSenhaNova({ ...BASE, donoTipo: "pessoa", dono: "p".repeat(LIMITES.dono) })).not.toHaveProperty("erro");
    expect(lerSenhaNova({ ...BASE, nome: "a".repeat(LIMITES.nome + 1) })).toHaveProperty("erro");
    expect(lerSenhaNova({ ...BASE, senha: "s".repeat(LIMITES.senha + 1) })).toHaveProperty("erro");
    expect(lerSenhaNova({ ...BASE, obs: "o".repeat(LIMITES.obs + 1) })).toHaveProperty("erro");
    expect(lerSenhaNova({ ...BASE, login: "l".repeat(LIMITES.login + 1) })).toHaveProperty("erro");
    expect(lerSenhaNova({ ...BASE, donoTipo: "pessoa", dono: "p".repeat(LIMITES.dono + 1) })).toHaveProperty("erro");
  });
  it("mudança sem senha mantém a de antes; id precisa ser válido", () => {
    expect(lerMudancaSenha({ ...BASE, id: ID, senha: undefined, obs: "conta da recepção" })).toEqual({ ...DADOS, id: ID, obs: "conta da recepção", senha: null });
    expect(lerMudancaSenha({ ...BASE, id: ID, senha: "" })).toEqual({ ...DADOS, id: ID, senha: null });
    expect(lerMudancaSenha({ ...BASE, id: ID, senha: "nova" })).toEqual({ ...DADOS, id: ID, senha: "nova" });
    expect(lerMudancaSenha({ ...BASE, id: "1 or 1=1" })).toEqual({ erro: "Pedido inválido" });
    expect(lerMudancaSenha({ ...BASE, id: ID, nome: "" })).toEqual({ erro: "Diga a que a senha se refere." });
    expect(lerMudancaSenha({ ...BASE, id: ID, tipo: undefined })).toEqual({ erro: "Escolha o tipo da senha." });
    expect(idValido(ID)).toBe(true);
    expect(idValido(ID.toUpperCase())).toBe(false);
    expect(idValido(undefined)).toBe(false);
  });
  it("a busca ignora acento e maiúscula e olha login, dono e observação; os filtros cortam por tipo e dono", () => {
    const s = (nome: string, extra: Partial<SenhaItem> = {}): SenhaItem => ({
      id: nome,
      nome,
      tipo: "outro",
      donoTipo: "sarto",
      dono: "",
      login: "",
      obs: "",
      criadoPor: "",
      criadoEm: "",
      atualizadoPor: "",
      atualizadoEm: "",
      ...extra,
    });
    const l = [
      s("Wi-fi", { tipo: "wifi" }),
      s("Câmera", { tipo: "cameras", obs: "app no celular da recepção" }),
      s("Alarme da Ana", { tipo: "alarme", donoTipo: "pessoa", dono: "Ana" }),
      s("Alarme do Beto", { tipo: "alarme", donoTipo: "pessoa", dono: "Beto" }),
      s("E-mail", { tipo: "email", donoTipo: "setor", dono: "Financeiro", login: "financeiro@exemplo.com" }),
    ];
    const nomes = (r: SenhaItem[]) => r.map((x) => x.nome);
    expect(nomes(filtrarSenhas(l, { q: "" }))).toEqual(["Alarme da Ana", "Alarme do Beto", "Câmera", "E-mail", "Wi-fi"]);
    expect(nomes(filtrarSenhas(l, { q: "camera" }))).toEqual(["Câmera"]);
    expect(nomes(filtrarSenhas(l, { q: "RECEPÇAO" }))).toEqual(["Câmera"]);
    expect(nomes(filtrarSenhas(l, { q: "financeiro@" }))).toEqual(["E-mail"]);
    expect(nomes(filtrarSenhas(l, { q: "beto" }))).toEqual(["Alarme do Beto"]);
    expect(nomes(filtrarSenhas(l, { q: "", tipo: "alarme" }))).toEqual(["Alarme da Ana", "Alarme do Beto"]);
    expect(nomes(filtrarSenhas(l, { q: "", tipo: "alarme", dono: "pessoa:Ana" }))).toEqual(["Alarme da Ana"]);
    expect(nomes(filtrarSenhas(l, { q: "", dono: "setor:Financeiro" }))).toEqual(["E-mail"]);
    expect(nomes(filtrarSenhas(l, { q: "", dono: "sarto" }))).toEqual(["Câmera", "Wi-fi"]);
    expect(filtrarSenhas(l, { q: "nada" })).toEqual([]);
    expect(donosNaLista(l)).toEqual([
      { id: "sarto", nome: "Sarto em geral" },
      { id: "pessoa:Ana", nome: "Ana" },
      { id: "pessoa:Beto", nome: "Beto" },
      { id: "setor:Financeiro", nome: "Setor Financeiro" },
    ]);
    expect(deQuem(l[0])).toBe("Sarto");
    expect(deQuem(l[4])).toBe("Financeiro");
  });
});
