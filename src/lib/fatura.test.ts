import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  aplicarNasAbertas,
  baseDaTaxa,
  CATEGORIAS_FATURA,
  faltaNoLancamento,
  lancamentosDoMes,
  lancamentosNoTotal,
  linhasDaFatura,
  linhasDoExtrato,
  mapaPorCategoria,
  mesesParaEscolher,
  nomeLado,
  parcelaNoMes,
  parteDaFatura,
  previsaoDeEmissao,
  quandoEntra,
  saldoDo,
  sentidoDa,
  situacaoEmissao,
  textoCancelada,
  valorDaFatura,
} from "./fatura";
import { idFixo } from "./formato";
import { calcularRepasse, gerarCobrancas, idDaFatura, idDoRepasse, linhasCompletas, situacao, totalCobranca } from "./locacao";
import { REGRAS } from "./regras";
import type { Cobranca, Contrato, LancamentoContrato, LancamentoFatura, Repasse } from "./tipos";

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
    // 6.000 − 607,20 (mais que os 600 da taxa) = 5.392,80: 27,5% − 908,73 = 574,29, menos 179,75 da redução
    expect(c.irrf).toBe(394.54);
    expect(valorDaFatura(c)).toBe(5605.46);
    expect(gerarCobrancas([{ ...k, reteIr: false }], [], "2026-05", [], REGRAS)[0].irrf).toBeUndefined();
  });
  it("id montado cabe no banco e não confunde dois parecidos", () => {
    const longo = "a".repeat(58);
    expect(idFixo("fat", "k", "2026-05")).toBe("fat-k-2026-05");
    expect(idFixo("fat", longo, "2026-05").length).toBeLessThanOrEqual(60);
    expect(idFixo("fat", longo, "2026-05")).not.toBe(idFixo("fat", longo, "2026-06"));
  });
});

describe("cada linha sai do lado certo", () => {
  it.each([
    ["Desconto", "locador", "locatario", true, true],
    ["Manutenção e reparos", "locador", "locatario", false, false],
    ["Reembolso", "locador", "locatario", false, false],
    ["Aluguel", "locatario", "locador", true, true],
    ["Garagem", "locatario", "locador", true, true],
    ["Taxa de vistoria", "locatario", "intermediador", false, false],
    ["Seguro incêndio", "locatario", "intermediador", false, false],
    ["Seguro fiança", "locatario", "intermediador", false, false],
    ["Água", "locatario", "locador", false, false],
  ])("%s: de %s para %s", (categoria, debito, credito, taxaAdm, dimob) => {
    expect(sentidoDa(categoria)).toEqual({ debito, credito, taxaAdm, dimob });
  });
  const rep = (p: Partial<Repasse> = {}): Repasse => ({ bruto: 2000, taxaPct: 10, taxa: 200, descontos: 0, descontoMotivo: "", ...p }) as Repasse;
  const curta = (c: Cobranca, r: Repasse, acrescimo?: number) =>
    linhasDaFatura(c, r, acrescimo).map((l) => `${l.id}|${l.categoria}|${l.debito}>${l.credito}|${l.valor}|${l.origem}`);
  it("a fatura com tudo: aluguel, contas, extra, lançamento, atraso, imposto, taxa, banco e desconto", () => {
    const c = cob({ encargos: 300, extra: 50, irrf: 80, lancamentos: [linha()] });
    expect(curta(c, rep({ encargos: 120, taxaBancaria: 3.5, descontos: 40 }), 25.5)).toEqual([
      "aluguel|Aluguel|locatario>locador|2000|calculo",
      "encargos|Condomínio e IPTU|locatario>intermediador|300|calculo",
      "extra|Valor extra|locatario>intermediador|50|calculo",
      "x|Água|locatario>locador|100|lancamento",
      "acrescimo|Multa e juros do atraso|locatario>intermediador|25.5|calculo",
      "irrf|Imposto de renda retido|locador>locatario|80|calculo",
      "inclusos|Condomínio e IPTU inclusos no aluguel|locador>intermediador|120|calculo",
      "taxa|Taxa de administração|locador>intermediador|200|calculo",
      "bancaria|Taxa bancária|locador>intermediador|3.5|calculo",
      "descontos|Desconto no repasse|locador>intermediador|40|calculo",
    ]);
  });
  it("sem valor não há linha; pago a menos, taxa do 1º mês e motivos com o nome deles", () => {
    expect(curta(cob(), rep({ taxa: 0 }))).toEqual(["aluguel|Aluguel|locatario>locador|2000|calculo"]);
    const nomes = (c: Cobranca, r: Repasse, a?: number) => linhasDaFatura(c, r, a).map((l) => l.categoria);
    expect(nomes(cob({ extra: 10, extraMotivo: " Chave " }), rep({ tipoTaxa: "captacao", descontos: 5, descontoMotivo: "Reparo" }), -30)).toEqual([
      "Aluguel",
      "Chave",
      "Recebido a menos",
      "Intermediação (1º aluguel)",
      "Reparo",
    ]);
    expect(nomes(cob(), rep({ tipoTaxa: "renovacao" }))).toContain("Administração e renovação");
  });
  it("a multa rescisória é do dono, menos a parte da Sarto", () => {
    const l = curta(cob({ extra: 900, extraMotivo: "Multa rescisória" }), rep({ rescisoriaSarto: 200 }));
    expect(l).toContain("rescisoria-dono|Multa rescisória|locatario>locador|700|calculo");
    expect(l).toContain("rescisoria-sarto|Multa rescisória, parte da Sarto|locatario>intermediador|200|calculo");
    expect(l.some((x) => x.startsWith("extra|"))).toBe(false);
  });
  it("o extrato abre os lançamentos quando somam o que foi repassado; senão, mostra o total", () => {
    const tudo = rep({ lancamentos: 60, encargos: 120, irrf: 80, taxaBancaria: 3.5, descontos: 40, descontoMotivo: "Reparo" });
    const fim = [
      ["Taxa de administração (10%)", -200],
      ["Condomínio e IPTU (inclusos no aluguel)", -120],
      ["Imposto de renda retido pelo inquilino", -80],
      ["Taxa bancária", -3.5],
      ["Reparo", -40],
    ];
    const ls = [
      linha(),
      linha({ id: "y", categoria: "Reembolso", debito: "locador", credito: "locatario", valor: 40, parcela: "1 de 2", descricao: "torneira" }),
      linha({ id: "z", credito: "intermediador" }),
    ];
    expect(linhasDoExtrato(tudo, { lancamentos: ls })).toEqual([["Aluguel recebido", 2000], ["Água", 100], ["Reembolso (1 de 2), torneira", -40], ...fim]);
    // a fatura mudou depois do repasse: o extrato não pode contradizer o que foi pago
    expect(linhasDoExtrato(tudo, { lancamentos: [linha({ valor: 999 })] })).toEqual([["Aluguel recebido", 2000], ["Lançamentos da fatura", 60], ...fim]);
    expect(linhasDoExtrato(rep({ taxaPct: 100, taxa: 2000 }))).toEqual([
      ["Aluguel recebido", 2000],
      ["Intermediação (1º aluguel)", -2000],
    ]);
  });
});

describe("os limites do lançamento", () => {
  const falta = (p: Partial<LancamentoContrato>, c: Partial<Cobranca>[] = []) =>
    faltaNoLancamento(
      lan(p),
      c.map((x) => cob(x)),
      "k",
    );
  it("aceita o valor da borda e recusa o que passa dela", () => {
    expect(falta({ emPct: true, valor: 100 })).toEqual([]);
    expect(falta({ emPct: true, valor: 100.01 })).toEqual(["o percentual passa de 100%"]);
    expect(falta({ emPct: true, valor: 0 })).toEqual(["percentual"]);
    expect(falta({ valor: 101 })).toEqual([]);
    expect(falta({ comp: "2026-5" })).toEqual(["mês"]);
    expect(falta({ comp: "x2026-05" })).toEqual(["mês"]);
    expect(falta({ tipo: "parcelado", parcelas: 2 })).toEqual([]);
    expect(falta({ tipo: "parcelado", parcelas: 1 })).toEqual(["número de parcelas (2 ou mais)"]);
    expect(falta({ tipo: "parcelado", parcelas: 3, parcela: 3 })).toEqual([]);
    expect(falta({ tipo: "parcelado", parcelas: 3, parcela: 4 })).toEqual(["a primeira parcela passa do total"]);
    expect(falta({ tipo: "recorrente", ate: "2026-05" })).toEqual([]);
    expect(falta({ tipo: "recorrente", ate: "2026-04" })).toEqual(["o último mês vem antes do primeiro"]);
  });
  it("só a fatura fechada do mesmo contrato e do mesmo mês impede", () => {
    const paga = { pagoEm: "2026-05-05" };
    expect(falta({}, [paga])).toEqual(["a fatura de mai/26 já está paga: escolha outro mês"]);
    expect(falta({}, [{ cancelada: { em: "2026-05-02T10:00:00", por: "Ana", motivo: "" } }])).toEqual(["a fatura de mai/26 já está cancelada: escolha outro mês"]);
    expect(falta({}, [{ ...paga, contratoId: "outro" }])).toEqual([]);
    expect(falta({}, [{ ...paga, comp: "2026-04" }])).toEqual([]);
    expect(falta({}, [{}])).toEqual([]);
    expect(falta({ tipo: "recorrente" }, [paga])).toEqual([]);
  });
  it("diz quando entra, quem é cada lado e quem cancelou", () => {
    expect(quandoEntra(lan({ canceladoDe: "2026-08", tipo: "recorrente", ate: "2026-12" }))).toBe("Todo mês desde mai/26 até dez/26, cancelado a partir de ago/26");
    expect(quandoEntra(lan({ tipo: "parcelado", parcelas: 5, parcela: 3 }))).toBe("Parcelas 3 a 5, de mai/26 a jul/26");
    expect(quandoEntra(lan())).toBe("Só em mai/26");
    expect([nomeLado("locatario"), nomeLado("locador"), nomeLado("intermediador")]).toEqual(["Locatário", "Locador", "Sarto"]);
    expect(textoCancelada({ cancelada: { em: "2026-05-02T10:00:00", por: "Ana", motivo: "duplicada" } })).toBe("Cancelada em 02/05/2026 por Ana: duplicada");
    expect(textoCancelada({})).toBe("");
    const meses = mesesParaEscolher("2026-05-20");
    expect([meses.length, meses[0], meses.at(-1)]).toEqual([16, "2026-02", "2027-05"]);
  });
});
