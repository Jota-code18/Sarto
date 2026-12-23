import { describe, expect, it } from "vitest";
import type { Empreendimento, ReservaLancamento } from "../tipos";
import {
  COMISSAO_PADRAO,
  comissaoDa,
  comissoesLancadas,
  ehComissao,
  erroDaRegra,
  esperamComissao,
  impedeComissao,
  MAX_VEZES,
  parcelasDaComissao,
  regraDa,
  repassesDa,
  titulosDaComissao,
} from "./comissao";
import { CONTAS } from "./exemplo.fixture";
import { somar } from "./dinheiro";
import { baixar } from "./lancamentos";
import { venceNoMes } from "./mes";
import { montarMes } from "./painel";
import type { Titulo } from "./tipos";

// empreendimento, pessoas e valores inventados
const e: Empreendimento = { id: "e1", nome: "Torre Teste", incorporadora: "Construtora Teste", obs: "", criadoEm: "2026-12-01" };
const reserva = (x: Partial<ReservaLancamento> = {}): ReservaLancamento => ({
  id: "r1",
  empreendimento: "e1",
  unidade: "702",
  cliente: "Ana Exemplo Teste",
  cpf: "12345678909",
  telefone: "",
  email: "",
  vaga: "",
  opcao: "",
  obs: "",
  criadoEm: "2026-12-01",
  versao: "V1",
  bloco: "",
  colunas: ["Entrada 10%", "Valor final"],
  valores: [20000, 200000],
  confirmada: { em: "2026-12-01T12:00:00.000Z", por: "Igor" },
  corretorId: "c1",
  promessaEm: "2026-12-10",
  ...x,
});
const corretor = { id: "c1", nome: "Corretora Teste" };
const venda = (x: Partial<ReservaLancamento> = {}, emp = e) => ({ reserva: reserva(x), empreendimento: emp, corretor });
const lancar = (vezes = 3, titulos: Titulo[] = [], x: Partial<ReservaLancamento> = {}) => titulosDaComissao(venda(x), vezes, "2027-01-31", titulos);
const com = (ts: Titulo[], id: string, x: Partial<Titulo>) => ts.map((t) => (t.id === id ? { ...t, ...x } : t));

describe("conta da comissão", () => {
  it("5% do valor final guardado na reserva: 60% do corretor, 10% do gestor e o resto da Sarto", () => {
    expect(comissaoDa(reserva(), COMISSAO_PADRAO)).toEqual({ total: 1000000, corretor: 600000, gestor: 100000, sarto: 300000 });
    expect(comissaoDa(reserva({ valores: [0, 0] }), COMISSAO_PADRAO)).toEqual({ total: 0, corretor: 0, gestor: 0, sarto: 0 });
  });
  it("com desconto, conta sobre o preço que o cliente paga", () => {
    const desconto = { nome: "À vista", tipo: "vista" as const, pct: 10 };
    expect(comissaoDa(reserva({ desconto }), COMISSAO_PADRAO)).toEqual({ total: 900000, corretor: 540000, gestor: 90000, sarto: 270000 });
  });
  it("não perde centavo na divisão nem nas parcelas", () => {
    const d = comissaoDa(reserva({ valores: [0, 123456.79] }), COMISSAO_PADRAO);
    expect(d.total).toBe(617284);
    expect(d.corretor + d.gestor + d.sarto).toBe(d.total);
    const ps = parcelasDaComissao(d, 7, "2027-01-31");
    for (const k of ["total", "corretor", "gestor", "sarto"] as const) expect(somar(ps.map((p) => p[k]))).toBe(d[k]);
    // uma por mês, sem estourar fevereiro nem ficar presa no dia 28
    expect(ps.slice(0, 3).map((p) => p.vencimento)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("cada lançamento pode ter os próprios percentuais; o que falta no cadastro vem do padrão", () => {
    expect(regraDa(e)).toEqual({ pct: 5, corretor: 60, gestor: 10 });
    expect(regraDa({ comissao: { pct: 4 } })).toEqual({ pct: 4, corretor: 60, gestor: 10 });
    expect(comissaoDa(reserva(), { pct: 4, corretor: 50, gestor: 0 })).toEqual({ total: 800000, corretor: 400000, gestor: 0, sarto: 400000 });
  });
  it("percentual impossível não vira conta", () => {
    expect(erroDaRegra(COMISSAO_PADRAO)).toBeNull();
    expect(erroDaRegra({ pct: 100, corretor: 90, gestor: 10 })).toBeNull();
    expect(erroDaRegra({ pct: 0, corretor: 60, gestor: 10 })).toMatch(/maior que 0%/);
    expect(erroDaRegra({ pct: 101, corretor: 60, gestor: 10 })).toMatch(/até 100%/);
    expect(erroDaRegra({ pct: 5, corretor: 95, gestor: 10 })).toMatch(/mais de 100%/);
    expect(erroDaRegra({ pct: 5, corretor: -1, gestor: 10 })).toMatch(/Confira/);
    expect(erroDaRegra({ pct: Number.NaN, corretor: 60, gestor: 10 })).toMatch(/Confira/);
    expect(comissaoDa(reserva(), { pct: 5, corretor: 95, gestor: 10 }).total).toBe(0);
  });
});

describe("o que impede de lançar", () => {
  it("só com promessa assinada, corretor, valor e percentuais certos", () => {
    expect(impedeComissao(venda(), [])).toBeNull();
    expect(impedeComissao(venda({ promessaEm: undefined }), [])).toMatch(/promessa/);
    expect(impedeComissao(venda({ confirmada: undefined }), [])).toMatch(/promessa/);
    expect(impedeComissao(venda({ encerrada: { em: "2026-12-11T12:00:00.000Z", por: "Igor", motivo: "Cliente desistiu" } }), [])).toMatch(/promessa/);
    expect(impedeComissao({ ...venda(), corretor: null }, [])).toMatch(/corretor/);
    expect(impedeComissao(venda({ valores: [0, 0] }), [])).toMatch(/sem o valor/);
    expect(impedeComissao(venda({}, { ...e, comissao: { corretor: 99, gestor: 9 } }), [])).toMatch(/100% da comissão\. Ajuste em Editar cadastro/);
  });
  it("não lança duas vezes; a de outra reserva não atrapalha, e a cancelada libera", () => {
    const ts = lancar();
    expect(impedeComissao(venda(), ts)).toMatch(/já está no financeiro/);
    expect(impedeComissao(venda({ id: "r2" }), ts)).toBeNull();
    expect(
      impedeComissao(
        venda(),
        ts.map((t) => ({ ...t, situacao: "cancelado" as const })),
      ),
    ).toBeNull();
    // uma parcela recebida e o resto cancelado: a comissão existe
    expect(
      impedeComissao(
        venda(),
        ts.map((t) => ({ ...t, situacao: t.id === "com:r1:1:1" ? ("quitado" as const) : ("cancelado" as const) })),
      ),
    ).toMatch(/já está/);
  });
});

describe("títulos da comissão", () => {
  it("um a receber da incorporadora por parcela, com os dois repasses presos a ele", () => {
    const ts = lancar();
    expect(ts).toHaveLength(9);
    expect(ts[0]).toEqual({
      id: "com:r1:1:1",
      lado: "receber",
      descricao: "Comissão 1/3: unidade 702, Torre Teste",
      area: "vendas",
      quem: { nome: "Construtora Teste" },
      valor: 333334,
      partes: [{ contaId: "comissao-venda-lancamento", valor: 333334 }],
      vencimento: "2027-01-31",
      competencia: "2027-01",
      situacao: "aberto",
      origem: { tipo: "reserva", id: "r1" },
    });
    expect(ts[1]).toMatchObject({
      id: "com:r1:1:1:corretor",
      lado: "pagar",
      descricao: "Repasse ao corretor 1/3: unidade 702, Torre Teste",
      quem: { nome: "Corretora Teste" },
      valor: 200000,
      partes: [{ contaId: "comissoes-corretores-venda", valor: 200000 }],
      origem: { tipo: "comissao", id: "com:r1:1:1" },
      vinculos: [{ tipo: "corretor", id: "c1" }],
    });
    expect(ts[2]).toMatchObject({ id: "com:r1:1:1:gestor", quem: { nome: "Igor" }, partes: [{ contaId: "comissao-gestao" }] });
    // repasse nasce sem aprovação: quem aprova é a direção, depois que a parcela entra
    expect(ts.some((t) => t.aprovado)).toBe(false);
    expect(ts[8].vencimento).toBe("2027-03-31");
  });
  it("à vista não numera, e quem não recebe nada não vira conta", () => {
    const ts = titulosDaComissao(venda({}, { ...e, incorporadora: "", comissao: { gestor: 0 } }), 1, "2027-01-10", []);
    expect(ts.map((t) => t.descricao)).toEqual(["Comissão: unidade 702, Torre Teste", "Repasse ao corretor: unidade 702, Torre Teste"]);
    expect(ts[0].quem?.nome).toBe("Torre Teste");
  });
  it("o mesmo pedido dá os mesmos ids; depois de cancelada, é outra vez", () => {
    const uma = lancar();
    expect(lancar().map((t) => t.id)).toEqual(uma.map((t) => t.id));
    const deNovo = lancar(
      1,
      uma.map((t) => ({ ...t, situacao: "cancelado" as const })),
    );
    expect(deNovo.map((t) => t.id)).toEqual(["com:r1:2:1", "com:r1:2:1:corretor", "com:r1:2:1:gestor"]);
  });
  it("todas as contas usadas existem no plano, e a baixa fecha", () => {
    const [receber, doCorretor] = lancar(1);
    const e1 = baixar(receber, { contaId: "banco:a", data: "2027-01-31", por: "S" }, CONTAS);
    expect(somar(e1.partidas.map((p) => p.valor))).toBe(0);
    const e2 = baixar({ ...doCorretor, aprovado: { em: "2027-01-31T12:00:00.000Z", por: "S" } }, { contaId: "banco:a", data: "2027-01-31", por: "S" }, CONTAS);
    expect(e2.partidas).toContainEqual({ contaId: "comissoes-corretores-venda", valor: 600000 });
  });
  it("nome comprido é cortado no tamanho do banco, e só o corretor fica vinculado", () => {
    const longo = "N".repeat(250);
    const [receber, doCorretor, doGestor] = titulosDaComissao(
      { reserva: reserva(), empreendimento: { ...e, nome: longo, incorporadora: longo }, corretor: { id: "c1", nome: longo } },
      1,
      "2027-01-10",
      [],
    );
    for (const x of [receber, doCorretor]) {
      expect(x.descricao).toHaveLength(200);
      expect(x.quem?.nome).toHaveLength(120);
    }
    expect(doGestor.vinculos).toBeUndefined();
  });
  it("título de outra origem com o mesmo id não se mistura", () => {
    const ts = lancar(1);
    const outra: Titulo = { ...ts[0], id: "outra", origem: { tipo: "locacao", id: "r1" } };
    expect(impedeComissao(venda(), [outra])).toBeNull();
    expect(repassesDa("com:r1:1:1", [...ts, { ...ts[1], id: "outro", origem: { tipo: "locacao", id: "com:r1:1:1" } }])).toHaveLength(2);
    expect(esperamComissao([{ ...ts[1], origem: { tipo: "locacao", id: "sumiu" } }]).size).toBe(0);
  });
  it("no limite de parcelas, os ids cabem no banco", () => {
    const ts = lancar(MAX_VEZES, [], { id: "a".repeat(40) });
    expect(ts).toHaveLength(MAX_VEZES * 3);
    for (const t of ts) expect(t.id).toMatch(/^[A-Za-z0-9_.:-]{1,80}$/);
  });
});

describe("o repasse espera a comissão entrar", () => {
  it("fica travado até a parcela dele ser recebida, e volta a travar com o estorno", () => {
    const ts = lancar();
    expect(esperamComissao(ts).size).toBe(6);
    const recebida = com(ts, "com:r1:1:1", { situacao: "quitado" });
    expect([...esperamComissao(recebida)]).toEqual(ts.filter((t) => t.lado === "pagar" && t.origem?.id !== "com:r1:1:1").map((t) => t.id));
    expect(esperamComissao(com(recebida, "com:r1:1:1", { situacao: "aberto" })).size).toBe(6);
    expect(repassesDa("com:r1:1:1", ts).map((t) => t.id)).toEqual(["com:r1:1:1:corretor", "com:r1:1:1:gestor"]);
    expect(ts.filter(ehComissao)).toHaveLength(3);
  });
  it("conta comum não espera nada", () => {
    const comum: Titulo = { ...lancar(1)[1], id: "x", origem: undefined };
    expect(esperamComissao([comum]).size).toBe(0);
  });
  it("na tela do mês, o repasse que espera não conta como atrasado; a comissão que não entrou, sim", () => {
    const ts = lancar();
    const v = venceNoMes(ts, "2027-03", esperamComissao(ts));
    expect(v.atrasados.map((t) => t.id)).toEqual(["com:r1:1:1", "com:r1:1:2"]);
    expect(v.totais.atrasadoPagar).toBe(0);
    expect(v.pagar).toHaveLength(2);
    const p = montarMes({ contas: CONTAS, titulos: ts, eventos: [], compromissos: [] }, "2027-03", "2027-03-05", { areas: ["vendas"], veTudo: false, aprova: [] });
    expect(p.espera).toHaveLength(6);
    expect(p.vence.atrasados).toHaveLength(2);
  });
});

describe("o que a tela mostra", () => {
  it("cada parcela com o que entrou e a quem se paga; cancelada fica de fora", () => {
    let ts = lancar();
    ts = com(ts, "com:r1:1:1", { situacao: "quitado" });
    ts = com(ts, "com:r1:1:1:corretor", { situacao: "quitado" });
    for (const id of ["com:r1:1:3", "com:r1:1:3:corretor", "com:r1:1:3:gestor"]) ts = com(ts, id, { situacao: "cancelado" });
    const x = comissoesLancadas([...ts].reverse());
    expect(Object.keys(x)).toEqual(["r1"]);
    expect(x.r1.map((p) => [p.vencimento, p.valor, p.recebida])).toEqual([
      ["2027-01-31", 333334, true],
      ["2027-02-28", 333333, false],
    ]);
    expect(x.r1[0].repasses).toEqual(
      expect.arrayContaining([
        { papel: "corretor", nome: "Corretora Teste", valor: 200000, pago: true },
        { papel: "gestor", nome: "Igor", valor: 33334, pago: false },
      ]),
    );
  });
});
