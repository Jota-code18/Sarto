import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  aplicarNasAbertas,
  baseDaTaxa,
  CATEGORIAS_FATURA,
  faltaNoLancamento,
  lancamentosDoMes,
  lancamentosNoTotal,
  linhasDoExtrato,
  mapaPorCategoria,
  parcelaNoMes,
  parteDaFatura,
  previsaoDeEmissao,
  quandoEntra,
  saldoDo,
  sentidoDa,
  situacaoEmissao,
  valorDaFatura,
} from "./fatura";
import { idFixo } from "./formato";
import { calcularRepasse, gerarCobrancas, idDaFatura, idDoRepasse, linhasCompletas, situacao, totalCobranca } from "./locacao";
import { REGRAS } from "./regras";
import type { Cobranca, Contrato, LancamentoContrato, LancamentoFatura } from "./tipos";

// antes do vencimento das faturas do teste: sem multa nem juros na conta
beforeAll(() => void vi.useFakeTimers({ now: new Date("2026-05-01T12:00:00-03:00") }));
afterAll(() => void vi.useRealTimers());

const contrato = (p: Partial<Contrato> = {}): Contrato => ({
  id: "k",
  codigo: "L1",
  imovel: "Ap 1",
  endereco: "",
  bairro: "",
  proprietario: { nome: "Dono", doc: "", tel: "", email: "", pix: "dono@pix" },
  inquilino: { nome: "Inquilino", doc: "", tel: "", email: "" },
  aluguel: 2000,
  condominio: 0,
  iptuMensal: 0,
  encargosNoBoleto: false,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-01-20",
  fim: "2028-07-20",
  indice: "IPCA",
  ultimoReajuste: "2026-01-20",
  garantia: "",
  garantiaVence: "",
  seguroVence: "",
  imoveisDoDono: 1,
  multaPct: 10,
  jurosMes: 1,
  status: "ativo",
  checklist: {},
  saida: {},
  obs: "",
  ...p,
});
const cob = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c",
  contratoId: "k",
  comp: "2026-05",
  vencimento: "2026-05-10",
  aluguel: 2000,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  avisos: [],
  ...p,
});
const lan = (p: Partial<LancamentoContrato> = {}): LancamentoContrato =>
  ({ id: "l1", categoria: "Água", debito: "locatario", credito: "locador", valor: 100, tipo: "unico", comp: "2026-05", ...p }) as LancamentoContrato;
const linha = (p: Partial<LancamentoFatura> = {}): LancamentoFatura =>
  ({ id: "x", categoria: "Água", debito: "locatario", credito: "locador", valor: 100, ...p }) as LancamentoFatura;
/** tudo o que sai de um lado entra em outro */
const fecha = (c: Cobranca, k = contrato(), r = REGRAS) => {
  const linhas = linhasCompletas(c, k, r);
  const [paga, dono, sarto] = (["locatario", "locador", "intermediador"] as const).map((l) => parteDaFatura(l, linhas).total);
  expect(Math.round((dono + sarto) * 100)).toBe(Math.round(paga * 100));
  return { paga, dono, sarto, linhas };
};

describe("quando o lançamento entra na fatura", () => {
  it("único só no mês dele; recorrente até o fim; parcelado conta as parcelas", () => {
    expect([1, 5, 6].map((m) => parcelaNoMes(lan(), `2026-0${m}`))).toEqual([null, 1, null]);
    const rec = lan({ tipo: "recorrente", ate: "2026-08" });
    expect(["2026-04", "2026-05", "2026-08", "2026-09"].map((m) => parcelaNoMes(rec, m))).toEqual([null, 1, 4, null]);
    expect(parcelaNoMes(lan({ tipo: "recorrente" }), "2030-05")).toBe(49);
    const par = lan({ tipo: "parcelado", parcelas: 3, comp: "2026-11" });
    expect(["2026-10", "2026-11", "2027-01", "2027-02"].map((m) => parcelaNoMes(par, m))).toEqual([null, 1, 3, null]);
    // começou fora do painel, na 4ª de 6
    expect(["2026-05", "2026-07", "2026-08"].map((m) => parcelaNoMes(lan({ tipo: "parcelado", parcelas: 6, parcela: 4 }), m))).toEqual([4, 6, null]);
  });
  it("cancelado para de entrar do mês escolhido em diante", () => {
    const l = lan({ tipo: "recorrente", canceladoDe: "2026-07" });
    expect(["2026-06", "2026-07", "2026-08"].map((m) => parcelaNoMes(l, m))).toEqual([2, null, null]);
    expect(quandoEntra(l)).toBe("Todo mês desde mai/26, cancelado a partir de jul/26");
    expect(quandoEntra(lan({ canceladoDe: "2026-05" }))).toBe("Cancelado");
    expect(quandoEntra(lan({ tipo: "parcelado", parcelas: 6, parcela: 4 }))).toBe("Parcelas 4 a 6, de mai/26 a jul/26");
  });
  it("em % acompanha o aluguel do mês e guarda a parcela e a DIMOB", () => {
    const k = contrato({ lancamentos: [lan({ emPct: true, valor: 5, tipo: "parcelado", parcelas: 2, dimob: true, taxaAdm: true, descricao: " garagem " })] });
    expect(lancamentosDoMes(k, "2026-06", 3000)).toEqual([
      {
        id: "l1-2026-06",
        regraId: "l1",
        categoria: "Água",
        debito: "locatario",
        credito: "locador",
        valor: 150,
        taxaAdm: true,
        dimob: true,
        parcela: "2 de 2",
        descricao: "garagem",
      },
    ]);
    // carência: percentual de zero não vira linha
    expect(lancamentosDoMes(k, "2026-06", 0)).toEqual([]);
  });
  it("não salva sem categoria, sem valor, com os dois lados iguais ou em fatura fechada", () => {
    expect(faltaNoLancamento(lan())).toEqual([]);
    expect(faltaNoLancamento(lan({ categoria: " ", valor: 0, credito: "locatario" }))).toEqual(["categoria", "De e Para precisam ser diferentes", "valor"]);
    expect(faltaNoLancamento(lan({ tipo: "parcelado", parcelas: 1 }))).toEqual(["número de parcelas (2 ou mais)"]);
    expect(faltaNoLancamento(lan({ tipo: "parcelado", parcelas: 3, parcela: 4 }))).toEqual(["a primeira parcela passa do total"]);
    expect(faltaNoLancamento(lan({ emPct: true, valor: 101 }))).toEqual(["o percentual passa de 100%"]);
    expect(faltaNoLancamento(lan({ tipo: "recorrente", ate: "2026-04" }))).toEqual(["o último mês vem antes do primeiro"]);
    expect(faltaNoLancamento(lan(), [cob({ pagoEm: "2026-05-10" })], "k")[0]).toMatch(/já está paga/);
    expect(faltaNoLancamento(lan(), [cob()], "k")).toEqual([]);
  });
  it("mudar o lançamento só mexe nas faturas em aberto, e só nas que mudaram", () => {
    const k = contrato({ lancamentos: [lan({ tipo: "recorrente" })] });
    const abertas = [cob({ id: "a" }), cob({ id: "b", comp: "2026-06", pagoEm: "2026-06-10" }), cob({ id: "c", comp: "2026-07", cancelada: { em: "", por: "", motivo: "" } })];
    const m = aplicarNasAbertas(k, abertas);
    expect(m.map((c) => c.id)).toEqual(["a"]);
    expect(m[0].lancamentos).toHaveLength(1);
    expect(aplicarNasAbertas(k, m)).toEqual([]);
    // tirou o lançamento: a fatura volta ao que era
    expect(aplicarNasAbertas(contrato(), m)[0]).toEqual(abertas[0]);
  });
  it("toda categoria sugere dois lados diferentes", () => {
    for (const c of CATEGORIAS_FATURA) expect(sentidoDa(c).debito).not.toBe(sentidoDa(c).credito);
    expect(sentidoDa("Desconto")).toMatchObject({ debito: "locador", credito: "locatario", taxaAdm: true });
  });
});

describe("fatura De/Para", () => {
  it("o que o locatário paga é o que o locador recebe mais o que fica com a Sarto", () => {
    const c = cob({
      encargos: 600,
      lancamentos: [linha({ valor: 80 }), linha({ id: "y", categoria: "Manutenção e reparos", debito: "locador", credito: "locatario", valor: 30.55 })],
    });
    expect(lancamentosNoTotal(c)).toBe(49.45);
    expect(valorDaFatura(c)).toBe(2649.45);
    const f = fecha(c, contrato(), { ...REGRAS, taxaBancaria: 3.5 });
    expect(f.paga).toBe(2649.45);
    // 2.000 + 49,45 dos lançamentos − 200 de taxa − 3,50 da tarifa
    expect(f.dono).toBe(1845.95);
    expect(f.sarto).toBe(803.5);
    fecha(cob({ extra: 1000, extraMotivo: "Multa rescisória" }));
    fecha(cob({ extra: 50, extraMotivo: "Chaves" }));
    fecha(cob({ irrf: 120 }));
    fecha(cob({ pagoEm: "2026-05-20", valorPago: 2210 }));
    fecha(cob({ pagoEm: "2026-05-20", valorPago: 1990 }));
  });
  it("a taxa incide sobre o aluguel mais os lançamentos marcados", () => {
    const c = cob({ lancamentos: [linha({ valor: 500, taxaAdm: true }), linha({ id: "y", valor: 300 })] });
    expect(baseDaTaxa(c)).toBe(2500);
    const r = calcularRepasse(c, contrato(), REGRAS, 0, "", "r");
    expect(r).toMatchObject({ taxa: 250, lancamentos: 800, liquido: 2550 });
    // desconto maior que o aluguel não vira taxa negativa
    expect(baseDaTaxa(cob({ lancamentos: [linha({ debito: "locador", credito: "locatario", valor: 5000, taxaAdm: true })] }))).toBe(0);
  });
  it("o extrato soma exatamente o líquido, com o repasse dividido entre os donos", () => {
    const k = contrato({ coproprietarios: [{ id: "c1", nome: "Beto", doc: "", tel: "", email: "", parte: 33.33 }] as Contrato["coproprietarios"] });
    const c = cob({ irrf: 100, lancamentos: [linha({ valor: 77.77, dimob: true })] });
    const r = calcularRepasse(c, k, { ...REGRAS, taxaBancaria: 2.9 }, 10, "Chaveiro", "r");
    expect(r.liquido).toBe(1764.87);
    expect(r.partes?.reduce((a, p) => a + Math.round(p.valor * 100), 0)).toBe(176487);
    expect(r.lancamentosDimob).toBe(77.77);
    const l = linhasDoExtrato(r, c);
    expect(l.map(([n]) => n)).toEqual(["Aluguel recebido", "Água", "Taxa de administração (10%)", "Imposto de renda retido pelo inquilino", "Taxa bancária", "Chaveiro"]);
    expect(Math.round(l.reduce((a, [, v]) => a + v, 0) * 100)).toBe(176487);
    // a fatura mudou depois do repasse: o extrato mostra o que foi repassado, sem abrir linha errada
    expect(linhasDoExtrato(r, cob())[1]).toEqual(["Lançamentos da fatura", 77.77]);
  });
  it("sem nada a transferir não há tarifa do banco", () => {
    const k = contrato();
    const primeira = calcularRepasse(cob({ comp: "2026-02" }), k, { ...REGRAS, taxaBancaria: 5 }, 0, "", "r");
    expect(primeira).toMatchObject({ liquido: 0, status: "pago" });
    expect(primeira.taxaBancaria).toBeUndefined();
  });
  it("o mapa junta por categoria e cada linha fecha", () => {
    const k = contrato();
    const m = mapaPorCategoria([linhasCompletas(cob({ lancamentos: [linha()] }), k, REGRAS), linhasCompletas(cob({ id: "d" }), k, REGRAS)]);
    expect(m.linhas[0]).toEqual({ categoria: "Aluguel", locatario: 4000, locador: 4000, intermediador: 0 });
    expect(m.linhas.find((l) => l.categoria === "Taxa de administração")).toEqual({ categoria: "Taxa de administração", locatario: 0, locador: -400, intermediador: 400 });
    for (const l of [...m.linhas, m.total]) expect(l.locador + l.intermediador).toBeCloseTo(l.locatario, 2);
    expect(m.total.locatario).toBe(4100);
    expect(saldoDo("intermediador", [linha()])).toBe(0);
  });
});

describe("emissão e cancelamento", () => {
  it("a fatura sai no prazo de Configurações antes do vencimento", () => {
    expect(previsaoDeEmissao("2027-01-05", REGRAS)).toBe("2026-12-26");
    expect(situacaoEmissao("2027-01-05", REGRAS, "2026-12-25")).toBe("agendada");
    expect(situacaoEmissao("2027-01-05", REGRAS, "2026-12-26")).toBe("emitir");
    expect(previsaoDeEmissao("2027-01-05", { faturaDiasAntes: -3 })).toBe("2027-01-05");
  });
  it("cancelada não cobra, não atrasa e não é gerada de novo", () => {
    const c = cob({ cancelada: { em: "2026-05-01T10:00:00.000Z", por: "V", motivo: "duplicada" } });
    expect(totalCobranca(c)).toBe(0);
    expect(situacao(c, "2026-12-01")).toBe("cancelada");
    expect(gerarCobrancas([contrato()], [c], "2026-05")).toEqual([]);
  });
  it("gerar de dois lugares dá a mesma fatura, com os lançamentos do mês", () => {
    const k = contrato({ lancamentos: [lan()] });
    const [a] = gerarCobrancas([k], [], "2026-05");
    expect(a.id).toBe(idDaFatura("k", "2026-05"));
    expect(a.id).toBe(gerarCobrancas([k], [], "2026-05")[0].id);
    expect(valorDaFatura(a)).toBe(2100);
    expect(idDoRepasse("k", "2026-05")).not.toBe(a.id);
  });
  it("empresa que retém: a fatura nasce com a sugestão do imposto", () => {
    const k = contrato({
      aluguel: 6000,
      reteIr: true,
      inquilino: { nome: "Empresa", doc: "11222333000181", tel: "", email: "" },
      proprietario: { nome: "D", doc: "52998224725", tel: "", email: "", pix: "" },
    });
    const [c] = gerarCobrancas([k], [], "2026-05", [], REGRAS);
    // 6.000 − 600 da taxa = 5.400: 27,5% − 908,73
    expect(c.irrf).toBe(576.27);
    expect(valorDaFatura(c)).toBe(5423.73);
    expect(gerarCobrancas([{ ...k, reteIr: false }], [], "2026-05", [], REGRAS)[0].irrf).toBeUndefined();
  });
  it("id montado cabe no banco e não confunde dois parecidos", () => {
    const longo = "a".repeat(58);
    expect(idFixo("fat", "k", "2026-05")).toBe("fat-k-2026-05");
    expect(idFixo("fat", longo, "2026-05").length).toBeLessThanOrEqual(60);
    expect(idFixo("fat", longo, "2026-05")).not.toBe(idFixo("fat", longo, "2026-06"));
  });
});
