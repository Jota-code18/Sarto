import { describe, expect, it } from "vitest";
import {
  aPedir,
  atualizarNoFinanceiro,
  avisoDaGarantia,
  cobrancaDesatualizada,
  comDetalhe,
  comPedido,
  condominioDoMes,
  contaDoMes,
  descontoDoDono,
  emAtraso,
  encargo,
  encargosDoFinanceiro,
  encargosDoMes,
  historicoDeAtraso,
  idNoFinanceiro,
  linhasParaPagar,
  paraContasPagar,
  quemPaga,
  repasseDesatualizado,
  segundaVia,
  temConta,
  textoPedido,
} from "./encargos";
import { alertasContrato, calcularRepasse, gerarCobrancas } from "./locacao";
import { cob, k, rep } from "./locacao.fixture";
import { REGRAS } from "./regras";
import type { ContaInquilino, ContaTipo, ContaDetalhe } from "./tipos";

const REF = "2026-12-22";
const conta = (contratoId: string, comp: string, detalhes: Partial<Record<ContaTipo, ContaDetalhe>>, itens: ContaInquilino["itens"] = {}): ContaInquilino => ({
  id: `${contratoId}-${comp}`,
  contratoId,
  comp,
  itens,
  detalhes,
});
const sit = (c: ContaInquilino[], tipo: ContaTipo = "agua", p = {}) => encargo(k("a", p), tipo, "2026-12", c, REF).sit;

describe("situação da conta", () => {
  it("o vencimento que passa vira atraso sozinho; no dia ainda está em dia", () => {
    expect(sit([])).toBe("sem");
    expect(sit([conta("a", "2026-12", { agua: { vencimento: REF } })])).toBe("a_vencer");
    expect(sit([conta("a", "2026-12", { agua: { vencimento: "2026-12-21" } })])).toBe("atrasada");
    expect(sit([conta("a", "2026-12", { agua: { vencimento: "2026-12-01", pagoEm: "2026-12-05" } })])).toBe("paga");
    expect(sit([conta("a", "2026-12", { agua: { valor: 90 } })])).toBe("a_vencer");
    expect(sit([conta("a", "2026-12", {}, { agua: "pendente" })])).toBe("pedida");
    expect(sit([conta("a", "2026-12", {}, { agua: "atrasada" })])).toBe("atrasada");
    expect(sit([conta("a", "2026-12", {}, { agua: "ok" })])).toBe("paga");
  });
  it("conta os dias de atraso", () => {
    expect(encargo(k("a"), "agua", "2026-12", [conta("a", "2026-12", { agua: { vencimento: "2026-12-12" } })], REF).dias).toBe(10);
  });
  it("IPTU em cota única vale para os outros meses do mesmo ano, e só para eles", () => {
    const c = [conta("a", "2026-02", { iptu: { anual: true, pagoEm: "2026-02-10", vencimento: "2026-02-10" } })];
    expect(encargo(k("a"), "iptu", "2026-12", c, REF)).toMatchObject({ sit: "paga", cotaUnica: "2026-02" });
    expect(encargo(k("a"), "iptu", "2027-01", c, REF).sit).toBe("sem");
    expect(encargo(k("b"), "iptu", "2026-12", c, REF).sit).toBe("sem");
    expect(sit([conta("a", "2026-02", { iptu: { anual: true, vencimento: "2026-02-10" } })], "iptu")).toBe("sem");
    // o mês já pedido também fica quitado, e a cota única do IPTU não quita a água
    expect(sit([...c, conta("a", "2026-12", {}, { iptu: "pendente" })], "iptu")).toBe("paga");
    expect(sit(c)).toBe("sem");
  });
  it("condomínio só onde há valor ou administradora; o que foi marcado no contrato vale mais", () => {
    expect(sit([], "condominio")).toBe("nao_tem");
    expect(sit([], "condominio", { condominio: 300 })).toBe("sem");
    expect(temConta(k("a", { codigos: { administradora: "Exemplo" } }), "condominio")).toBe(true);
    expect(temConta(k("a", { condominio: 300, contas: { condominio: false } }), "condominio")).toBe(false);
    expect(temConta(k("a", { contas: { agua: false } }), "agua")).toBe(false);
    // conta registrada aparece mesmo assim
    expect(sit([conta("a", "2026-12", { condominio: { valor: 10, vencimento: "2027-01-10" } })], "condominio")).toBe("a_vencer");
  });
  it("quem paga segue o contrato: água e energia são sempre do inquilino", () => {
    expect(quemPaga(k("a"), "condominio")).toBe("inquilino");
    expect(quemPaga(k("a", { encargos: "no_boleto" }), "condominio")).toBe("sarto");
    expect(quemPaga(k("a", { encargos: "inclusos" }), "iptu")).toBe("sarto");
    expect(quemPaga(k("a", { encargosNoBoleto: true }), "iptu")).toBe("sarto");
    expect(quemPaga(k("a", { encargos: "inclusos" }), "energia")).toBe("inquilino");
  });
});

describe("registro da conta", () => {
  it("o id é o contrato e o mês: gravar de novo não duplica", () => {
    expect(contaDoMes("a", "2026-12", []).id).toBe("a-2026-12");
    const antiga = conta("a", "2026-12", {});
    antiga.id = "velho";
    expect(contaDoMes("a", "2026-12", [antiga]).id).toBe("velho");
  });
  it("a marca antiga acompanha o pagamento", () => {
    const ci = contaDoMes("a", "2026-12", []);
    const paga = comDetalhe(ci, "agua", { valor: 80, pagoEm: "2026-12-10" });
    expect(paga.itens.agua).toBe("ok");
    const aberta = comDetalhe(paga, "agua", { valor: 80, pagoEm: "", doDono: 0, anual: false });
    expect(aberta.itens.agua).toBeUndefined();
    expect(aberta.detalhes?.agua).toEqual({ valor: 80 });
    expect(comDetalhe(aberta, "agua", {}).detalhes).toEqual({});
    expect(comDetalhe({ ...ci, itens: { agua: "pendente" } }, "agua", { valor: 80 }).itens.agua).toBe("pendente");
    // mexer na água não apaga a marca das outras contas
    expect(comDetalhe({ ...ci, itens: { energia: "ok" } }, "agua", { pagoEm: "2026-12-10" }).itens).toEqual({ energia: "ok", agua: "ok" });
  });
  it("pede só o que o inquilino paga e ainda não apareceu", () => {
    const x = k("a", { encargos: "no_boleto", condominio: 300 });
    const c = [conta("a", "2026-12", { agua: { pagoEm: "2026-12-10" } })];
    expect(comPedido(x, "2026-12", c, REF)).toMatchObject({ pedidoEm: REF, itens: { energia: "pendente" } });
    expect(Object.keys(comPedido(x, "2026-12", c, REF).itens)).toEqual(["energia"]);
    expect(aPedir(encargosDoMes(x, "2026-12", c, REF)).map((e) => e.tipo)).toEqual(["energia"]);
  });
  it("a mensagem diz o que está em atraso e o que falta mandar", () => {
    const x = k("a", { inquilino: { nome: "Teste Exemplo", doc: "", tel: "", email: "" } });
    const c = [conta("a", "2026-12", { agua: { valor: 80, vencimento: "2026-12-10" } })];
    const t = textoPedido(x, aPedir(encargosDoMes(x, "2026-12", c, REF))).replace(/\s/g, " ");
    expect(t).toContain("Olá, Teste.");
    expect(t).toContain("Está em atraso: água de R$ 80,00, vencida em 10/12/2026.");
    expect(t).toContain("comprovantes de dez/26: IPTU, água e energia?");
    const duas = [conta("a", "2026-12", { agua: { valor: 80, vencimento: "2026-12-10" }, energia: { valor: 90, vencimento: "2026-12-11" } })];
    expect(textoPedido(x, aPedir(encargosDoMes(x, "2026-12", duas, REF)))).toContain("Estão em atraso: água");
  });
});

describe("carteira", () => {
  const ks = [k("a"), k("b")];
  const cs = [
    conta("a", "2026-11", { agua: { vencimento: "2026-11-10", valor: 50 }, energia: { vencimento: "2026-11-10", pagoEm: "2026-11-15" } }),
    conta("b", "2026-11", { agua: { vencimento: "2026-11-10", pagoEm: "2026-11-10" }, energia: { vencimento: "2026-11-05" } }),
    conta("fora", "2026-11", { agua: { vencimento: "2026-01-01" } }),
  ];
  it("lista os atrasos de todos os meses, do mais antigo", () => {
    expect(emAtraso(ks, cs, REF).map((e) => `${e.k.id} ${e.tipo}`)).toEqual(["b energia", "a agua"]);
  });
  it("histórico: atrasou quem pagou depois do vencimento ou ainda deve", () => {
    const h = historicoDeAtraso(ks, cs, "2026-12", 2, REF);
    expect(h).toEqual([
      { comp: "2026-11", total: 4, atrasou: 3, pct: 75 },
      { comp: "2026-12", total: 0, atrasou: 0, pct: 0 },
    ]);
    // paga sem vencimento anotado não conta como atraso
    expect(historicoDeAtraso([k("a")], [conta("a", "2026-12", { agua: { pagoEm: "2026-12-10" } })], "2026-12", 1, REF)).toEqual([
      { comp: "2026-12", total: 1, atrasou: 0, pct: 0 },
    ]);
  });
});

describe("valor real no boleto e no repasse", () => {
  const real = [conta("a", "2026-12", { condominio: { valor: 530, doDono: 80 } })];
  it("no boleto: entra o condomínio do mês, sem a parte do proprietário, mais o IPTU do contrato", () => {
    const x = k("a", { encargos: "no_boleto", condominio: 400, iptuMensal: 50 });
    const g = (c: ContaInquilino[]) => gerarCobrancas([x], [], "2026-12", () => "x", c)[0].encargos;
    expect(g([])).toBe(450);
    expect(g(real)).toBe(500);
    expect(g([conta("a", "2026-11", { condominio: { valor: 900 } })])).toBe(450);
    expect(gerarCobrancas([k("a", { condominio: 400, iptuMensal: 50 })], [], "2026-12", () => "x", real)[0].encargos).toBe(0);
  });
  it("a parte do proprietário vira desconto no repasse dele, só com o condomínio no boleto", () => {
    expect(descontoDoDono(k("a", { encargos: "no_boleto" }), real[0])).toEqual({ valor: 80, motivo: "Condomínio: parte do proprietário (obra, fundo de reserva)" });
    expect(descontoDoDono(k("a", { encargos: "inclusos" }), real[0]).valor).toBe(0);
    expect(descontoDoDono(k("a"), real[0])).toEqual({ valor: 0, motivo: "" });
    // nunca passa do valor da conta
    expect(descontoDoDono(k("a", { encargos: "no_boleto" }), conta("a", "2026-12", { condominio: { valor: 50, doDono: 80 } })).valor).toBe(50);
  });
  it("inclusos: a conta inteira sai do repasse", () => {
    const x = k("a", { encargos: "inclusos", condominio: 400, iptuMensal: 50 });
    const c = cob("a", "2026-12", { pagoEm: "2026-12-10" });
    expect(calcularRepasse(c, x, REGRAS, 0, "", "r").encargos).toBe(450);
    const r = calcularRepasse(c, x, REGRAS, 0, "", "r", real[0]);
    expect(r).toMatchObject({ encargos: 580, bruto: 3000, taxa: 300, liquido: 2120 });
    expect(calcularRepasse(c, { ...x, encargos: "no_boleto" }, REGRAS, 0, "", "r", real[0]).encargos).toBeUndefined();
  });
  it("repasse calculado antes da conta: corrige enquanto espera aprovação; depois, só avisa a diferença", () => {
    const x = k("a", { encargos: "inclusos", condominio: 400, iptuMensal: 50 });
    const r = rep("a", "2026-12", { status: "calculado", encargos: 450, liquido: 2250 });
    expect(repasseDesatualizado(x, real[0], [r])).toEqual({ repasse: r, diferenca: 130, muda: { encargos: 580, liquido: 2120 } });
    expect(repasseDesatualizado(x, real[0], [{ ...r, status: "aprovado" }])?.muda).toBeUndefined();
    expect(repasseDesatualizado(x, real[0], [{ ...r, encargos: 580 }])).toBeNull();
    expect(repasseDesatualizado(x, real[0], [])).toBeNull();
    // condomínio no boleto: a parte do proprietário entra uma vez só
    const y = { ...x, encargos: "no_boleto" as const };
    const q = rep("a", "2026-12", { status: "calculado", descontos: 100, descontoMotivo: "Reparo", liquido: 2600 });
    const m = repasseDesatualizado(y, real[0], [q])?.muda;
    expect(m).toEqual({ descontos: 180, liquido: 2520, descontoMotivo: "Reparo · Condomínio: parte do proprietário (obra, fundo de reserva)" });
    expect(repasseDesatualizado(y, real[0], [{ ...q, ...m }])).toBeNull();
  });
  it("mexe só na cobrança e no repasse deste contrato e deste mês", () => {
    const x = k("a", { encargos: "no_boleto", condominio: 400, iptuMensal: 50 });
    const outras = [cob("b", "2026-12", { encargos: 450 }), cob("a", "2026-11", { encargos: 450 })];
    expect(cobrancaDesatualizada(x, real[0], outras)).toBeNull();
    const certa = cob("a", "2026-12", { encargos: 450 });
    expect(cobrancaDesatualizada(x, real[0], [...outras, certa])?.cobranca).toBe(certa);
    const y = { ...x, encargos: "inclusos" as const };
    const alheios = [rep("b", "2026-12", { status: "calculado", encargos: 450 }), rep("a", "2026-11", { status: "calculado", encargos: 450 })];
    expect(repasseDesatualizado(y, real[0], alheios)).toBeNull();
    const meu = rep("a", "2026-12", { status: "calculado", encargos: 450 });
    expect(repasseDesatualizado(y, real[0], [...alheios, meu])?.repasse).toBe(meu);
  });
  it("sem parte do proprietário, o motivo do desconto não ganha texto", () => {
    const q = rep("a", "2026-12", { status: "calculado" });
    expect(repasseDesatualizado(k("a", { encargos: "no_boleto" }), conta("a", "2026-12", { condominio: { valor: 530 } }), [q])).toBeNull();
    const pago = { ...rep("a", "2026-12", { status: "pago", encargos: 450 }) };
    expect(repasseDesatualizado(k("a", { encargos: "inclusos", condominio: 400, iptuMensal: 50 }), real[0], [pago])).toEqual({ repasse: pago, diferenca: 130 });
    const semMotivo = rep("a", "2026-12", { status: "calculado", descontos: 0, descontoMotivo: "", liquido: 2700 });
    expect(repasseDesatualizado(k("a", { encargos: "no_boleto" }), real[0], [semMotivo])?.muda?.descontoMotivo).toBe("Condomínio: parte do proprietário (obra, fundo de reserva)");
  });
  it("diz se o condomínio do mês é o da conta ou o do contrato", () => {
    const x = k("a", { condominio: 400 });
    expect(condominioDoMes(x)).toEqual({ total: 400, doDono: 0, doInquilino: 400, real: false });
    expect(condominioDoMes(x, { ...real[0], detalhes: undefined }).real).toBe(false);
    expect(condominioDoMes(x, real[0])).toEqual({ total: 530, doDono: 80, doInquilino: 450, real: true });
  });
  it("cobrança gerada com o valor do contrato é apontada; paga ou certa, não", () => {
    const x = k("a", { encargos: "no_boleto", condominio: 400, iptuMensal: 50 });
    const c = cob("a", "2026-12", { encargos: 450 });
    expect(cobrancaDesatualizada(x, real[0], [c])).toEqual({ cobranca: c, encargos: 500 });
    expect(cobrancaDesatualizada(x, real[0], [{ ...c, encargos: 500 }])).toBeNull();
    expect(cobrancaDesatualizada(x, real[0], [{ ...c, pagoEm: "2026-12-10" }])).toBeNull();
    expect(cobrancaDesatualizada({ ...x, encargos: "inclusos" }, real[0], [c])).toBeNull();
  });
});

describe("contas a pagar", () => {
  const x = k("a", { encargos: "no_boleto", condominio: 400, codigos: { administradora: "Administradora Exemplo" } });
  const c = [conta("a", "2026-12", { condominio: { valor: 530, vencimento: "2026-12-28", linha: "84670000001743590024020902405000243584221010811 9".replace(" ", "") } })];
  it("só vai o que a Sarto paga e tem valor e vencimento, sempre com o mesmo id", () => {
    const p = paraContasPagar(encargo(x, "condominio", "2026-12", c, REF));
    expect(p).toMatchObject({
      id: "enc-a-2026-12-condominio",
      fornecedor: "Administradora Exemplo",
      valor: 530,
      vencimento: "2026-12-28",
      contratoId: "a",
      competencia: "2026-12",
      secao: "locacao",
      tipo: "pagar",
      descricao: "Condomínio de dez/26, Imóvel a",
      recorrente: false,
    });
    const iptu = [conta("a", "2026-12", { iptu: { valor: 90, vencimento: "2026-12-28" } })];
    expect(paraContasPagar(encargo(x, "iptu", "2026-12", iptu, REF))?.fornecedor).toBe("Prefeitura");
    expect(paraContasPagar(encargo({ ...x, codigos: undefined }, "condominio", "2026-12", c, REF))?.fornecedor).toBe("Condomínio");
    expect(p?.obs).toContain("84670000001-7");
    expect(paraContasPagar(encargo(x, "iptu", "2026-12", c, REF))).toBeNull();
    expect(paraContasPagar(encargo(k("a"), "condominio", "2026-12", c, REF))).toBeNull();
  });
  it("reenviar troca valor e vencimento; valor novo pede aprovação de novo; conta paga não muda", () => {
    const p = paraContasPagar(encargo(x, "condominio", "2026-12", c, REF));
    if (!p) throw new Error("sem conta");
    const aprovada = { em: "2026-12-20", por: "Teste" };
    expect(atualizarNoFinanceiro(p)).toBe(p);
    expect(atualizarNoFinanceiro(p, { ...p, aprovada })).toBeNull();
    expect(atualizarNoFinanceiro({ ...p, valor: 600 }, { ...p, aprovada, contaBancaria: "Sicoob" })).toEqual({ ...p, valor: 600, contaBancaria: "Sicoob" });
    expect(atualizarNoFinanceiro({ ...p, vencimento: "2026-12-29" }, { ...p, aprovada })).toEqual({ ...p, vencimento: "2026-12-29", aprovada });
    expect(atualizarNoFinanceiro({ ...p, valor: 600 }, { ...p, pagoEm: "2026-12-21" })).toBeNull();
    // linha digitável nova chega ao financeiro mesmo com o mesmo valor
    expect(atualizarNoFinanceiro({ ...p, obs: "linha nova" }, { ...p, aprovada })).toEqual({ ...p, obs: "linha nova", aprovada });
  });
  it("paga no financeiro, a conta do imóvel fica paga; desfeita, volta a aberta", () => {
    const base = { id: idNoFinanceiro("a", "2026-12", "condominio"), contratoId: "a", competencia: "2026-12" };
    const paga = encargosDoFinanceiro([{ ...base, pagoEm: "2026-12-27" }], c);
    expect(paga).toHaveLength(1);
    expect(paga[0].itens.condominio).toBe("ok");
    expect(paga[0].detalhes?.condominio).toMatchObject({ valor: 530, pagoEm: "2026-12-27" });
    expect(encargosDoFinanceiro([{ ...base, pagoEm: "2026-12-27" }], paga)).toEqual([]);
    expect(encargosDoFinanceiro([base], paga)[0].itens.condominio).toBeUndefined();
    expect(encargosDoFinanceiro([{ ...base, id: "outra", pagoEm: "2026-12-27" }], c)).toEqual([]);
    // conta sem contrato, sem mês ou de um registro que já foi apagado não derruba nada
    expect(
      encargosDoFinanceiro(
        [
          { ...base, contratoId: undefined },
          { ...base, competencia: undefined },
        ],
        c,
      ),
    ).toEqual([]);
    expect(encargosDoFinanceiro([{ ...base, pagoEm: "2026-12-27" }], [])).toEqual([]);
    // duas contas do mesmo mês ficam no mesmo registro, e o vizinho não muda
    const duas = [conta("b", "2026-12", { condominio: { valor: 1 } }), conta("a", "2026-11", { condominio: { valor: 2 } }), ...c];
    const iptu = { ...base, id: idNoFinanceiro("a", "2026-12", "iptu"), pagoEm: "2026-12-26" };
    const juntas = encargosDoFinanceiro([{ ...base, pagoEm: "2026-12-27" }, iptu], duas);
    expect(juntas.map((x) => x.id)).toEqual(["a-2026-12"]);
    expect(juntas[0].itens).toEqual({ condominio: "ok", iptu: "ok" });
  });
  it("a planilha leva só o que está em aberto e a Sarto paga", () => {
    const l = linhasParaPagar([...encargosDoMes(x, "2026-12", c, REF), ...encargosDoMes(k("a"), "2026-12", c, REF)]);
    expect(l).toHaveLength(2);
    expect(l[0]).toEqual(["Imóvel", "Conta", "Mês", "Vencimento", "Valor", "Linha digitável"]);
    // vencida também se paga, e a mais antiga vem primeiro; paga fica de fora
    const mais = [
      conta("a", "2026-12", { condominio: { valor: 530, vencimento: "2026-12-28" }, iptu: { valor: 90, vencimento: "2026-12-10" } }),
      conta("a", "2026-11", { condominio: { valor: 500, vencimento: "2026-11-28", pagoEm: "2026-11-28" } }),
    ];
    const ordem = linhasParaPagar([...encargosDoMes(x, "2026-11", mais, REF), ...encargosDoMes(x, "2026-12", mais, REF)].reverse());
    expect(ordem.slice(1).map((i) => i[3])).toEqual(["10/12/2026", "28/12/2026"]);
    expect(l[1]).toEqual(["Imóvel a", "Condomínio", "dez/26", "28/12/2026", 530, "84670000001-7 43590024020-9 02405000243-5 84221010811-9"]);
  });
});

describe("garantia", () => {
  it("diz quem acionar, no prazo de Configurações", () => {
    const x = k("a", { garantiaEmpresa: "Seguradora Exemplo", garantiaApolice: "123" });
    expect(avisoDaGarantia(x, "seguro_fianca", 29, REGRAS)).toEqual({
      acionar: false,
      texto: "Acionar a seguradora (Seguradora Exemplo, apólice 123) em 1 dia, se continuar em aberto.",
    });
    expect(avisoDaGarantia(x, "seguro_fianca", 30, REGRAS)).toEqual({ acionar: true, texto: "Hora de acionar a seguradora (Seguradora Exemplo, apólice 123): 30 dias de atraso." });
    expect(avisoDaGarantia(k("a"), "caucao", 40, REGRAS).texto).toBe("Hora de usar a caução: 40 dias de atraso.");
    expect(avisoDaGarantia(k("a", { fiador: { nome: "Teste Fiador", doc: "", tel: "", email: "" } }), "fiador", 10, REGRAS).texto).toBe(
      "Avisar o fiador (Teste Fiador) em 20 dias, se continuar em aberto.",
    );
    expect(avisoDaGarantia(k("a"), "outra", 40, REGRAS).texto).toBe("Hora de acionar a garantia: 40 dias de atraso.");
    expect(avisoDaGarantia(k("a"), "sem", 90, REGRAS)).toMatchObject({ acionar: false, texto: expect.stringContaining("sem garantia") });
    expect(avisoDaGarantia(k("a"), undefined, 90, REGRAS)).toMatchObject({ acionar: false, texto: expect.stringContaining("não diz qual") });
  });
  it("o alerta do contrato lembra a garantia só do que o inquilino deve", () => {
    const c = [conta("a", "2026-11", { agua: { vencimento: "2026-11-10", valor: 90 }, condominio: { vencimento: "2026-11-10", valor: 400 } })];
    const t = (p = {}) =>
      alertasContrato(k("a", { garantiaTipo: "fiador", ...p }), [], c, REGRAS, REF)
        .filter((x) => x.tipo === "conta")
        .map((x) => x.texto.replace(/\s/g, " "));
    expect(t()).toEqual([
      "Conta de condomínio em atraso (11/2026): R$ 400,00. Hora de avisar o fiador: 42 dias de atraso.",
      "Conta de água em atraso (11/2026): R$ 90,00. Hora de avisar o fiador: 42 dias de atraso.",
    ]);
    expect(t({ encargos: "no_boleto" })[0]).toBe("Conta de condomínio em atraso (11/2026): R$ 400,00. Quem paga é a Sarto");
  });
});

describe("segunda via", () => {
  it("só abre endereço https", () => {
    expect(segundaVia(k("a"), "agua")?.url).toMatch(/^https:/);
    expect(segundaVia(k("a", { cidade: "Goiânia" }), "iptu")).toEqual({ nome: "Prefeitura de Goiânia" });
    expect(segundaVia(k("a", { cidade: "Anápolis" }), "iptu")?.url).toMatch(/^https:/);
    expect(segundaVia(k("a", { cidade: "Goiânia" }), "agua")?.nome).toBe("Saneago");
    expect(segundaVia(k("a"), "condominio")).toBeUndefined();
    expect(segundaVia(k("a", { codigos: { administradora: "Exemplo", administradoraSite: "https://exemplo.com.br" } }), "condominio")?.nome).toBe("Exemplo");
    expect(segundaVia(k("a", { codigos: { administradoraSite: "https://exemplo.com.br" } }), "condominio")?.nome).toBe("Administradora");
    const site = (administradoraSite: string) => segundaVia(k("a", { codigos: { administradoraSite } }), "condominio")?.url;
    expect(site("https://exemplo.com.br/2via")).toBe("https://exemplo.com.br/2via");
    expect(site("javascript:alert(1)")).toBeUndefined();
    expect(site("http://exemplo.com.br")).toBeUndefined();
    expect(site("exemplo")).toBeUndefined();
  });
});
