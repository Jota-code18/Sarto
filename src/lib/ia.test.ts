import { describe, expect, it } from "vitest";
import { aplicativoDaVolta, voltaDaEntrada } from "./autorizacaoIa";
import { lerPedidoIa, limpar, POR_PAGINA, resumoPedidoIa, secoesDe, verBusca, verLista, verRegistro } from "./ia";
import type { Quem } from "./permissao";
import type { Registro } from "./sincronia";
import type { Perfil } from "./tipos";

const quem = (perfil: Perfil, acessos: string[] = []): Quem => ({ perfil, acessos });
const PAINEL = "https://painel.test";
const contrato = {
  id: "k1",
  imovel: "Casa de teste",
  status: "ativo",
  proprietario: { nome: "Dona Teste", doc: "123.456.789-09", pix: "chave-secreta", rg: "998877", contas: [{ banco: "756", agencia: "1234", conta: "55555" }] },
  inquilino: { nome: "Inquilino Teste", doc: "12345678909", tel: "62999990000" },
};
const linhas: Registro[] = [
  { colecao: "contratos", id: "k1", dados: contrato },
  { colecao: "minutas", id: "m1", dados: { id: "m1", titulo: "Minuta comum" } },
  { colecao: "minutas", id: "m2", dados: { id: "m2", titulo: "Notificação", despejoId: "d1" } },
  { colecao: "fichas", id: "f1", dados: { id: "f1", cpf: "12345678909", conta: "999" } },
];
const listar = (q: Quem, entrada: Record<string, unknown>, l = linhas) => {
  const p = lerPedidoIa("listar", entrada);
  if ("erro" in p || p.ferramenta !== "listar") throw new Error("pedido inválido");
  return verLista(q, l, p, PAINEL);
};

describe("o que sai para a IA", () => {
  it("tira conta no banco, Pix, RG, arquivo e mascara o CPF, em qualquer nível", () => {
    const t = JSON.stringify(limpar({ ...contrato, obs: "CPF 987.654.321-00", foto: "x", anexo: { chave: "doc/abc.pdf", nome: "a.pdf" }, img: "data:image/png;base64,AAAA" }));
    for (const segredo of ["chave-secreta", "998877", '1234"', "55555", "123.456.789-09", "12345678909", "987.654.321-00", "doc/abc.pdf", "base64"])
      expect(t).not.toContain(segredo);
    expect(t).toContain("***.456.789-**");
    expect(t).toContain("a.pdf");
  });
  it("na parte de um repasse sai o valor, não a conta; no lançamento, o nome do banco fica", () => {
    expect(limpar({ partes: [{ nome: "A", pix: "p", conta: "Banco 1 ag 2", valor: 10 }] })).toEqual({ partes: [{ nome: "A", valor: 10 }] });
    expect(limpar({ conta: "Inter", valor: 1 })).toEqual({ conta: "Inter", valor: 1 });
  });
  it("código de 11 números e telefone não viram CPF", () => {
    expect(limpar({ tel: "62999990000", codigo: "12345678901" })).toEqual({ tel: "62999990000", codigo: "12345678901" });
  });
});

describe("permissão", () => {
  it("cada perfil só enxerga as próprias seções, e RH não existe para a IA", () => {
    expect(secoesDe(quem("marketing"))).not.toContain("contratos_locacao");
    expect(secoesDe(quem("locacao"))).toContain("contratos_locacao");
    expect(JSON.stringify(secoesDe(quem("socios")))).not.toMatch(/fichas|usuarios|senhas/);
    expect(verRegistro(quem("socios"), linhas, { ferramenta: "abrir", id: "f1" }, PAINEL)).toHaveProperty("erro");
  });
  it("sem acesso, listar vem vazio e abrir responde como se não existisse", () => {
    expect(listar(quem("marketing"), { secao: "contratos_locacao" }).total).toBe(0);
    const negado = verRegistro(quem("marketing"), linhas, { ferramenta: "abrir", id: "k1" }, PAINEL);
    expect(negado).toEqual(verRegistro(quem("marketing"), linhas, { ferramenta: "abrir", id: "nada" }, PAINEL));
    expect(verBusca(quem("marketing"), linhas, "Casa de teste", PAINEL).telas).toEqual([]);
  });
  it("a minuta do despejo segue o caso", () => {
    const ids = (p: Perfil) => listar(quem(p), { secao: "minutas" }).itens.map((i) => i.id);
    expect(ids("comercial")).toEqual(["m1"]);
    expect(ids("administrativo")).toEqual(["m2"]);
    expect(ids("juridico")).toEqual(["m1", "m2"]);
  });
});

describe("listar, buscar e abrir", () => {
  it("filtra, escolhe campos e leva à tela", () => {
    expect(listar(quem("locacao"), { secao: "contratos_locacao", filtros: { "inquilino.nome": "Inquilino Teste" }, campos: ["status", "inquilino.nome"] }).itens).toEqual([
      { id: "k1", status: "ativo", "inquilino.nome": "Inquilino Teste" },
    ]);
    expect(verRegistro(quem("locacao"), linhas, { ferramenta: "abrir", id: "k1" }, PAINEL)).toMatchObject({
      achados: [{ secao: "contratos_locacao", tela: `${PAINEL}/locacao?c=k1` }],
    });
    expect(verBusca(quem("locacao"), linhas, "casa teste", PAINEL).telas).toMatchObject([{ total: 1 }]);
  });
  it("filtro não serve para adivinhar o que foi tirado", () => {
    expect(listar(quem("locacao"), { secao: "contratos_locacao", filtros: { "proprietario.pix": "chave-secreta" } }).total).toBe(0);
    expect(listar(quem("locacao"), { secao: "contratos_locacao", busca: "chave-secreta" }).total).toBe(0);
  });
  it("divide em páginas com o total certo", () => {
    const muitos = Array.from({ length: POR_PAGINA + 1 }, (_, i) => ({ colecao: "contratos", id: `c${i}`, dados: { id: `c${i}` } }));
    expect(listar(quem("socios"), { secao: "contratos_locacao", pagina: 2 }, muitos)).toMatchObject({ total: POR_PAGINA + 1, paginas: 2, itens: [{ id: `c${POR_PAGINA}` }] });
  });
  it("recusa seção, id, mês e ferramenta fora do esperado", () => {
    expect(lerPedidoIa("listar", { secao: "fichas" })).toHaveProperty("erro");
    expect(lerPedidoIa("listar", { secao: "constructor" })).toHaveProperty("erro");
    expect(lerPedidoIa("abrir", { id: "a&colecao=eq.x" })).toHaveProperty("erro");
    expect(lerPedidoIa("financeiro_do_mes", { mes: "2026-13" })).toHaveProperty("erro");
    expect(lerPedidoIa("apagar", {})).toHaveProperty("erro");
    expect(resumoPedidoIa("Ana", { ferramenta: "buscar", termo: "12345678909" })).toBe("Ana: buscou “***.456.789-**”");
  });
});

describe("quem pode se conectar", () => {
  it("só os endereços conhecidos recebem o código", () => {
    expect(aplicativoDaVolta("https://claude.ai/api/mcp/auth_callback")).toBe("Claude");
    expect(aplicativoDaVolta("http://localhost:3118/callback")).toContain("computador");
    for (const ruim of [
      "https://claude.ai.golpe.com/x",
      "https://golpe.com/?u=claude.ai",
      "http://claude.ai/x",
      "https://claude.ai@golpe.com/",
      "https://claude.ai:8443/",
      "javascript:alert(1)",
      "",
      null,
    ])
      expect(aplicativoDaVolta(ruim)).toBeNull();
  });
  it("a volta depois de entrar nunca é um endereço livre", () => {
    expect(voltaDaEntrada("abcd-1234")).toBe("/autorizar?authorization_id=abcd-1234");
    for (const ruim of ["//golpe.com", "https://golpe.com", "a&b=cdefgh", null]) expect(voltaDaEntrada(ruim)).toBe("/");
  });
});
