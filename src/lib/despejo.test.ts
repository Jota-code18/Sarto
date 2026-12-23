import { describe, expect, it } from "vitest";
import {
  aguardaRecebimento,
  arrumarDespejo,
  conferirDespejo,
  debitoDoContrato,
  diasParaSair,
  emDespejo,
  etapaDe,
  liminar,
  mascaraProcesso,
  novoDespejo,
  paraNotificar,
  paraQuitar,
  prazoDias,
  prazosAbertos,
  prazosDoCaso,
  processoValido,
  quitouAntes,
  seguirEnvios,
} from "./despejo";
import { cob, k } from "./locacao.fixture";
import type { ContaInquilino, Despejo, EnvioNotificacao } from "./tipos";

const REF = "2026-12-23";
const caso = (p: Partial<Despejo> = {}): Despejo => ({ ...novoDespejo("d1", "a", "2026-12-01"), ...p });
const pessoa = (nome: string, doc = "") => ({ nome, doc, tel: "", email: "" });
/** Número inventado, com o dígito certo pela conta do CNJ */
const PROCESSO = "0000001-33.2026.8.09.0006";

describe("etapa do caso", () => {
  it("sai da última data preenchida; caso novo abre com a Gabi e honorários de 10%", () => {
    expect(caso()).toMatchObject({ advogado: "Gabi", honorariosPct: 10, custasDe: "", motivo: "falta_pagamento", abertoEm: "2026-12-01" });
    const passos: [Partial<Despejo>, string][] = [
      [{}, "aberto"],
      [{ notificadoEm: "2026-01-01" }, "notificado"],
      [{ acordoEm: "2026-01-02" }, "acordo"],
      [{ ajuizadaEm: "2026-01-03" }, "acao"],
      [{ citadoEm: "2026-01-04" }, "citado"],
      [{ sentencaEm: "2026-01-05" }, "sentenca"],
      [{ desocupadoEm: "2026-01-06" }, "desocupado"],
      [{ fim: { em: "2026-01-07", como: "desocupou" } }, "encerrado"],
    ];
    let d = caso();
    for (const [p, etapa] of passos) {
      d = { ...d, ...p };
      expect(etapaDe(d)).toBe(etapa);
    }
  });
});

describe("débito discriminado", () => {
  const contrato = k("a");
  const contas: ContaInquilino[] = [
    {
      id: "ci",
      contratoId: "a",
      comp: "2026-11",
      itens: {},
      detalhes: { energia: { valor: 150, vencimento: "2026-11-20" }, agua: { vencimento: "2026-11-25" } },
    } as unknown as ContaInquilino,
  ];
  const cobrancas = [
    cob("a", "2026-12", { id: "dez" }),
    cob("a", "2026-11", { id: "nov" }),
    cob("a", "2026-10", { id: "out", pagoEm: "2026-10-10" }),
    cob("a", "2026-09", { id: "set", cancelada: { em: "", por: "", motivo: "x" } }),
    cob("a", "2027-01", { id: "jan" }),
    cob("b", "2026-11", { id: "outro" }),
  ];
  it("soma só as faturas vencidas e abertas deste contrato, da mais antiga à mais nova", () => {
    const d = debitoDoContrato(contrato, cobrancas, contas, false, REF);
    // 10% de multa e 1% ao mês: 43 dias em novembro, 13 em dezembro
    expect(d.linhas).toEqual([
      { id: "nov", comp: "2026-11", vencimento: "2026-11-10", valor: 3000, dias: 43, multa: 300, juros: 43, total: 3343 },
      { id: "dez", comp: "2026-12", vencimento: "2026-12-10", valor: 3000, dias: 13, multa: 300, juros: 13, total: 3313 },
    ]);
    expect(d).toMatchObject({ valor: 6000, multa: 600, juros: 56, faturas: 6656, totalContas: 150, total: 6656 });
  });
  it("as contas do imóvel só entram no total se o caso marcar; conta sem valor aparece e não soma", () => {
    const d = debitoDoContrato(contrato, cobrancas, contas, true, REF);
    expect(d.contas).toEqual([
      { id: "2026-11-energia", nome: "Energia", comp: "2026-11", vencimento: "2026-11-20", valor: 150 },
      { id: "2026-11-agua", nome: "Água", comp: "2026-11", vencimento: "2026-11-25", valor: undefined },
    ]);
    expect(d.total).toBe(6806);
  });
  it("condomínio que já vai no boleto não conta duas vezes, e fatura zerada não é dívida", () => {
    const cond = [{ id: "cc", contratoId: "a", comp: "2026-11", itens: {}, detalhes: { condominio: { valor: 400, vencimento: "2026-11-20" } } }] as unknown as ContaInquilino[];
    const contasDe = (encargos: "separados" | "no_boleto") => debitoDoContrato(k("a", { condominio: 400, encargos }), [], cond, true, REF).contas.map((c) => c.nome);
    expect(contasDe("separados")).toEqual(["Condomínio"]);
    expect(contasDe("no_boleto")).toEqual([]);
    expect(debitoDoContrato(contrato, [cob("a", "2026-11", { aluguel: 0 })], [], false, REF).linhas).toEqual([]);
  });
  it("fatura que vence hoje ainda não é dívida", () => {
    expect(debitoDoContrato(contrato, [cob("a", "2026-12", { vencimento: REF })], [], false, REF)).toMatchObject({ linhas: [], total: 0 });
  });
  it("para encerrar a ação: dívida, honorários sobre ela e custas", () => {
    expect(paraQuitar(caso({ custas: 250.5 }), 6656)).toEqual({ honorarios: 665.6, custas: 250.5, total: 7572.1 });
    expect(paraQuitar(caso({ honorariosPct: 20 }), 1000)).toEqual({ honorarios: 200, custas: 0, total: 1200 });
  });
});

describe("prazos da Lei 8.245", () => {
  const ids = (d: Despejo) => prazosDoCaso(d).map((p) => [p.id, p.em]);
  it("falta de pagamento: 15 dias da citação para quitar e 10 da intimação para completar", () => {
    expect(ids(caso({ citadoEm: "2026-12-01" }))).toEqual([["quitar", "2026-12-16"]]);
    expect(ids(caso({ citadoEm: "2026-12-01", complementoEm: "2026-12-20" }))).toEqual([
      ["quitar", "2026-12-16"],
      ["completar", "2026-12-30"],
    ]);
    // outro motivo não tem como quitar, e a sentença encerra os dois prazos
    expect(ids(caso({ motivo: "infracao", citadoEm: "2026-12-01" }))).toEqual([]);
    expect(ids(caso({ citadoEm: "2026-12-01", complementoEm: "2026-12-05", sentencaEm: "2027-01-10" }))).toEqual([]);
  });
  it("notificação: 30 dias quando a lei diz; por dívida, vale a data escrita nela", () => {
    expect(ids(caso({ notificadoEm: "2026-12-01" }))).toEqual([]);
    expect(ids(caso({ notificadoEm: "2026-12-01", respostaAte: "2026-12-10" }))).toEqual([["resposta", "2026-12-10"]]);
    expect(prazosDoCaso(caso({ motivo: "garantia", notificadoEm: "2026-12-01" }))[0]).toMatchObject({ nome: "Nova garantia do inquilino", em: "2026-12-31" });
    expect(prazosDoCaso(caso({ motivo: "fim_prazo", notificadoEm: "2026-12-01" }))[0]).toMatchObject({ nome: "Saída pedida na notificação", em: "2026-12-31" });
    for (const p of [{ acordoEm: "2026-12-05" }, { ajuizadaEm: "2026-12-05" }]) expect(ids(caso({ motivo: "garantia", notificadoEm: "2026-12-01", ...p }))).toEqual([]);
  });
  it("saída: 15 dias por dívida ou quebra do contrato, ou se a sentença demorou mais de 4 meses; senão, 30", () => {
    expect(diasParaSair({ motivo: "falta_pagamento" })).toBe(15);
    expect(diasParaSair({ motivo: "infracao" })).toBe(15);
    expect(diasParaSair({ motivo: "fim_prazo" })).toBe(30);
    expect(diasParaSair({ motivo: "garantia", citadoEm: "2026-01-10", sentencaEm: "2026-05-10" })).toBe(30);
    expect(diasParaSair({ motivo: "garantia", citadoEm: "2026-01-10" })).toBe(30);
    expect(diasParaSair({ motivo: "garantia", citadoEm: "2026-01-10", sentencaEm: "2026-05-11" })).toBe(15);
    // o que a sentença disse vale mais
    expect(diasParaSair({ motivo: "falta_pagamento", diasSaida: "30" })).toBe(30);
    expect(diasParaSair({ motivo: "fim_prazo", diasSaida: "15" })).toBe(15);
    expect(ids(caso({ intimadoSaidaEm: "2026-12-01" }))).toEqual([["sair", "2026-12-16"]]);
    expect(ids(caso({ intimadoSaidaEm: "2026-12-01", desocupadoEm: "2026-12-10" }))).toEqual([]);
  });
  it("cada prazo diz o que é e de onde saiu", () => {
    const d = caso({ citadoEm: "2026-12-01", complementoEm: "2026-12-20", intimadoSaidaEm: "2027-03-01", fiadorSaiuEm: "2027-01-01" });
    expect(prazosDoCaso(d).map((p) => [p.nome, p.base])).toEqual([
      ["Inquilino pode quitar a dívida até", "15 dias da citação, art. 62, II"],
      ["Inquilino pode completar o depósito até", "10 dias da intimação, art. 62, III"],
      ["Saída voluntária do imóvel", "15 dias da notificação do despejo, art. 63"],
      ["Fiador responde pela dívida até", "120 dias do aviso, art. 40, X"],
    ]);
    expect(prazosDoCaso(caso({ notificadoEm: "2026-12-01", respostaAte: "2026-12-10" }))[0]).toMatchObject({ nome: "Resposta à notificação", base: "Data escrita na notificação" });
    expect(prazosDoCaso(caso({ motivo: "garantia", notificadoEm: "2026-12-01" }))[0].base).toMatch(/^30 dias, art\. 40/);
  });
  it("fiador responde por 120 dias; prazo anotado entra na ordem; cumprido e encerrado saem dos abertos", () => {
    const d = caso({
      fiadorSaiuEm: "2026-12-01",
      prazos: [
        { id: "p1", nome: "Audiência", em: "2027-01-15" },
        { id: "p2", nome: " ", em: "2027-02-01" },
        { id: "p3", nome: "Sem data", em: "" },
      ],
    });
    expect(prazosDoCaso(d).map((p) => [p.nome, p.em])).toEqual([
      ["Audiência", "2027-01-15"],
      ["Prazo sem nome", "2027-02-01"],
      ["Fiador responde pela dívida até", "2027-03-31"],
    ]);
    const feito = { em: "2027-01-15", por: "Gabi" };
    expect(prazosAbertos({ ...d, cumpridos: { p1: feito, fiador: feito } }).map((p) => p.id)).toEqual(["p2"]);
    expect(prazosAbertos({ ...d, fim: { em: "2027-01-20", como: "acordo" } })).toEqual([]);
  });
});

describe("quitar a dívida só uma vez em 24 meses", () => {
  const contratos = [
    { id: "a", inquilino: pessoa("José Exemplo", "111.444.777-35") },
    { id: "b", inquilino: pessoa("Outro nome", "11144477735") },
    { id: "c", inquilino: pessoa("jose exemplo") },
    { id: "z", inquilino: pessoa("Maria Exemplo", "529.982.247-25") },
    { id: "s", inquilino: pessoa("Sem Cpf Exemplo") },
    { id: "v", inquilino: pessoa(" ") },
    { id: "w", inquilino: pessoa("") },
  ];
  const quitou = (em: string, contratoId = "a", como: NonNullable<Despejo["fim"]>["como"] = "quitou_juizo") => caso({ id: `x${em}${contratoId}`, contratoId, fim: { em, como } });
  const d = caso({ ajuizadaEm: "2026-12-10" });
  it("conta 24 meses para trás da data da ação", () => {
    expect(quitouAntes(d, [quitou("2024-12-10")], contratos)).toBe("2024-12-10");
    expect(quitouAntes(d, [quitou("2024-12-09")], contratos)).toBeNull();
    expect(quitouAntes(d, [quitou("2026-12-11")], contratos)).toBeNull();
    expect(quitouAntes(d, [quitou("2026-12-10")], contratos)).toBe("2026-12-10");
    expect(quitouAntes(d, [caso({ id: "aberto" })], contratos)).toBeNull();
    expect(quitouAntes(d, [quitou("2025-03-01"), quitou("2026-02-01")], contratos)).toBe("2026-02-01");
    // sem ação ainda, conta de hoje
    expect(quitouAntes(caso(), [quitou("2025-01-01")], contratos, REF)).toBe("2025-01-01");
  });
  it("vale para o mesmo inquilino em outro contrato, pelo CPF ou, sem ele, pelo nome", () => {
    expect(quitouAntes(d, [quitou("2026-01-01", "b")], contratos)).toBe("2026-01-01");
    expect(quitouAntes(d, [quitou("2026-01-01", "c")], contratos)).toBe("2026-01-01");
    expect(quitouAntes(d, [quitou("2026-01-01", "z")], contratos)).toBeNull();
    expect(quitouAntes(d, [quitou("2026-01-01", "sumiu")], contratos)).toBeNull();
    // sem CPF de um dos lados, nome diferente é outra pessoa; dois contratos sem nome não são a mesma
    expect(quitouAntes(d, [quitou("2026-01-01", "s")], contratos)).toBeNull();
    expect(quitouAntes({ ...d, contratoId: "v" }, [quitou("2026-01-01", "w")], contratos)).toBeNull();
    // contrato que saiu da lista ainda vale para ele mesmo
    expect(quitouAntes({ ...d, contratoId: "sumiu" }, [quitou("2026-01-01", "sumiu")], contratos)).toBe("2026-01-01");
  });
  it("não conta o próprio caso, dívida paga antes da ação nem caso sem contrato", () => {
    expect(quitouAntes({ ...d, id: "x2026-01-01a" }, [quitou("2026-01-01")], contratos)).toBeNull();
    expect(quitouAntes(d, [quitou("2026-01-01", "a", "pagou")], contratos)).toBeNull();
    expect(quitouAntes({ ...d, contratoId: "" }, [quitou("2026-01-01", "")], contratos)).toBeNull();
  });
});

describe("liminar", () => {
  it("por dívida, só em contrato sem garantia", () => {
    expect(liminar("falta_pagamento", { garantia: "Sem garantia" }).cabe).toBe(true);
    expect(liminar("falta_pagamento", { garantia: "Sem garantia" }).texto).toContain("3 aluguéis de caução");
    expect(liminar("falta_pagamento", { garantia: "Fiador" })).toMatchObject({ cabe: false, texto: expect.stringContaining("tem garantia") });
    expect(liminar("falta_pagamento", { garantia: "" })).toMatchObject({ cabe: false, texto: expect.stringContaining("não diz qual é a garantia") });
    expect(liminar("garantia", { garantia: "Fiador" }).cabe).toBe(true);
    expect(liminar("garantia", { garantia: "Fiador" }).texto).toContain("30 dias");
    expect(liminar("fim_prazo", { garantia: "Fiador" })).toMatchObject({ cabe: true, texto: expect.stringContaining("não residencial") });
    expect(liminar("infracao", { garantia: "Sem garantia" })).toMatchObject({ cabe: false, texto: expect.stringContaining("não prevê") });
  });
});

describe("envio da notificação", () => {
  const envio = (p: Partial<EnvioNotificacao>): EnvioNotificacao => ({ id: "e1", meio: "ar", em: "2026-12-10", obs: "", ...p });
  const manda = (d: Despejo, ...envios: EnvioNotificacao[]) => seguirEnvios(d, { ...d, envios });
  it("o inquilino fica notificado quando recebe, e o prazo conta daí", () => {
    const enviada = manda(caso(), envio({}));
    expect(enviada).toMatchObject({ notificadoEm: undefined, respostaAte: undefined });
    expect(aguardaRecebimento(enviada)).toBe("2026-12-10");
    const chegou = manda(enviada, envio({ recebidaEm: "2026-12-14" }));
    expect(chegou).toMatchObject({ notificadoEm: "2026-12-14", respostaAte: "2026-12-24" });
    expect(aguardaRecebimento(chegou)).toBeUndefined();
    expect(prazosDoCaso(chegou)[0]).toMatchObject({ id: "resposta", em: "2026-12-24", base: "10 dias do recebimento" });
    // tirou o envio, a data sai junto
    expect(manda(chegou)).toMatchObject({ notificadoEm: undefined, respostaAte: undefined });
  });
  it("entregue em mãos vale no dia; entre vários, vale o primeiro que chegou e espera o último mandado", () => {
    expect(manda(caso(), envio({ meio: "maos" })).notificadoEm).toBe("2026-12-10");
    const dois = manda(caso(), envio({ recebidaEm: "2026-12-16" }), envio({ id: "e2", meio: "email", em: "2026-12-11", recebidaEm: "2026-12-12" }));
    expect(dois.notificadoEm).toBe("2026-12-12");
    expect(aguardaRecebimento({ envios: [envio({ em: "2026-12-12" }), envio({ id: "e2", em: "2026-12-11" }), envio({ id: "e3", em: "" })] })).toBe("2026-12-12");
    expect(aguardaRecebimento(caso())).toBeUndefined();
  });
  it("o prazo muda por caso, e o que foi digitado em Dados fica", () => {
    expect([prazoDias({}), prazoDias({ prazoDias: 0 }), prazoDias({ prazoDias: 15 })]).toEqual([10, 10, 15]);
    const d = manda(caso(), envio({ recebidaEm: "2026-12-14" }));
    expect(seguirEnvios(d, { ...d, prazoDias: 15 }).respostaAte).toBe("2026-12-29");
    const aMao = { ...d, notificadoEm: "2026-12-13", respostaAte: "2026-12-31" };
    expect(manda(aMao, envio({ recebidaEm: "2026-12-15" }))).toMatchObject({ notificadoEm: "2026-12-13", respostaAte: "2026-12-31" });
    expect(prazosDoCaso(aMao)[0].base).toBe("Data escrita na notificação");
  });
  it("aponta envio no futuro e recebimento antes do envio", () => {
    const erros = (p: Partial<EnvioNotificacao>) => conferirDespejo(caso({ envios: [envio(p)] }), REF);
    expect(erros({ em: REF, recebidaEm: REF })).toEqual([]);
    expect(erros({ em: "2026-12-24" })).toEqual(["Um envio da notificação está com data no futuro"]);
    expect(erros({ recebidaEm: "2026-12-24" })).toEqual(["Um envio da notificação está com data no futuro"]);
    expect(erros({ recebidaEm: "2026-12-09" })).toEqual(["Uma notificação consta como recebida antes de ser enviada"]);
    // um envio errado entre os certos também aparece
    expect(conferirDespejo(caso({ envios: [envio({ em: REF, recebidaEm: REF }), envio({ id: "e2", em: "2026-12-24" })] }), REF)).toHaveLength(1);
    expect(conferirDespejo(caso({ envios: [envio({ em: REF, recebidaEm: REF }), envio({ id: "e2", recebidaEm: "2026-12-09" })] }), REF)).toHaveLength(1);
  });
  it("contrato em despejo é o que tem caso aberto", () => {
    expect(emDespejo("a", [caso()])).toBe(true);
    expect(emDespejo("b", [caso()])).toBe(false);
    expect(emDespejo("a", [caso({ fim: { em: REF, como: "pagou" } })])).toBe(false);
    expect(emDespejo("a", [])).toBe(false);
  });
});

describe("conferência do caso", () => {
  it("aponta data fora de ordem, no futuro e etapa pulada", () => {
    expect(conferirDespejo(caso(), REF)).toEqual([]);
    expect(conferirDespejo(caso({ notificadoEm: "2026-12-10", ajuizadaEm: "2026-12-05", processo: PROCESSO }), REF)).toEqual(["A data de ação é anterior à de notificação"]);
    // em ordem, no mesmo dia ou hoje: nada a apontar
    expect(conferirDespejo(caso({ notificadoEm: "2026-12-05", ajuizadaEm: "2026-12-05", citadoEm: REF, processo: PROCESSO }), REF)).toEqual([]);
    expect(conferirDespejo(caso({ ajuizadaEm: "2026-12-10", processo: "  " }), REF)).toEqual(["Falta o número do processo"]);
    expect(conferirDespejo(caso({ notificadoEm: "2026-12-24" }), REF)).toEqual(["A data de notificação está no futuro"]);
    expect(conferirDespejo(caso({ citadoEm: "2026-12-10" }), REF)).toEqual(["Falta a data em que a ação foi proposta"]);
    expect(conferirDespejo(caso({ ajuizadaEm: "2026-12-10" }), REF)).toEqual(["Falta o número do processo"]);
    expect(conferirDespejo(caso({ ajuizadaEm: "2026-12-10", processo: "123" }), REF)).toEqual(["O número do processo não confere: revise os 20 dígitos"]);
  });
  it("número do processo: aceita sem pontos, grava no padrão do CNJ e acha dígito trocado", () => {
    expect(mascaraProcesso("00000013320268090006")).toBe(PROCESSO);
    expect(mascaraProcesso(" 123 ")).toBe("123");
    expect(processoValido(PROCESSO)).toBe(true);
    expect(processoValido(PROCESSO.replace("0006", "0007"))).toBe(false);
    expect(processoValido("0000001-33.2026.8.09")).toBe(false);
    // um dígito a mais que ainda passaria na conta
    const sobra = Array.from({ length: 97 }, (_, i) => `${PROCESSO}${String(i).padStart(2, "0")}`);
    expect(sobra.some(processoValido)).toBe(false);
  });
  it("ao gravar, tira linhas em branco e deixa a anotação mais nova em cima", () => {
    const d = arrumarDespejo(
      caso({
        processo: "00000013320268090006",
        prazos: [
          { id: "1", nome: " ", em: "" },
          { id: "2", nome: "Audiência", em: "" },
        ],
        andamentos: [
          { id: "1", em: "2026-12-01", texto: "Ligou", por: "V" },
          { id: "2", em: "2026-12-05", texto: "  ", por: "V" },
          { id: "3", em: "2026-12-09", texto: "Respondeu", por: "V" },
        ],
      }),
    );
    expect(d.processo).toBe(PROCESSO);
    expect(d.prazos.map((p) => p.id)).toEqual(["2"]);
    expect(d.andamentos.map((a) => a.id)).toEqual(["3", "1"]);
    expect("processo" in arrumarDespejo(caso())).toBe(false);
  });
});

describe("quem notificar", () => {
  const r = { notificarDias: 15 };
  const vencida = (id: string, vencimento: string) => cob(id, vencimento.slice(0, 7), { vencimento });
  const base = {
    contratos: [k("a"), k("b"), k("c", { modalidade: "intermediacao" }), k("d", { status: "encerrado" }), k("e")],
    cobrancas: [vencida("a", "2026-12-08"), vencida("b", "2026-12-09"), vencida("c", "2026-11-01"), vencida("d", "2026-11-01"), vencida("e", "2026-11-10")],
    despejos: [] as Despejo[],
  };
  it("a partir de 15 dias, só contrato administrado e vivo, do maior atraso ao menor", () => {
    expect(paraNotificar(base, r, REF).map((x) => [x.k.id, x.dias, x.desde])).toEqual([
      ["e", 43, "2026-11-10"],
      ["a", 15, "2026-12-08"],
    ]);
    expect(paraNotificar(base, { notificarDias: 14 }, REF).map((x) => x.k.id)).toEqual(["e", "a", "b"]);
  });
  const com = (p: Partial<Despejo>) => paraNotificar({ ...base, despejos: [caso({ contratoId: "e", ...p })] }, r, REF).map((x) => [x.k.id, x.caso?.id]);
  it("o aviso fica até o caso ter a data da notificação", () => {
    expect(com({})).toEqual([
      ["e", "d1"],
      ["a", undefined],
    ]);
    expect(com({ notificadoEm: "2026-12-20" })).toEqual([["a", undefined]]);
    // mandada e sem prova de que chegou: continua na lista, com o dia do envio
    const enviado = caso({ contratoId: "e", envios: [{ id: "e1", meio: "ar", em: "2026-12-18", obs: "" }] });
    expect(paraNotificar({ ...base, despejos: [enviado] }, r, REF).map((x) => [x.k.id, x.enviada])).toEqual([
      ["e", "2026-12-18"],
      ["a", undefined],
    ]);
    // foi direto para a ação
    expect(com({ ajuizadaEm: "2026-12-20" })).toEqual([["a", undefined]]);
  });
  it("caso encerrado volta a avisar, menos quando o inquilino já saiu do imóvel", () => {
    expect(com({ notificadoEm: "2026-11-01", fim: { em: "2026-11-05", como: "pagou" } }).map((x) => x[0])).toEqual(["e", "a"]);
    expect(com({ fim: { em: "2026-12-01", como: "desocupou" } }).map((x) => x[0])).toEqual(["a"]);
  });
});
