import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dadosVazios } from "./base";
import { novoDespejo } from "./despejo";
import { pendenciasDe } from "./hoje";
import { REGRAS } from "./regras";
import type { Boleto, Cobranca, ContratacaoLocacao, Contrato, Dados, Despejo, EmailEnviado, Perfil, Repasse } from "./tipos";

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-05-31T10:00:00-03:00"), toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());

const contrato = {
  id: "k",
  codigo: "L1",
  imovel: "Ap 1",
  proprietario: { nome: "Ana Teste", doc: "", tel: "", email: "", pix: "ana@pix" },
  inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "" },
  aluguel: 2000,
  condominio: 0,
  iptuMensal: 0,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-05-20",
  fim: "2028-07-20",
  ultimoReajuste: "2026-05-20",
  garantiaVence: "",
  seguroVence: "",
  status: "ativo",
  checklist: {},
  saida: {},
} as unknown as Contrato;
const rep = (p: Partial<Repasse>) =>
  ({ id: "r", contratoId: "k", comp: "2026-05", liquido: 1800, status: "aprovado", aprovado: { em: "2026-05-20T10:00:00.000Z", por: "V" }, ...p }) as Repasse;
const email = (p: Partial<EmailEnviado>) =>
  ({ id: "e", tipo: "aviso", contratoId: "k", cobrancaId: "c", situacao: "devolvido", em: "2026-05-30T10:00:00.000Z", eventos: [], para: [], ...p }) as EmailEnviado;
const ver = (d: Partial<Dados>, r = REGRAS) =>
  pendenciasDe("locacao", { ...dadosVazios(), contratos: [contrato], ...d } as Dados, r).filter((x) => /^(rpg|rpx|faturas|eml|bol)/.test(x.id));

describe("alertas da locação", () => {
  it("repasse programado: avisa no dia, fica grave se passou, e nada antes", () => {
    const p = (para: string) => ver({ repasses: [rep({ programado: { para, em: "", por: "" } })] }, { ...REGRAS, faturaAuto: true });
    expect(p("2026-06-01")).toEqual([]);
    expect(p("2026-05-31")[0]).toMatchObject({ grave: false, detalhe: "programado para hoje", href: "/locacao/cobrancas?aba=repasses&mes=2026-05" });
    expect(p("2026-05-30")[0]).toMatchObject({ grave: true });
  });
  it("Pix trocado depois da aprovação volta para aprovar", () => {
    const l = ver({ contratos: [{ ...contrato, pixMudou: { em: "2026-05-21T10:00:00.000Z", por: "X" } }], repasses: [rep({})] }, { ...REGRAS, faturaAuto: true });
    expect(l).toEqual([expect.objectContaining({ id: "rpxr", grave: true, aprovar: true, href: "/aprovacoes" })]);
  });
  it("boleto pago com a fatura sem baixa, ou com outra baixa, pede conferência", () => {
    const auto = { ...REGRAS, faturaAuto: true };
    const b = { id: "b", contratoId: "k", cobrancaId: "c", situacao: "pago", ambiente: "producao", valor: 2000, valorPago: 2000, pagoEm: "2026-05-28" } as Boleto;
    const c = { id: "c", contratoId: "k", comp: "2026-05", vencimento: "2026-06-10", aluguel: 2000, encargos: 0, extra: 0, extraMotivo: "", avisos: [] } as Cobranca;
    const ids = (bo: Partial<Boleto>, co: Partial<Cobranca>) => ver({ boletos: [{ ...b, ...bo }], cobrancas: [{ ...c, ...co }] }, auto).map((x) => x.texto);
    expect(ids({}, {})).toEqual(["Boleto pago com a fatura sem baixa: Lia Teste"]);
    expect(ids({}, { pagoEm: "2026-05-28", valorPago: 2000 })).toEqual([]);
    expect(ids({ erro: "já tinha baixa" }, { pagoEm: "2026-05-20", valorPago: 2000 })).toEqual(["Boleto pago de fatura que já tinha baixa: Lia Teste"]);
    expect(ids({ erro: "já tinha baixa", pagoEm: "2026-05-10" }, { pagoEm: "2026-05-09", valorPago: 2000 })).toEqual([]);
    // boleto de teste e boleto em aberto não contam
    expect(ids({ ambiente: "teste" }, {})).toEqual([]);
    expect(ids({ situacao: "aberto" }, {})).toEqual([]);
  });
  it("faturas no prazo de emissão: avisa só enquanto não saem sozinhas", () => {
    expect(ver({})[0]).toMatchObject({ id: "faturas", texto: "1 fatura para emitir", href: "/locacao/cobrancas?aba=agendadas" });
    expect(ver({}, { ...REGRAS, faturaAuto: true })).toEqual([]);
    expect(ver({}, { ...REGRAS, faturaDiasAntes: 9 })).toEqual([]);
  });
  it("e-mail devolvido: vale o último de cada fatura, por 15 dias", () => {
    const auto = { ...REGRAS, faturaAuto: true };
    expect(ver({ emails: [email({})] }, auto)[0]).toMatchObject({ texto: "E-mail devolvido: Lia Teste", href: "/locacao?c=k" });
    expect(ver({ emails: [email({}), email({ id: "e2", situacao: "entregue", em: "2026-05-31T09:00:00.000Z" })] }, auto)).toEqual([]);
    expect(ver({ emails: [email({ em: "2026-05-10T10:00:00.000Z" })] }, auto)).toEqual([]);
  });
});

describe("alertas do despejo", () => {
  const caso = (p: Partial<Despejo>) => ({ ...novoDespejo("d1", "k", "2026-05-01"), ...p });
  const fatura = (vencimento: string) => ({ id: "c", contratoId: "k", comp: "2026-05", vencimento, aluguel: 2000, encargos: 0, extra: 0, extraMotivo: "", avisos: [] }) as Cobranca;
  const doDespejo = (d: Partial<Dados>, perfil: Perfil = "juridico") =>
    pendenciasDe(perfil, { ...dadosVazios(), contratos: [{ ...contrato, multaPct: 10, jurosMes: 1 }], ...d } as Dados, REGRAS).filter((x) => /^(notificar|dsp)/.test(x.id));
  it("aos 15 dias de atraso pede a notificação ao jurídico, à locação e aos sócios", () => {
    expect(doDespejo({ cobrancas: [fatura("2026-05-17")] })).toEqual([]);
    const [p] = doDespejo({ cobrancas: [fatura("2026-05-16")] });
    expect(p).toMatchObject({ texto: "Notificar Lia Teste: aluguel atrasado", detalhe: "Ap 1, 15 dias de atraso", href: "/despejos", grave: true });
    for (const q of ["locacao", "socios"] as const) expect(doDespejo({ cobrancas: [fatura("2026-05-16")] }, q)).toHaveLength(1);
    expect(doDespejo({ cobrancas: [fatura("2026-05-16")] }, "comercial")).toEqual([]);
    expect(doDespejo({ cobrancas: [fatura("2026-05-16")], despejos: [caso({ notificadoEm: "2026-05-20" })] })).toEqual([]);
  });
  it("notificação mandada sai da lista de notificar e espera a prova do recebimento; passou de 7 dias, fica grave", () => {
    const com = (em: string, recebidaEm?: string) =>
      doDespejo({ cobrancas: [fatura("2026-05-16")], despejos: [caso({ envios: [{ id: "e", meio: "ar", em, recebidaEm, obs: "" }], notificadoEm: recebidaEm })] });
    expect(com("2026-05-24")).toEqual([
      expect.objectContaining({
        id: "dspd1receb",
        texto: "Notificação de Lia Teste sem confirmação de recebimento",
        detalhe: "Ap 1, enviada em 24/05/2026",
        href: "/despejos?caso=d1",
        grave: false,
      }),
    ]);
    expect(com("2026-05-23")[0].grave).toBe(true);
    expect(com("2026-05-23", "2026-05-25")).toEqual([]);
  });
  it("parcela de acordo atrasada aparece para quem conduz o caso", () => {
    const acordo = {
      calculadoEm: "2026-05-01",
      extras: 0,
      plano: { valor: 500, entrada: 0, entradaEm: "", vezes: 1, primeiraEm: "2026-05-30" },
      parcelas: [{ id: "p1", em: "2026-05-30", valor: 500 }],
    };
    const d = { despejos: [caso({ notificadoEm: "2026-05-02", acordoEm: "2026-05-05", acordo })] };
    expect(doDespejo(d)[0]).toMatchObject({ id: "dspd1parcela", detalhe: "Ap 1", href: "/despejos?caso=d1", grave: true });
    expect(doDespejo(d)[0].texto).toMatch(/^1ª parcela do acordo de Lia Teste atrasada desde 30\/05\/2026: R\$\s500,00$/);
    expect(doDespejo(d, "locacao")).toHaveLength(1);
    expect(doDespejo(d, "comercial")).toEqual([]);
  });
  it("prazo do caso avisa cinco dias antes, fica grave na véspera e some ao cumprir", () => {
    const com = (em: string, p: Partial<Despejo> = {}) => doDespejo({ despejos: [caso({ notificadoEm: "2026-05-02", prazos: [{ id: "a", nome: "Audiência", em }], ...p })] });
    expect(com("2026-06-06")).toEqual([]);
    expect(com("2026-06-05")[0]).toMatchObject({ detalhe: "Ap 1, Lia Teste", href: "/despejos?caso=d1", grave: false });
    expect(com("2026-06-01")[0]).toMatchObject({ texto: "Audiência: amanhã", grave: true });
    expect(com("2026-05-30")[0]).toMatchObject({ texto: "Audiência: venceu há 1 dia", grave: true });
    expect(com("2026-05-30", { cumpridos: { a: { em: "", por: "Gabi" } } })).toEqual([]);
  });
});

describe("lembretes do funil de contrato", () => {
  // agora é 31/05/2026, 10h
  const card = (x: Partial<ContratacaoLocacao> = {}) =>
    ({
      id: "c1",
      imovel: "Casa do funil",
      proprietario: { nome: "Ana Teste", doc: "", tel: "", email: "" },
      inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "" },
      coluna: "proposta",
      entrouEm: "2026-05-31T09:00:00.000Z",
      criadoEm: "2026-05-31",
      checklist: {},
      ...x,
    }) as unknown as ContratacaoLocacao;
  const de = (perfil: Perfil, c: ContratacaoLocacao, r = REGRAS) =>
    pendenciasDe(perfil, { ...dadosVazios(), contratacoes: [c] } as Dados, r)
      .filter((x) => x.id.startsWith("ctl"))
      .map((x) => [x.texto, x.grave]);

  it("prazo vencido vai a todos os responsáveis da etapa e aos sócios, e a mais ninguém", () => {
    const c = card({ etapas: { completa: { responsaveis: ["comercial", "juridico"], prazo: "2026-05-29" } } });
    for (const p of ["comercial", "juridico", "socios"] as const) {
      expect(de(p, c)).toHaveLength(1);
      expect(de(p, c)[0][0]).toContain("prazo venceu em 29/05/2026: Casa do funil");
      expect(de(p, c)[0][1]).toBe(true);
    }
    expect(de("locacao", c)).toEqual([]);
  });
  it("as 24h da análise continuam indo à locação, ao jurídico e aos sócios", () => {
    const c = card({ coluna: "analise", entrouEm: "2026-05-29T09:00:00.000Z" });
    for (const p of ["locacao", "juridico", "socios"] as const) expect(de(p, c)).toHaveLength(1);
    expect(de("comercial", c)).toEqual([]);
  });
  it("com responsável escolhido na análise, as 24h vão só a ele e aos sócios", () => {
    const c = card({ coluna: "analise", entrouEm: "2026-05-29T09:00:00.000Z", etapas: { analise: { responsaveis: ["comercial"] } } });
    expect(de("comercial", c)).toHaveLength(1);
    expect(de("juridico", c)).toEqual([]);
  });
  it("parado lembra quem cuida da etapa, sem ser grave, pelo número de dias da configuração", () => {
    const c = card({ entrouEm: "2026-05-24T09:00:00.000Z", criadoEm: "2026-05-24" });
    expect(de("locacao", c)).toEqual([[expect.stringContaining("Parado há 7 dias"), false]]);
    expect(de("socios", c)).toEqual([]);
    expect(de("locacao", c, { ...REGRAS, contratoParadoDias: 0 })).toEqual([]);
  });
});
