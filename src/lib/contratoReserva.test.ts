import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import {
  assinantesDaReserva,
  atualizarMinuta,
  camposDaReserva,
  condicoesDaReserva,
  datasDaLiberacao,
  ehDeReserva,
  entradaDa,
  enviosDaReserva,
  faltaNoContrato,
  impedeAssinatura,
  minutaDaReserva,
  mudouDepois,
  novaMinutaDaReserva,
  pendenciasDosContratos,
  situacaoContrato,
  vencimentoPassou,
} from "./contratoReserva";
import { docxDeTexto, preencherDocx, textoDoDocx } from "./docx";
import { liberaSemRevisao, preencher, usaWordDoModelo } from "./juridico";
import { comValores, novaReserva, situacaoReserva } from "./reservas";
import type { Assinatura, Empreendimento, Minuta, Modelo, ReservaLancamento, TabelaVendas } from "./tipos";

// tudo inventado: empreendimento, pessoas, valores e CPFs de exemplo (válidos só na conta dos dígitos)
const COLUNAS = ["Valor final", "Entrada 10%", "Opção 1 · 36x", "Opção 2 · 36x", "Opção 2 · 6 balões", "Saldo 60% entrega", "Opção 3 · 1 a 24", "Opção 3 · 25 a 60"];
const tabela: TabelaVendas = {
  versao: "V3",
  titulo: "",
  arquivo: "",
  importadaEm: "2026-12-01T12:00:00.000Z",
  blocos: [
    { nome: "Sem vaga", vaga: false, colunas: COLUNAS },
    { nome: "Com vaga", vaga: true, colunas: COLUNAS },
  ],
  unidades: [
    {
      n: "702",
      pavimento: 7,
      tipologia: "Studio",
      area: 32.5,
      varanda: 0,
      vista: "Praça",
      // 200.000: 10% de entrada, 30% nas mensais (ou 15% + 15% nos balões) e 60% na entrega; a opção 3 tem juros
      precos: [
        [200000, 20000, 1667, 834, 5000, 120000, 3200, 3600],
        [220000, 22000, 1834, 917, 5500, 132000, 3500, 3900],
      ],
    },
    { n: "101", pavimento: 0, tipologia: "", area: 0, varanda: 0, vista: "", precos: [[150000, 15000, 1250, 625, 3750, 90000, 2400, 2700]] },
  ],
};
const emp = (x: Partial<Empreendimento> = {}): Empreendimento => ({
  id: "e1",
  nome: "Torre Teste",
  incorporadora: "Construtora Teste",
  tabela,
  obs: "",
  criadoEm: "2026-12-01",
  contrato: {
    modeloId: "mod1",
    valorReserva: 5000,
    incorporadora: { nome: "Rui Diretor Teste", email: "rui@exemplo.com", tel: "", cpf: "" },
    sarto: { nome: "Lia Sarto Teste", email: "lia@exemplo.com", tel: "", cpf: "" },
  },
  ...x,
});
const AGORA = "2026-12-20T12:00:00.000Z";
const HOJE = "2026-12-20";
const igor = { em: AGORA, por: "Igor" };
const reserva = (x: Partial<ReservaLancamento> = {}, e = emp()): ReservaLancamento =>
  comValores(
    {
      ...novaReserva("e1", HOJE, "702"),
      id: "r1",
      cliente: "Ana Exemplo Teste",
      cpf: "12345678909",
      telefone: "62999990000",
      email: "ana@exemplo.com",
      rg: "1234567 SSP/GO",
      nacionalidade: "brasileira",
      estadoCivil: "solteira",
      profissao: "professora",
      endereco: "Rua Um, nº 1, Centro, Anápolis/GO, CEP 75000-000",
      conta: "Pix ana@exemplo.com",
      vaga: "12",
      opcao: "Opção 2",
      ...x,
    },
    undefined,
    e,
    AGORA,
  );
const paga = (x: Partial<ReservaLancamento> = {}): ReservaLancamento => ({ ...reserva(x), confirmada: igor });
const modelo: Modelo = {
  id: "mod1",
  nome: "Reserva",
  grupo: "Lançamento",
  corpo: "Entre {{incorporadora}} e {{proponente_qualificacao}}. Unidade: {{unidade_descricao}}. Preço: {{preco}}. Vence em {{reserva_vencimento}}. {{condicoes_pagamento}}.",
  validado: { em: AGORA, por: "Gabi" },
};
const minuta = (x: Partial<Minuta> = {}, r = reserva()): Minuta => ({
  ...novaMinutaDaReserva(r, emp(), modelo, { id: "m1", agora: AGORA, hoje: HOJE, prazo: AGORA }),
  ...x,
});
const liberada = (r = reserva()) => {
  const m = minuta({}, r);
  return { ...m, status: "liberada" as const, texto: preencher(modelo.corpo, m.campos), revisao: { em: AGORA, por: "Gabi" } };
};
const envio = (x: Partial<Assinatura> = {}): Assinatura => ({
  id: "env1",
  documentoId: "d1",
  contratacaoId: "",
  reservaId: "r1",
  doc: "reserva",
  arquivo: { chave: "", nome: "Contrato.docx" },
  assinantes: [],
  status: "enviado",
  enviado: { em: AGORA, por: "Igor" },
  ...x,
});
/** o espaço depois do R$ é inquebrável */
const limpo = (t: string) => t.replace(/\s/g, " ");

describe("condições de pagamento do contrato", () => {
  const condicoes = (x: Partial<ReservaLancamento>) => limpo(condicoesDaReserva(reserva(x)));
  it("fecha com o preço: a sobra do arredondamento vai para a última mensal", () => {
    // 220.000 - 22.000 - 6 x 5.500 - 132.000 = 33.000 em 36: 35 de 916 e a última de 940
    expect(condicoes({ opcao: "Opção 2" })).toBe(
      "36 parcelas mensais, sendo as 35 primeiras de R$ 916,00 e a última de R$ 940,00; 6 balões de R$ 5.500,00, um a cada 6 meses; e saldo de R$ 132.000,00 na entrega das chaves",
    );
    expect(35 * 916 + 940 + 6 * 5500 + 132000 + 22000).toBe(220000);
    // sem vaga usa o outro bloco: 60.000 em 36
    expect(condicoes({ opcao: "Opção 1", vaga: "" })).toBe(
      "36 parcelas mensais, sendo as 35 primeiras de R$ 1.666,00 e a última de R$ 1.690,00; e saldo de R$ 120.000,00 na entrega das chaves",
    );
  });
  it("parcelas que passam do preço têm juros: saem como estão na tabela, sem o saldo das outras opções", () => {
    expect(condicoes({ opcao: "Opção 3" })).toBe("24 parcelas mensais de R$ 3.500,00, da 1ª à 24ª; e 36 parcelas mensais de R$ 3.900,00, da 25ª à 60ª");
  });
  it("conta que não fecha, opção não escolhida ou coluna desconhecida ficam vazias, sem inventar", () => {
    expect(condicoes({ opcao: "" })).toBe("");
    const solta = { opcao: "Opção 1", colunas: ["Valor final", "Entrada 10%", "Opção 1 · 36x"], valores: [220000, 22000, 1000] };
    expect(condicoesDaReserva(solta)).toBe("");
    expect(condicoesDaReserva({ ...solta, valores: [220000, 22000, 5500] })).not.toBe("");
    expect(condicoesDaReserva({ ...solta, valores: [220000, 0, 5500] })).toBe("");
    expect(condicoesDaReserva({ ...solta, colunas: ["Valor final", "Entrada 10%", "Opção 1 · à vista"] })).toBe("");
  });
  it("a folga é o arredondamento de até R$ 1 por parcela, nem um real a mais", () => {
    // 100.000 - 10.000 = 90.000 em 10: folga de 12 reais
    const de = (parcela: number, total = 100000) =>
      condicoesDaReserva({ opcao: "Opção 1", colunas: ["Valor final", "Entrada", "Opção 1 · 10x"], valores: [total, 10000, parcela] });
    expect(limpo(de(9000))).toBe("10 parcelas mensais de R$ 9.000,00");
    expect(limpo(de(9000, 100012))).toBe("10 parcelas mensais, sendo as 9 primeiras de R$ 9.001,00 e a última de R$ 9.003,00");
    expect(de(9000, 100013)).toBe("");
  });
  it("com desconto, o texto é o do preço inteiro, e a entrada fica para quem gera o contrato", () => {
    const e = emp({ descontos: { vista: 10, parcelas: 6, vezes: 7, semCorrecao: true, fluxo: 3, parte: 40 } });
    const com = (opcao: string) => reserva({ opcao }, e);
    const texto = (opcao: string) => limpo(condicoesDaReserva(com(opcao)));
    const abatido = (pct: string) => `, já com o desconto de ${pct} sobre o preço de tabela de R$ 220.000,00`;
    expect(texto("À vista")).toBe(`pagamento integral, à vista, de R$ 198.000,00${abatido("10%")}`);
    expect(texto("Em 7 parcelas")).toBe(`7 parcelas mensais, sendo as 6 primeiras de R$ 29.542,85 e a última de R$ 29.542,90, sem correção do INCC${abatido("6%")}`);
    expect(texto("Fluxo de 40% à vista")).toBe(`R$ 85.360,00 à vista (40% do preço); e saldo de R$ 128.040,00 na entrega das chaves${abatido("3%")}`);
    const c = camposDaReserva(com("À vista"), e, HOJE);
    expect(limpo(c.preco)).toBe("R$ 198.000,00");
    expect(limpo(c.preco_tabela)).toBe("R$ 220.000,00");
    expect(c.desconto).toContain("10%");
    expect([c.entrada, c.entrada_saldo, c.entrada_parcelas]).toEqual(["", "", ""]);
    // as partes do preço somam o que o cliente paga
    expect(limpo(c.preco_composicao)).toContain("R$ 180.000,00");
    expect(limpo(c.preco_composicao)).toContain("R$ 18.000,00");
    // campo vazio trava a liberação: sem desconto, diz isso
    expect(camposDaReserva(reserva(), emp(), HOJE).desconto).toBe("sem desconto");
  });
  it("duas faixas de mensais: a sobra vai só para a última parcela da última faixa", () => {
    const r = { opcao: "Opção 1", colunas: ["Valor final", "Entrada", "Opção 1 · 1 a 2", "Opção 1 · 3 a 4"], valores: [1003, 100, 200, 250] };
    expect(limpo(condicoesDaReserva(r))).toBe(
      "2 parcelas mensais de R$ 200,00, da 1ª à 2ª; e 2 parcelas mensais, sendo a primeira de R$ 251,00 e a última de R$ 252,00, da 3ª à 4ª",
    );
    expect(100 + 2 * 200 + 251 + 252).toBe(1003);
  });
  it("coluna sem valor, só balão, sem preço ou sem opção: vazio, mesmo que a conta feche", () => {
    const r = { opcao: "Opção 1", colunas: ["Valor final", "Entrada", "Opção 1 · 10x", "Opção 1 · 2 balões"], valores: [1000, 100, 90, 0] };
    expect(condicoesDaReserva(r)).toBe("");
    expect(condicoesDaReserva({ ...r, valores: [1000, 100, 0, 450] })).toBe("");
    expect(condicoesDaReserva({ ...r, colunas: r.colunas.slice(0, 2).concat("Opção 1 · 2 balões"), valores: [1000, 100, 450] })).toBe("");
    expect(condicoesDaReserva({ ...r, valores: [0, 100, 90, 1] })).toBe("");
    expect(condicoesDaReserva({ ...r, opcao: "" })).toBe("");
    // 10 parcelas de 80 e 2 balões de 50: a mesma tabela, agora completa
    expect(condicoesDaReserva({ ...r, valores: [1000, 100, 80, 50] })).not.toBe("");
  });
  it("tabela montada no painel: entrada e entrega de cada opção, balão único, juros no nome e centavos", () => {
    const r = {
      opcao: "Opção 1",
      colunas: ["Valor final", "Opção 1 · entrada 10%", "Opção 1 · 3x", "Opção 1 · 1 balão", "Opção 1 · entrega 40%", "Opção 2 · entrada 20%"],
      valores: [1000, 100, 133.33, 100, 400, 200],
    };
    expect(entradaDa(r)).toBe(100);
    expect(entradaDa({ ...r, opcao: "Opção 2" })).toBe(200);
    expect(entradaDa({ ...r, opcao: "" })).toBe(0);
    expect(limpo(condicoesDaReserva(r))).toBe(
      "3 parcelas mensais, sendo as 2 primeiras de R$ 133,33 e a última de R$ 133,34; 1 balão de R$ 100,00; e saldo de R$ 400,00 na entrega das chaves",
    );
    const price = { opcao: "Opção 2", colunas: ["Valor final", "Entrada 10%", "Opção 2 · 120x (Price, 1% a.m.)"], valores: [100000, 10000, 1291] };
    expect(limpo(condicoesDaReserva(price))).toBe("120 parcelas mensais de R$ 1.291,00 (Price, 1% a.m.)");
  });
});

describe("campos do contrato", () => {
  const c = (x: Partial<ReservaLancamento> = {}, e = emp()) => Object.fromEntries(Object.entries(camposDaReserva(reserva(x, e), e, HOJE)).map(([k, v]) => [k, limpo(v)]));
  it("valores por extenso, saldo da entrada em parcelas e composição do preço com vaga", () => {
    expect(c({ entradaVezes: 3 })).toMatchObject({
      preco: "R$ 220.000,00",
      preco_extenso: "duzentos e vinte mil reais",
      preco_composicao: "sendo R$ 200.000,00 (duzentos mil reais) da unidade e R$ 20.000,00 (vinte mil reais) da vaga de garagem",
      reserva_valor: "R$ 5.000,00",
      reserva_extenso: "cinco mil reais",
      entrada: "R$ 22.000,00",
      entrada_saldo: "R$ 17.000,00",
      entrada_parcelas: "3 parcelas, sendo as 2 primeiras de R$ 5.666,66 e a última de R$ 5.666,68",
      saldo_preco: "R$ 198.000,00",
      tabela_versao: "V3",
      vaga: "12",
      reserva_vencimento: "21/12/2026",
      unidade_descricao: "unidade nº 702, 7º pavimento, tipologia Studio, posição Praça, com área privativa de 32,50 m² e vaga de garagem nº 12",
    });
    expect(c({ entradaVezes: 2 }).entrada_parcelas).toBe("2 parcelas de R$ 8.500,00");
    expect(c().entrada_parcelas).toBe("parcela única");
  });
  it("sem vaga, no térreo e sem os dados da tabela, não escreve o que não existe", () => {
    expect(c({ unidade: "101", vaga: "" })).toMatchObject({
      unidade_descricao: "unidade nº 101, térreo, sem vaga de garagem",
      vaga: "sem vaga",
      preco_composicao: "sem vaga de garagem",
    });
  });
  it("qualificação só sai completa: faltando um dado, o campo fica vazio e aparece como falta", () => {
    expect(c().proponente_qualificacao).toBe(
      "Ana Exemplo Teste, brasileira, solteira, professora, RG nº 1234567 SSP/GO, CPF nº 123.456.789-09, residente em Rua Um, nº 1, Centro, Anápolis/GO, CEP 75000-000, e-mail ana@exemplo.com, telefone (62) 99999-0000",
    );
    expect(c({ rg: " " }).proponente_qualificacao).toBe("");
    expect(faltaNoContrato(reserva({ rg: " ", endereco: undefined, opcao: "" }), emp({ contrato: { modeloId: "mod1" } }))).toEqual({
      cliente: ["RG", "Endereço", "Opção escolhida"],
      lancamento: ["Valor da reserva", "Quem assina pela incorporadora", "Quem assina pela Sarto"],
    });
    expect(faltaNoContrato(reserva(), emp())).toEqual({ cliente: [], lancamento: [] });
  });
  it("sem o valor da reserva, o saldo da entrada fica vazio em vez de errado", () => {
    expect(c({}, emp({ contrato: undefined }))).toMatchObject({ reserva_valor: "", reserva_extenso: "", entrada_saldo: "", entrada_parcelas: "", entrada: "R$ 22.000,00" });
  });
  it("entrada que não passa do valor da reserva não gera saldo negativo nem parcela de zero", () => {
    for (const valorReserva of [22000, 30000])
      expect(c({ entradaVezes: 3 }, emp({ contrato: { valorReserva } }))).toMatchObject({ entrada_saldo: "", entrada_parcelas: "", saldo_preco: "R$ 198.000,00" });
  });
  it("vaga sem preço próprio na tabela: não escreve vaga de R$ 0,00", () => {
    const precos = [tabela.unidades[0].precos[1], tabela.unidades[0].precos[1]];
    const igual = emp({ tabela: { ...tabela, unidades: [{ ...tabela.unidades[0], precos }] } });
    expect(c({}, igual).preco_composicao).toBe("");
  });
  it("cada dado do cliente vai para o seu campo, sem espaço sobrando; o que falta fica vazio", () => {
    expect(c({ rg: " 1 SSP ", conta: " Pix x " })).toMatchObject({
      proponente_rg: "1 SSP",
      proponente_nacionalidade: "brasileira",
      proponente_estado_civil: "solteira",
      proponente_profissao: "professora",
      proponente_telefone: "(62) 99999-0000",
      conta_devolucao: "Pix x",
    });
    const nada = c({ rg: undefined, nacionalidade: undefined, estadoCivil: undefined, profissao: undefined, endereco: undefined, conta: undefined, telefone: "" });
    for (const k of ["rg", "nacionalidade", "estado_civil", "profissao", "endereco", "telefone"]) expect(nada[`proponente_${k}`]).toBe("");
    expect(nada.conta_devolucao).toBe("");
    expect(faltaNoContrato(reserva({ nacionalidade: "", estadoCivil: "", profissao: "", telefone: "", email: "", conta: "" }), emp({ contrato: undefined }))).toEqual({
      cliente: ["Nacionalidade", "Estado civil", "Profissão", "Telefone", "E-mail", "Conta ou Pix para devolução"],
      lancamento: ["Valor da reserva", "Quem assina pela incorporadora", "Quem assina pela Sarto"],
    });
  });
  it("tabela que mudou depois da reserva não separa o preço da vaga", () => {
    const r = reserva();
    const nova = emp({ tabela: { ...tabela, versao: "V4" } });
    expect(camposDaReserva(r, nova, HOJE).preco_composicao).toBe("");
    const mesmaVersao = emp({ tabela: { ...tabela, unidades: [{ ...tabela.unidades[0], precos: [tabela.unidades[0].precos[0], [230000, 23000, 0, 0, 0, 0, 0, 0]] }] } });
    expect(camposDaReserva(r, mesmaVersao, HOJE).preco_composicao).toBe("");
  });
});

describe("a minuta da reserva", () => {
  it("nasce em rascunho, ligada à reserva, e a última vale", () => {
    const m = minuta();
    expect(m).toMatchObject({ reservaId: "r1", modeloId: "mod1", status: "rascunho", texto: "", titulo: "Contrato de reserva: unidade 702, Torre Teste" });
    expect(minutaDaReserva({ id: "r1" }, [minuta({ id: "a", criadaEm: "2026-12-01" }), m, minuta({ id: "x", reservaId: "r2", criadaEm: "2027-01-01" })])).toBe(m);
    expect(minutaDaReserva({ id: "r9" }, [m])).toBeUndefined();
  });
  it("reconhece o modelo de contrato de reserva pelos campos", () => {
    expect(ehDeReserva(modelo)).toBe(true);
    expect(ehDeReserva({ corpo: "{{comprador_nome}} {{preco}}" })).toBe(false);
  });
  it("aponta só o que o modelo usa e mudou; a data do dia não conta", () => {
    const m = minuta();
    expect(mudouDepois(m, reserva(), emp(), modelo, "2027-01-15")).toEqual([]);
    expect(mudouDepois(m, reserva({ endereco: "Rua Dois, nº 2" }), emp(), modelo, HOJE)).toEqual(["proponente_qualificacao"]);
    // a conta não está neste modelo
    expect(mudouDepois(m, reserva({ conta: "outra" }), emp(), modelo, HOJE)).toEqual([]);
    // sem o modelo, qualquer campo conta
    expect(mudouDepois(m, reserva({ conta: "outra" }), emp(), undefined, HOJE)).toEqual(["conta_devolucao"]);
    expect(mudouDepois(m, reserva({ unidade: "101", vaga: "" }), emp(), modelo, HOJE)).toEqual(
      ["proponente_qualificacao", "unidade_descricao", "preco", "condicoes_pagamento"].slice(1),
    );
  });
  it("atualizar troca o que mudou, guarda o que foi escrito à mão e pede revisão de novo", () => {
    const m = { ...liberada(), campos: { ...minuta().campos, entrada_parcelas: "combinado com o Igor", conta_devolucao: "" } };
    const n = atualizarMinuta(m, reserva({ endereco: "Rua Dois, nº 2" }), emp(), "2026-12-28");
    expect(n).toMatchObject({ status: "rascunho", texto: "", revisao: undefined });
    expect(n.campos.proponente_endereco).toBe("Rua Dois, nº 2");
    expect(n.campos.entrada_parcelas).toBe("combinado com o Igor");
    expect(n.campos.conta_devolucao).toBe("Pix ana@exemplo.com");
    expect(n.campos.reserva_vencimento).toBe("29/12/2026");
    expect(mudouDepois(n, reserva({ endereco: "Rua Dois, nº 2" }), emp(), modelo, HOJE)).toEqual([]);
    // vencimento escrito à mão fica
    const comData = { ...m, campos: { ...m.campos, reserva_vencimento: "05/01/2027" } };
    expect(atualizarMinuta(comData, reserva(), emp(), "2026-12-28").campos.reserva_vencimento).toBe("05/01/2027");
  });
});

describe("datas do contrato", () => {
  it("na liberação valem as do dia, e a data escrita à mão fica", () => {
    const m = minuta();
    const n = { ...m, ...datasDaLiberacao(m, "2026-12-23") };
    expect(n.campos.reserva_vencimento).toBe("24/12/2026");
    expect(n.campos.data_extenso).toContain("23 de dezembro de 2026");
    expect(n.campos.preco).toBe(m.campos.preco);
    // refeito depois, a data segue sendo a do dia
    expect(atualizarMinuta(n, reserva(), emp(), "2026-12-28").campos.reserva_vencimento).toBe("29/12/2026");
    const aMao = { ...m, campos: { ...m.campos, reserva_vencimento: "05/01/2027" } };
    expect(datasDaLiberacao(aMao, "2026-12-23").campos.reserva_vencimento).toBe("05/01/2027");
  });
  it("vencimento passado não vai para assinatura; no próprio dia, vai", () => {
    const m = liberada();
    const envia = (hoje: string, x: Minuta = m) => impedeAssinatura({ reserva: paga(), empreendimento: emp(), minuta: x, modelo, envios: [], agora: AGORA, hoje });
    expect(m.campos.reserva_vencimento).toBe("21/12/2026");
    expect(envia("2026-12-21")).toBeNull();
    expect(envia("2026-12-22")).toContain("já passou");
    // texto ajustado na revisão: vale o que a Gabi escreveu
    expect(vencimentoPassou({ ...m, texto: "Vence cinco dias depois da assinatura" }, modelo, "2027-01-10")).toBe(false);
    // modelo sem a data, sem modelo ou campo que não é data: nada a conferir
    const semData = { ...modelo, corpo: "{{proponente_nome}}" };
    expect(vencimentoPassou({ ...m, texto: preencher(semData.corpo, m.campos) }, semData, "2027-01-10")).toBe(false);
    expect(vencimentoPassou(m, undefined, "2027-01-10")).toBe(false);
    const livre = { ...m, campos: { ...m.campos, reserva_vencimento: "no dia da assinatura" } };
    expect(vencimentoPassou({ ...livre, texto: preencher(modelo.corpo, livre.campos) }, modelo, "2027-01-10")).toBe(false);
  });
});

describe("situação e envio do contrato", () => {
  const base = { reserva: paga(), empreendimento: emp(), modelo, envios: [] as Assinatura[], agora: AGORA, hoje: HOJE };
  it("só vai para assinatura liberado pela Gabi, com a reserva confirmada e a ficha igual", () => {
    expect(impedeAssinatura({ ...base, minuta: liberada() })).toBeNull();
    const docs = { comprovante: { nome: "c.pdf", chave: "nuvem:reservas/abc123.pdf", em: AGORA, por: "Igor" } };
    expect(situacaoReserva({ ...paga(), docs }, AGORA)).toBe("paga");
    expect(impedeAssinatura({ ...base, reserva: { ...paga(), docs }, minuta: liberada() })).toBeNull();
    expect(impedeAssinatura({ ...base, minuta: undefined })).toContain("depois que a Gabi liberar");
    expect(impedeAssinatura({ ...base, minuta: { ...liberada(), status: "em_revisao" } })).toContain("depois que a Gabi liberar");
    expect(impedeAssinatura({ ...base, reserva: reserva(), minuta: liberada() })).toContain("confirmada pela incorporadora");
    expect(impedeAssinatura({ ...base, reserva: { ...paga(), encerrada: { ...igor, motivo: "Cliente desistiu" } }, minuta: liberada() })).toContain(
      "confirmada pela incorporadora",
    );
    expect(impedeAssinatura({ ...base, reserva: paga({ endereco: "Rua Dois, nº 2" }), minuta: liberada() })).toContain("A ficha mudou");
  });
  it("não manda o mesmo contrato duas vezes; cancelado pode ir de novo", () => {
    expect(impedeAssinatura({ ...base, minuta: liberada(), envios: [envio()] })).toContain("já está no ClickSign");
    expect(impedeAssinatura({ ...base, minuta: liberada(), envios: [envio({ status: "assinado" })] })).toContain("já foi assinado");
    expect(impedeAssinatura({ ...base, minuta: liberada(), envios: [envio({ status: "cancelado" })] })).toBeNull();
  });
  it("o envio vale mais que a minuta, até ela ser refeita depois do cancelamento", () => {
    const cancelado = envio({ status: "cancelado", concluido: { em: "2026-12-21T10:00:00.000Z", por: "ClickSign" } });
    expect(situacaoContrato(undefined, [])).toBe("sem");
    expect(situacaoContrato(minuta(), [])).toBe("rascunho");
    expect(situacaoContrato(liberada(), [envio()])).toBe("enviado");
    expect(situacaoContrato(liberada(), [cancelado])).toBe("cancelado");
    expect(situacaoContrato(minuta({ status: "em_revisao" }), [cancelado])).toBe("em_revisao");
    expect(situacaoContrato({ ...liberada(), revisao: { em: "2026-12-22T10:00:00.000Z", por: "Gabi" } }, [cancelado])).toBe("liberada");
    expect(situacaoContrato(undefined, [cancelado])).toBe("cancelado");
    const velho = envio({ id: "v", enviado: { em: "2026-12-01", por: "Igor" } });
    expect(enviosDaReserva({ id: "r1" }, [velho, envio(), envio({ id: "o", reservaId: "r2" })]).map((a) => a.id)).toEqual(["env1", "v"]);
  });
  it("contrato assinado fora do painel entra como anexo e dispensa a minuta e o ClickSign", () => {
    const contrato = { nome: "contrato.pdf", chave: "nuvem:reservas/abc123.pdf", ...igor };
    const cancelado = envio({ status: "cancelado", concluido: { em: "2026-12-21T10:00:00.000Z", por: "ClickSign" } });
    expect(situacaoContrato(undefined, [], contrato)).toBe("anexado");
    expect(situacaoContrato(liberada(), [cancelado], contrato)).toBe("anexado");
    // o que está no ClickSign continua mandando
    expect(situacaoContrato(liberada(), [envio()], contrato)).toBe("enviado");
    expect(situacaoContrato(liberada(), [envio({ status: "assinado" })], contrato)).toBe("assinado");
    const comAnexo = { ...paga(), docs: { contrato } };
    expect(impedeAssinatura({ ...base, reserva: comAnexo, minuta: liberada() })).toContain("já tem um contrato anexado");
    expect(pendenciasDosContratos([emp()], [comAnexo], [], [], AGORA)).toEqual([]);
    expect(pendenciasDosContratos([emp()], [comAnexo], [liberada()], [cancelado], AGORA)).toEqual([]);
  });
  it("assinam o cliente, a incorporadora e a Sarto; sem e-mail, o pedido vai pelo WhatsApp", () => {
    expect(assinantesDaReserva(reserva(), emp()).map((a) => [a.nome, a.papel, a.canal, a.cpf])).toEqual([
      ["Ana Exemplo Teste", "proponente", "email", "12345678909"],
      ["Rui Diretor Teste", "incorporadora", "email", ""],
      ["Lia Sarto Teste", "sarto", "email", ""],
    ]);
    const semNada = assinantesDaReserva(reserva({ email: "" }), emp({ contrato: undefined }));
    expect(semNada.map((a) => [a.nome, a.papel, a.canal])).toEqual([
      ["Ana Exemplo Teste", "proponente", "whatsapp"],
      ["", "incorporadora", "email"],
    ]);
  });
  it("o Início mostra o que espera o comercial, só onde o modelo já foi escolhido", () => {
    const p = (minutas: Minuta[], envios: Assinatura[], r = paga(), e = emp()) => pendenciasDosContratos([e], [r], minutas, envios, AGORA).map((x) => [x.texto, x.grave]);
    expect(p([], [])).toEqual([["Gerar o contrato da unidade 702", false]]);
    expect(p([], [], reserva())).toEqual([]);
    expect(p([], [], paga(), emp({ contrato: undefined }))).toEqual([]);
    expect(p([], [], paga(), emp({ id: "e2" }))).toEqual([]);
    expect(p([minuta({ status: "em_revisao" })], [])).toEqual([]);
    expect(p([minuta({ status: "ajustar" })], [])).toEqual([["Ajustar o contrato da unidade 702, devolvido pela Gabi", true]]);
    expect(p([liberada()], [])).toEqual([["Mandar o contrato da unidade 702 para assinatura", false]]);
    expect(p([liberada()], [envio()])).toEqual([]);
    expect(p([liberada()], [envio({ status: "cancelado", concluido: { em: "2026-12-21", por: "ClickSign" } })])).toEqual([
      ["Contrato da unidade 702 cancelado ou recusado no ClickSign", true],
    ]);
  });
});

describe("só a Gabi libera a minuta", () => {
  const m = liberada();
  it("de outro perfil, liberar ou mexer no que foi revisado não entra", () => {
    expect(liberaSemRevisao({ ...m, status: "em_revisao" }, undefined)).toBe(false);
    expect(liberaSemRevisao(m, undefined)).toBe(true);
    expect(liberaSemRevisao(m, { ...m, status: "em_revisao" })).toBe(true);
    expect(liberaSemRevisao({ ...m, texto: "outro" }, m)).toBe(true);
    expect(liberaSemRevisao({ ...m, reservaId: "r2" }, m)).toBe(true);
    expect(liberaSemRevisao({ ...m, campos: { ...m.campos, preco: "R$ 1,00" } }, m)).toBe(true);
    expect(liberaSemRevisao({ ...m, base: { ...m.base, preco: "R$ 1,00" } }, m)).toBe(true);
    expect(liberaSemRevisao({ ...m, revisao: { em: AGORA, por: "Outro" } }, m)).toBe(true);
  });
  it("regravar a liberada sem mudar nada entra, na ordem de campos que o banco devolver", () => {
    const doBanco = { ...m, campos: Object.fromEntries(Object.entries(m.campos).reverse()), notas: "ok" };
    expect(liberaSemRevisao(m, doBanco)).toBe(false);
  });
});

describe("o Word do contrato", () => {
  it("usa o arquivo do modelo só enquanto o texto é o que a Gabi revisou", () => {
    const m = liberada();
    expect(usaWordDoModelo(m, { ...modelo, docx: "nuvem:modelos/abc123.docx" })).toBe(true);
    expect(usaWordDoModelo(m, modelo)).toBe(false);
    expect(usaWordDoModelo({ ...m, texto: `${m.texto} e mais` }, { ...modelo, docx: "x" })).toBe(false);
    expect(usaWordDoModelo(m, undefined)).toBe(false);
  });
  it("monta o mesmo documento no servidor: preenche os campos e guarda a formatação do modelo", async () => {
    const bruto = await docxDeTexto("CONTRATO\nPreço: {{preco}}");
    expect(await textoDoDocx(bruto)).toContain("{{preco}}");
    const pronto = await preencherDocx(bruto, { preco: "R$ 10,00" }, "RASCUNHO");
    const xml = new PizZip(await pronto.arrayBuffer()).file("word/document.xml")?.asText() ?? "";
    expect(xml).toContain("Preço: R$ 10,00");
    expect(xml).toContain("RASCUNHO");
    expect(pronto.type).toContain("wordprocessingml");
  });
});
