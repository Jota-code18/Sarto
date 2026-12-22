import { describe, expect, it } from "vitest";
import { podeAprovar } from "./acesso";
import { APROVADO, CONTAS, titulo } from "./exemplo.fixture";
import { baixar } from "./lancamentos";
import * as linha from "./linhas";
import { montarMes, titulosDoMes } from "./painel";
import { lerPedido } from "./pedidos";
import type { Compromisso } from "./tipos";

const TUDO = { areas: ["administrativo", "locacao", "vendas"] as const, veTudo: true, aprova: ["administrativo", "locacao", "vendas"] as const };
const acesso = (x: Partial<{ areas: string[]; veTudo: boolean; aprova: string[] }> = {}) => ({ ...TUDO, ...x }) as Parameters<typeof montarMes>[3];

const fixa: Compromisso = {
  id: "aluguel",
  lado: "pagar",
  descricao: "Aluguel",
  area: "administrativo",
  contaId: "sistemas",
  valor: 50000,
  freq: "mensal",
  inicio: "2026-12-10",
  aprovado: APROVADO,
};

describe("a tela do mês", () => {
  it("o compromisso só vira título até o mês de hoje: olhar 2027 não cria conta de 2027", () => {
    expect(titulosDoMes([fixa], [], "2027-03", "2026-12-17").map((t) => t.id)).toEqual(["aluguel.1"]);
    expect(titulosDoMes([fixa], [], "2026-12", "2027-02-01").map((t) => t.id)).toEqual(["aluguel.1"]);
    // a vez que já virou título não nasce de novo, e nasce aprovada como o compromisso
    const [t] = titulosDoMes([fixa], [], "2027-02", "2027-02-01").slice(-1);
    expect(t).toMatchObject({ id: "aluguel.3", vencimento: "2027-02-10", aprovado: APROVADO });
    expect(titulosDoMes([fixa], [t], "2027-02", "2027-02-01").map((x) => x.id)).toEqual(["aluguel.1", "aluguel.2"]);
  });

  it("dezembro mostra só dezembro; atrasado fica à parte e 2027 só em Próximos meses", () => {
    const titulos = [
      titulo({ id: "nov", vencimento: "2026-11-20", competencia: "2026-11" }),
      titulo({ id: "dez", vencimento: "2026-12-10" }),
      titulo({ id: "jan", vencimento: "2027-01-10", competencia: "2027-01" }),
    ];
    const p = montarMes({ contas: CONTAS, titulos, eventos: [], compromissos: [] }, "2026-12", "2026-12-05", acesso());
    expect(p.vence.pagar.map((t) => t.id)).toEqual(["dez"]);
    expect(p.vence.atrasados.map((t) => t.id)).toEqual(["nov"]);
    expect(p.previsao?.map((m) => [m.mes, m.aSair])).toEqual([
      ["2026-12", 20000],
      ["2027-01", 10000],
      ["2027-02", 0],
      ["2027-03", 0],
      ["2027-04", 0],
      ["2027-05", 0],
    ]);
  });

  it("quem vê uma área só não vê banco, saldo, caixa nem conta de outra área", () => {
    const titulos = [titulo({ id: "adm" }), titulo({ id: "loc", area: "locacao" })];
    const pago = baixar(titulo({ id: "pago", area: "administrativo" }), { contaId: "banco:a", data: "2026-12-03", por: "S" }, CONTAS);
    const l = { contas: CONTAS, titulos, eventos: [pago], compromissos: [fixa] };
    const loc = montarMes(l, "2026-12", "2026-12-05", acesso({ areas: ["locacao"], veTudo: false, aprova: ["locacao"] }));
    expect(loc.vence.pagar.map((t) => t.id)).toEqual(["loc"]);
    expect(loc.bancos).toEqual([]);
    expect(loc.caixa).toBeNull();
    expect(loc.previsao).toBeNull();
    expect(loc.compromissos).toEqual([]);
    expect(loc.resultado.totais.realizado).toBe(0);
    const tudo = montarMes(l, "2026-12", "2026-12-05", acesso());
    expect(tudo.bancos.find((b) => b.id === "banco:a")?.saldo).toBe(-10000);
    expect(tudo.caixa?.sarto.saiu).toBe(10000);
    // a categoria do formulário não oferece banco, cartão nem empréstimo
    expect(tudo.categorias.some((c) => c.id.startsWith("banco:") || c.id.startsWith("cartao:") || c.id.startsWith("emprestimo:"))).toBe(false);
  });

  it("aprova conta: sócio, administrativo e a locação na área dela; o comercial não", () => {
    expect(podeAprovar("socios", [], "vendas")).toBe(true);
    expect(podeAprovar("administrativo", [], "locacao")).toBe(true);
    expect(podeAprovar("locacao", ["financeiro"], "locacao")).toBe(true);
    expect(podeAprovar("locacao", ["financeiro"], "administrativo")).toBe(false);
    expect(podeAprovar("locacao", [], "locacao")).toBe(false);
    expect(podeAprovar("comercial", ["financeiro"], "vendas")).toBe(false);
  });
});

describe("pedidos à rota do financeiro", () => {
  const conta = { acao: "conta", lado: "pagar", descricao: " Sistema ", area: "administrativo", contaId: "sistemas", valor: 12345, vencimento: "2026-12-10" };
  it("aceita só os campos esperados e devolve sempre no mesmo formato", () => {
    expect(lerPedido({ ...conta, perfil: "socios", aprovado: { por: "eu" } })).toEqual({ ...conta, descricao: "Sistema", competencia: "2026-12" });
  });
  it("recusa valor quebrado, negativo, data impossível e área inventada", () => {
    expect(lerPedido({ ...conta, valor: 10.5 })).toEqual({ erro: "Valor inválido" });
    expect(lerPedido({ ...conta, valor: -1 })).toEqual({ erro: "Valor inválido" });
    expect(lerPedido({ ...conta, valor: "100" })).toEqual({ erro: "Valor inválido" });
    expect(lerPedido({ ...conta, vencimento: "2026-02-30" })).toEqual({ erro: "Vencimento inválido" });
    expect(lerPedido({ ...conta, area: "diretoria" })).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ ...conta, competencia: "2026-13" })).toEqual({ erro: "Mês de referência inválido" });
    expect(lerPedido({ ...conta, obs: "x".repeat(2001) })).toEqual({ erro: "Algum campo passou do tamanho" });
    expect(lerPedido([conta])).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ acao: "apagar-tudo" })).toEqual({ erro: "Pedido inválido" });
  });
  it("pagar precisa do id do pedido, para o reenvio não pagar duas vezes", () => {
    const pagar = { acao: "pagar", id: "t1", contaId: "banco:a", data: "2026-12-10" };
    expect(lerPedido(pagar)).toEqual({ erro: "Pedido inválido" });
    const pedido = "0b8f7a52-6a1e-4d8e-9a59-2b3c4d5e6f70";
    expect(lerPedido({ ...pagar, pedido, juros: 150 })).toEqual({ ...pagar, pedido, juros: 150, multa: 0, desconto: 0 });
    expect(lerPedido({ ...pagar, pedido, multa: -1 })).toEqual({ erro: "Juros, multa ou desconto inválido" });
  });
  it("conta fixa: frequência conhecida; empréstimo precisa do número de parcelas", () => {
    const c = { acao: "compromisso", lado: "pagar", descricao: "Aluguel", area: "administrativo", contaId: "sistemas", valor: 100, freq: "mensal", inicio: "2026-12-10" };
    expect(lerPedido(c)).toEqual(c);
    expect(lerPedido({ ...c, freq: "diaria" })).toEqual({ erro: "Escolha de quanto em quanto tempo" });
    expect(lerPedido({ ...c, principal: 5000 })).toEqual({ erro: "Empréstimo precisa do número de parcelas" });
    expect(lerPedido({ ...c, vezes: 121 })).toEqual({ erro: "Número de vezes entre 1 e 120" });
  });
  it("transferência: dois bancos diferentes, valor inteiro e o id do pedido para não lançar duas vezes", () => {
    const pedido = "0b8f7a52-6a1e-4d8e-9a59-2b3c4d5e6f70";
    const tr = { acao: "transferir", de: "banco:a", para: "banco:b", valor: 599084, data: "2026-12-10", pedido };
    expect(lerPedido(tr)).toEqual(tr);
    expect(lerPedido({ ...tr, descricao: " Parcelas do empréstimo " })).toEqual({ ...tr, descricao: "Parcelas do empréstimo" });
    expect(lerPedido({ ...tr, pedido: undefined })).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ ...tr, para: "banco:a" })).toEqual({ erro: "Escolha dois bancos diferentes" });
    expect(lerPedido({ ...tr, para: "" })).toEqual({ erro: "Escolha os dois bancos" });
    expect(lerPedido({ ...tr, valor: 0 })).toEqual({ erro: "Valor inválido" });
    expect(lerPedido({ ...tr, data: "2026-12-32" })).toEqual({ erro: "Data inválida" });
    expect(lerPedido({ ...tr, por: "Pedro" })).toEqual(tr);
  });

  it("classificar: ids de movimento, até 100 de uma vez, sem repetir, e a categoria", () => {
    const pedido = "0b8f7a52-6a1e-4d8e-9a59-2b3c4d5e6f70";
    const m = "3b184c90-27c6-4b36-80d0-3d3b1bec4482";
    const cl = { acao: "classificar", eventos: [m, m], contaId: "sistemas", area: "administrativo", pedido };
    expect(lerPedido(cl)).toEqual({ ...cl, eventos: [m] });
    expect(lerPedido({ ...cl, eventos: [m, "nao-e-id"] })).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ ...cl, eventos: [] })).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ ...cl, eventos: Array(101).fill(m) })).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ ...cl, contaId: "" })).toEqual({ erro: "Escolha a categoria" });
    expect(lerPedido({ ...cl, area: "rh" })).toEqual({ erro: "Pedido inválido" });
    expect(lerPedido({ ...cl, eventos: [m], descricao: " Tarifa " })).toEqual({ ...cl, eventos: [m], descricao: "Tarifa" });
  });
});

describe("movimentos a classificar na tela do mês", () => {
  const mov = (id: string, data: string, valor: number) => ({
    id,
    tipo: "ajuste" as const,
    data,
    competencia: data.slice(0, 7),
    descricao: "Pix",
    area: "administrativo" as const,
    partidas: [
      { contaId: "banco:a", valor: -valor },
      { contaId: "a-classificar", valor },
    ],
    por: "Painel",
  });
  const eventos = [mov("nov", "2026-11-20", 100), mov("dez", "2026-12-03", 200)];

  it("quem vê tudo recebe a situação dos movimentos do mês e quantos faltam ao todo", () => {
    const p = montarMes({ contas: CONTAS, titulos: [], eventos, compromissos: [] }, "2026-12", "2026-12-18", acesso());
    expect(p.classificacao).toEqual({ dez: null });
    expect(p.aClassificar).toBe(2);
  });

  it("quem não vê tudo não recebe nada dos bancos", () => {
    const p = montarMes({ contas: CONTAS, titulos: [], eventos, compromissos: [] }, "2026-12", "2026-12-18", acesso({ areas: ["locacao"], veTudo: false, aprova: [] }));
    expect(p.classificacao).toEqual({});
    expect(p.aClassificar).toBe(0);
  });
});

describe("linhas do banco", () => {
  it("o mês volta a ser AAAA-MM, o valor grande vira número e o vazio some", () => {
    expect(
      linha.titulo({
        id: "t",
        lado: "pagar",
        descricao: "X",
        area: "vendas",
        quem_id: null,
        quem_nome: "Fulano",
        valor: "12345" as unknown as number,
        vencimento: "2026-12-10",
        competencia: "2026-12-01",
        situacao: "aberto",
        compromisso_id: null,
        vez: null,
        aprovado_em: null,
        aprovado_por: null,
        documento: null,
        obs: null,
        origem_tipo: null,
        origem_id: null,
        fin_titulo_partes: [{ conta_id: "sistemas", valor: 12345 }],
      }),
    ).toEqual({
      id: "t",
      lado: "pagar",
      descricao: "X",
      area: "vendas",
      quem: { nome: "Fulano" },
      valor: 12345,
      partes: [{ contaId: "sistemas", valor: 12345 }],
      vencimento: "2026-12-10",
      competencia: "2026-12",
      situacao: "aberto",
    });
    const ida = linha.linhaCompromisso({ ...fixa, principal: 100, vezes: 2 }, "S");
    expect(linha.compromisso({ ...ida, dia: null, encerrado_em: null })).toEqual({ ...fixa, principal: 100, vezes: 2 });
  });
});
