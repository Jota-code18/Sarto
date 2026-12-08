import { describe, expect, it } from "vitest";
import { filtrarSenhas, idValido, LIMITES, lerMudancaSenha, lerSenhaNova, type SenhaItem } from "./senhas";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("banco de senhas: o que a rota aceita", () => {
  it("cadastro pede nome e senha; observação é opcional e campo a mais some", () => {
    expect(lerSenhaNova({ nome: "  Porta do escritório ", senha: " 12 34 ", obs: " tem alarme ", perfil: "socios", id: ID })).toEqual({
      nome: "Porta do escritório",
      senha: " 12 34 ",
      obs: "tem alarme",
    });
    expect(lerSenhaNova({ nome: "Google", senha: "x" })).toEqual({ nome: "Google", senha: "x", obs: "" });
    expect(lerSenhaNova({ nome: "  ", senha: "x" })).toEqual({ erro: "Diga a que a senha se refere." });
    expect(lerSenhaNova({ nome: "Google", senha: "" })).toEqual({ erro: "Preencha a senha." });
    expect(lerSenhaNova({ nome: "Google", senha: 123 })).toEqual({ erro: "Preencha a senha." });
    expect(lerSenhaNova({ nome: "Google", senha: "x", obs: 5 })).toEqual({ erro: "Pedido inválido" });
    expect(lerSenhaNova(null)).toEqual({ erro: "Pedido inválido" });
    expect(lerSenhaNova(["Google", "x"])).toEqual({ erro: "Pedido inválido" });
  });
  it("respeita os limites de tamanho", () => {
    expect(lerSenhaNova({ nome: "a".repeat(LIMITES.nome), senha: "s".repeat(LIMITES.senha), obs: "o".repeat(LIMITES.obs) })).not.toHaveProperty("erro");
    expect(lerSenhaNova({ nome: "a".repeat(LIMITES.nome + 1), senha: "x" })).toHaveProperty("erro");
    expect(lerSenhaNova({ nome: "a", senha: "s".repeat(LIMITES.senha + 1) })).toHaveProperty("erro");
    expect(lerSenhaNova({ nome: "a", senha: "x", obs: "o".repeat(LIMITES.obs + 1) })).toHaveProperty("erro");
  });
  it("mudança sem senha mantém a de antes; id precisa ser válido", () => {
    expect(lerMudancaSenha({ id: ID, nome: "Google", obs: "conta da recepção" })).toEqual({ id: ID, nome: "Google", obs: "conta da recepção", senha: null });
    expect(lerMudancaSenha({ id: ID, nome: "Google", senha: "" })).toEqual({ id: ID, nome: "Google", obs: "", senha: null });
    expect(lerMudancaSenha({ id: ID, nome: "Google", senha: "nova" })).toEqual({ id: ID, nome: "Google", obs: "", senha: "nova" });
    expect(lerMudancaSenha({ id: "1 or 1=1", nome: "Google" })).toEqual({ erro: "Pedido inválido" });
    expect(lerMudancaSenha({ id: ID, nome: "" })).toEqual({ erro: "Diga a que a senha se refere." });
    expect(idValido(ID)).toBe(true);
    expect(idValido(ID.toUpperCase())).toBe(false);
    expect(idValido(undefined)).toBe(false);
  });
  it("a busca ignora acento e maiúscula e olha a observação", () => {
    const s = (nome: string, obs = ""): SenhaItem => ({ id: nome, nome, obs, criadoPor: "", criadoEm: "", atualizadoPor: "", atualizadoEm: "" });
    const l = [s("Wi-fi"), s("Câmera", "app no celular da recepção"), s("Alarme")];
    expect(filtrarSenhas(l, "").map((x) => x.nome)).toEqual(["Alarme", "Câmera", "Wi-fi"]);
    expect(filtrarSenhas(l, "camera").map((x) => x.nome)).toEqual(["Câmera"]);
    expect(filtrarSenhas(l, "RECEPÇAO").map((x) => x.nome)).toEqual(["Câmera"]);
    expect(filtrarSenhas(l, "nada")).toEqual([]);
  });
});
