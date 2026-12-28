import { describe, expect, it } from "vitest";
import { cobrarCertidoes, comCertidoes, conferirLeitura, lerCertidao, resumoDossie, situacaoCert } from "./certidoes";
import { faltando, leadRepetido } from "./comercial";
import { diaNoMes, maisMeses, segundaDe } from "./datas";
import { dadosVazios, semExemplos } from "./base";
import { captacaoDoAnuncio, funilDoAnuncio, tipoDaCaptacao } from "./comercial";
import { dadosDemo } from "./exemplo.fixture";
import { lerCsv } from "./extrato";
import { cnpjValido, cpfValido, csv, lerTel, lerValor, linkWhats, mascaraTel, valorExtenso } from "./formato";
import { camposDe, camposDoContrato, camposVazios, dividirComissao, etapaDaVenda, itensDaVenda, pendenciasVenda, preencher, prazoPix } from "./juridico";
import { acrescimos, alertasContrato, calcularRepasse, corContrato, gerarCobrancas, situacao, taxaAdm, valorTaxaAdm } from "./locacao";
import { MODELOS_PROVISORIOS } from "./modelos";
import { acumulado12, novoAluguel } from "./reajuste";
import { pode, podeParecer, REGRAS } from "./regras";
import type { Certidao, Cobranca, Contrato, Parte, Venda } from "./tipos";

const contrato = (p: Partial<Contrato> = {}): Contrato => ({
  id: "k",
  codigo: "L1",
  imovel: "Ap 1",
  endereco: "",
  bairro: "",
  proprietario: { nome: "D", doc: "", tel: "", email: "", pix: "" },
  inquilino: { nome: "I", doc: "", tel: "", email: "" },
  aluguel: 3000,
  condominio: 500,
  iptuMensal: 100,
  encargosNoBoleto: false,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-01-20",
  fim: "2028-07-20",
  indice: "IPCA",
  ultimoReajuste: "2026-01-20",
  garantia: "",
  garantiaVence: "",
  seguroVence: "2027-01-20",
  imoveisDoDono: 1,
  multaPct: 10,
  jurosMes: 1,
  status: "ativo",
  saida: {},
  obs: "",
  checklist: Object.fromEntries(["documentos", "vistoria", "garantia", "seguro", "energia", "agua", "chaves"].map((x) => [x, { em: "", por: "" }])),
  ...p,
});
const cobranca = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c",
  contratoId: "k",
  comp: "2026-05",
  vencimento: "2026-05-10",
  aluguel: 3000,
  encargos: 0,
  extra: 0,
  extraMotivo: "",
  avisos: [],
  ...p,
});

describe("dinheiro e datas", () => {
  it("lê valores digitados de várias formas", () => {
    expect(lerValor("R$ 1.234,56")).toBe(1234.56);
    expect(lerValor("1234.56")).toBe(1234.56);
    expect(lerValor("1.450.000")).toBe(1450000);
    expect(lerValor("2500")).toBe(2500);
    expect(lerValor("-89,90")).toBe(-89.9);
    expect(lerValor("")).toBe(0);
  });
  it("escreve por extenso", () => {
    expect(valorExtenso(1450000)).toBe("um milhão, quatrocentos e cinquenta mil reais");
    expect(valorExtenso(1000000)).toBe("um milhão de reais");
    expect(valorExtenso(3200.5)).toBe("três mil e duzentos reais e cinquenta centavos");
    expect(valorExtenso(1001)).toBe("mil e um reais");
    expect(valorExtenso(1234)).toBe("mil, duzentos e trinta e quatro reais");
    expect(valorExtenso(100)).toBe("cem reais");
    expect(valorExtenso(1)).toBe("um real");
    expect(valorExtenso(0)).toBe("zero real");
  });
  it("valida CPF e CNPJ", () => {
    expect(cpfValido("111.444.777-35")).toBe(true);
    expect(cpfValido("111.444.777-34")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-80")).toBe(false);
  });
  it("soma meses sem estourar", () => {
    expect(maisMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(diaNoMes("2026-02", 31)).toBe("2026-02-28");
    expect(segundaDe("2026-11-24")).toBe("2026-11-23");
    expect(segundaDe("2026-11-22")).toBe("2026-11-16");
  });
  it("não deixa fórmula passar no CSV", () => {
    expect(csv([["=1+1", "a;b", 2.5, -3]])).toBe('﻿\'=1+1;"a;b";2,5;-3');
  });
  it("monta link de WhatsApp com DDI", () => {
    expect(linkWhats("(62) 98322-1010", "oi")).toBe("https://wa.me/5562983221010?text=oi");
    expect(linkWhats("5562983221010", "oi")).toContain("/5562983221010");
    // número de outro país: o código do país não vira DDD do Brasil
    expect(linkWhats("+14075550100", "oi")).toBe("https://wa.me/14075550100?text=oi");
  });
  it("telefone aceita número de outro país com o + e devolve sempre no mesmo formato", () => {
    expect(lerTel("+1 (407) 555-0100")).toBe("+14075550100");
    expect(mascaraTel("+14075550100")).toBe("+14075550100");
    // +55 é do Brasil: fica como sempre foi
    expect(lerTel("+55 (62) 99999-0000")).toBe("5562999990000");
    expect(mascaraTel(lerTel("+55 (62) 99999-0000"))).toBe("(62) 99999-0000");
    expect(lerTel("(62) 99999-0000")).toBe("62999990000");
  });
});

describe("locação", () => {
  it("taxa: 10%, e 8% acima de 7 mil ou com 3 imóveis", () => {
    expect(taxaAdm(contrato(), REGRAS)).toBe(10);
    expect(taxaAdm(contrato({ aluguel: 7000 }), REGRAS)).toBe(10);
    expect(taxaAdm(contrato({ aluguel: 7000.01 }), REGRAS)).toBe(8);
    expect(taxaAdm(contrato({ imoveisDoDono: 3 }), REGRAS)).toBe(8);
  });
  it("taxa em reais: a do contrato vale mais que a regra, com casas decimais", () => {
    expect(valorTaxaAdm(contrato({ aluguel: 3000 }), REGRAS)).toBe(300);
    expect(valorTaxaAdm(contrato({ aluguel: 7500 }), REGRAS)).toBe(600);
    expect(valorTaxaAdm(contrato({ aluguel: 3000, taxaAdmPct: 8.5 }), REGRAS)).toBe(255);
    expect(valorTaxaAdm(contrato({ aluguel: 0 }), REGRAS)).toBe(0);
    // taxa zerada ou negativa no contrato não vale: volta à regra
    expect(valorTaxaAdm(contrato({ aluguel: 3000, taxaAdmPct: -5 }), REGRAS)).toBe(300);
    expect(valorTaxaAdm(contrato({ aluguel: 3000, taxaAdmPct: 0 }), REGRAS)).toBe(300);
  });
  it("multa e juros proporcionais ao atraso", () => {
    const a = acrescimos(cobranca(), contrato(), "2026-05-25");
    expect(a).toEqual({ dias: 15, multa: 300, juros: 15, total: 3315 });
    expect(acrescimos(cobranca(), contrato(), "2026-05-10").total).toBe(3000);
    expect(acrescimos(cobranca({ pagoEm: "2026-05-12" }), contrato(), "2026-09-01").dias).toBe(2);
  });
  it("situação da cobrança", () => {
    expect(situacao(cobranca(), "2026-05-09")).toBe("a_vencer");
    expect(situacao(cobranca(), "2026-05-10")).toBe("vence_hoje");
    expect(situacao(cobranca(), "2026-05-11")).toBe("atrasada");
    expect(situacao(cobranca({ pagoEm: "2026-05-30" }), "2026-06-30")).toBe("paga");
  });
  it("gera uma cobrança por mês, sem repetir, dentro do contrato", () => {
    const k = contrato({ encargosNoBoleto: true });
    const g = gerarCobrancas([k], [], "2026-02");
    expect(g).toHaveLength(1);
    expect(g[0].encargos).toBe(600);
    expect(g[0].vencimento).toBe("2026-02-10");
    expect(gerarCobrancas([k], g, "2026-02")).toHaveLength(0);
    expect(gerarCobrancas([k], [], "2026-01")).toHaveLength(0);
    expect(gerarCobrancas([k], [], "2028-08")).toHaveLength(0);
  });
  it("primeiro aluguel fica com a imobiliária, depois só a taxa", () => {
    const k = contrato();
    const p = calcularRepasse(cobranca({ comp: "2026-02" }), k, REGRAS, 0, "", "r");
    expect(p.taxa).toBe(3000);
    expect(p.liquido).toBe(0);
    expect(p.status).toBe("pago");
    const s = calcularRepasse(cobranca({ comp: "2026-03" }), k, REGRAS, 180, "reparo", "r");
    expect(s.taxa).toBe(300);
    expect(s.liquido).toBe(2520);
    expect(s.previsto).toBe("2026-03-15");
  });
  it("semáforo do contrato", () => {
    const ok = alertasContrato(contrato(), [], [], REGRAS, "2026-03-01");
    expect(corContrato(ok)).toBe("verde");
    const at = alertasContrato(contrato(), [cobranca()], [], REGRAS, "2026-05-13");
    expect(corContrato(at)).toBe("vermelho");
    expect(at[0].texto).toContain("3 dias");
    const tit = alertasContrato(contrato({ checklist: {} }), [], [], REGRAS, "2026-03-01");
    expect(tit.some((x) => x.texto.includes("cabe propor multa"))).toBe(true);
    const re = alertasContrato(contrato(), [], [], REGRAS, "2027-01-25");
    expect(re.some((x) => x.tipo === "reajuste" && x.cor === "vermelho")).toBe(true);
  });
  it("cobra mais duro IPTU e condomínio sem comprovante", () => {
    const ci = [{ id: "1", contratoId: "k", comp: "2026-04", itens: { iptu: "pendente" as const, agua: "pendente" as const } }];
    const a = alertasContrato(contrato(), [], ci, REGRAS, "2026-05-02").filter((x) => x.tipo === "conta");
    expect(a.find((x) => x.texto.includes("IPTU"))?.cor).toBe("vermelho");
    expect(a.find((x) => x.texto.includes("água"))?.cor).toBe("amarelo");
  });
  it("acumula 12 meses do índice", () => {
    const s = Array.from({ length: 14 }, (_, i) => ({ comp: maisMeses("2025-01-01", i).slice(0, 7), valor: 0.5 }));
    const a = acumulado12(s, "2026-02");
    expect(a?.pct).toBeCloseTo(6.17, 2);
    expect(a?.de).toBe("2025-02");
    expect(a?.ate).toBe("2026-01");
    expect(a?.completo).toBe(true);
    expect(acumulado12(s, "2026-05")?.completo).toBe(false);
    expect(acumulado12(s.slice(0, 5), "2026-02")).toBeNull();
    expect(novoAluguel(3000, -2)).toEqual({ aplicado: 0, valor: 3000 });
    expect(novoAluguel(3000, 5).valor).toBe(3150);
  });
});

const CNDT = `PODER JUDICIÁRIO JUSTIÇA DO TRABALHO CERTIDÃO NEGATIVA DE DÉBITOS TRABALHISTAS Nome: FULANO DE TAL CPF: 111.444.777-35 Certidão nº: 81234567/2026 Expedição: 24/11/2026, às 10:11:12 Validade: 23/05/2027 - 180 (cento e oitenta) dias, contados da data de sua expedição. Certifica-se que FULANO DE TAL, inscrito(a) no CPF sob o nº 111.444.777-35, NÃO CONSTA como inadimplente no Banco Nacional de Devedores Trabalhistas.`;
const PGFN = `MINISTÉRIO DA FAZENDA Secretaria da Receita Federal do Brasil Procuradoria-Geral da Fazenda Nacional CERTIDÃO POSITIVA COM EFEITOS DE NEGATIVA DE DÉBITOS RELATIVOS AOS TRIBUTOS FEDERAIS E À DÍVIDA ATIVA DA UNIÃO Nome: EMPRESA CNPJ: 11.222.333/0001-81 constam débitos administrados com exigibilidade suspensa. Emitida às 09:00:00 do dia 01/11/2026 <hora e data de Brasília>. Válida até 30/04/2027. Código de controle da certidão: A1B2.C3D4.E5F6.A7B8`;
const SEFAZ = `ESTADO DE GOIÁS SECRETARIA DE ESTADO DA ECONOMIA CERTIDÃO DE DÉBITO INSCRITO EM DÍVIDA ATIVA - NEGATIVA NR. CERTIDÃO: Nº 45678901 CPF 111.444.777-35 NÃO CONSTA DÉBITO. Esta certidão é válida por 60 dias. GOIÂNIA, 24 NOVEMBRO DE 2026`;
const TRT = `PODER JUDICIÁRIO TRIBUNAL REGIONAL DO TRABALHO DA 18ª REGIÃO CERTIDÃO POSITIVA DE AÇÕES TRABALHISTAS em desfavor de CPF 111.444.777-35 constam os seguintes processos: 0010000-00.2025.5.18.0051. Expedida em 20/11/2026 com validade por 30 dias.`;

describe("certidões", () => {
  it("lê CNDT negativa", () => {
    const l = lerCertidao(CNDT);
    expect(l).toMatchObject({ tipo: "cndt", resultado: "negativa", emitidaEm: "2026-11-24", validade: "2027-05-23", numero: "81234567/2026", confianca: "alta" });
    expect(l.docs).toEqual(["11144477735"]);
  });
  it("lê federal positiva com efeito de negativa", () => {
    const l = lerCertidao(PGFN);
    expect(l).toMatchObject({ tipo: "cnd_federal", resultado: "positiva_efeito_negativa", emitidaEm: "2026-11-01", validade: "2027-04-30", numero: "A1B2.C3D4.E5F6.A7B8" });
  });
  it("lê estadual com data por extenso e validade em dias", () => {
    const l = lerCertidao(SEFAZ);
    expect(l).toMatchObject({ tipo: "sefaz_go", resultado: "negativa", emitidaEm: "2026-11-24", validade: "2027-01-23" });
  });
  it("não deixa positiva passar como negativa", () => {
    const l = lerCertidao(TRT);
    expect(l).toMatchObject({ tipo: "trt18", resultado: "positiva", emitidaEm: "2026-11-20", validade: "2026-12-20" });
  });
  it("na dúvida, não decide", () => {
    expect(lerCertidao("CERTIDÃO NEGATIVA de um lado e CERTIDÃO POSITIVA do outro, tribunal de justica do estado de goias, texto longo o bastante").resultado).toBeNull();
    expect(lerCertidao("").confianca).toBe("baixa");
  });
  const parte: Parte = { id: "p", papel: "Vendedor", tipo: "PF", nome: "Fulano", doc: "11144477735", nascimento: "", mae: "", matricula: "", inscricao: "" };
  const cert: Certidao = { id: "c", parteId: "p", tipo: "cndt", status: "pendente" };
  it("acusa certidão de outra pessoa, de outro órgão, positiva e vencida", () => {
    expect(conferirLeitura(lerCertidao(CNDT), cert, parte, "2026-11-24")).toEqual([]);
    expect(conferirLeitura(lerCertidao(CNDT), cert, { ...parte, doc: "52998224725" }, "2026-11-24")[0]).toContain("não é o de Fulano");
    expect(conferirLeitura(lerCertidao(SEFAZ), cert, parte, "2026-11-24")[0]).toContain("parece ser de");
    expect(conferirLeitura(lerCertidao(TRT), { ...cert, tipo: "trt18" }, parte, "2026-11-24").join()).toContain("POSITIVA");
    expect(conferirLeitura(lerCertidao(CNDT), cert, parte, "2028-01-01").join()).toContain("vencida");
  });
  it("PJ compara pela raiz do CNPJ e aceita o tipo de PJ", () => {
    const pj: Parte = { ...parte, tipo: "PJ", doc: "11222333000262" };
    expect(conferirLeitura(lerCertidao(PGFN), { ...cert, tipo: "cnd_federal_pj" }, pj, "2026-11-24")).toHaveLength(1);
  });
  it("situação e resumo", () => {
    expect(situacaoCert({ ...cert, status: "emitida", validade: "2026-11-30" }, "2026-11-24")).toBe("vencendo");
    expect(situacaoCert({ ...cert, status: "emitida", validade: "2026-11-20" }, "2026-11-24")).toBe("vencida");
    const r = resumoDossie([{ ...cert, status: "emitida", validade: "2027-01-01", resultado: "positiva" }, cert, { ...cert, status: "dispensada" }], "2026-11-24");
    expect(r).toMatchObject({ total: 2, prontas: 1, pendentes: 1, positivas: 1, semConferencia: 1 });
  });
});

const venda = (p: Partial<Venda> = {}): Venda => ({
  id: "v",
  imovel: "Casa",
  imovelCod: "",
  vendedor: { nome: "", doc: "", tel: "", email: "" },
  comprador: { nome: "", doc: "", tel: "", email: "" },
  valor: 1000000,
  comissaoPct: 5,
  forma: "avista",
  financiado: 0,
  banco: "",
  sinal: 0,
  condicoes: "",
  corretorId: "",
  etapa: 1,
  desde: "",
  checklist: {},
  participantes: [],
  comissaoStatus: "calcular",
  avisos: [],
  obs: "",
  criadaEm: "2026-11-01",
  ...p,
});
const ok = { em: "", por: "" };

describe("certidões no checklist", () => {
  const ref = "2026-11-28";
  const partes: Parte[] = [{ id: "p1", papel: "Inquilino", tipo: "PF", nome: "Pessoa Exemplo", doc: "", nascimento: "", mae: "", matricula: "", inscricao: "" }];
  const c = (p: Partial<Certidao>): Certidao => ({ id: Math.random().toString(36), parteId: "p1", tipo: "cndt", status: "emitida", validade: "2026-12-30", arquivo: "pdf", ...p });
  const dossie = (certidoes: Certidao[]) => ({ id: "d1", titulo: "", origem: "locacao" as const, partes, certidoes, parecer: "", risco: "a_analisar" as const, criadoEm: ref });

  it("só cumpre com cada certidão guardada e dentro da validade", () => {
    expect(cobrarCertidoes(undefined, ref)).toMatchObject({ pronto: false, texto: "Dossiê de certidões não aberto" });
    expect(cobrarCertidoes(dossie([]), ref).pronto).toBe(false);
    const r = cobrarCertidoes(
      dossie([
        c({}),
        c({ tipo: "trt18", validade: "2026-11-01" }),
        c({ tipo: "tjgo_civel", arquivo: undefined }),
        c({ tipo: "jf_trf1", status: "pendente", validade: undefined, arquivo: undefined }),
      ]),
      ref,
    );
    expect(r.pronto).toBe(false);
    expect(r.texto).toBe("1 de 4 em dia");
    expect(r.falta).toEqual([
      "Ações trabalhistas em andamento (Inquilino): vencida",
      "Distribuição cível (Nada Consta) (Inquilino): sem o PDF",
      "Distribuição cível da Justiça Federal (Inquilino): a emitir",
    ]);
    expect(cobrarCertidoes(dossie([c({ status: "dispensada" })]), ref)).toMatchObject({ pronto: true, texto: "Todas dispensadas" });
    // dispensada não conta; vencendo ainda vale
    expect(cobrarCertidoes(dossie([c({ validade: "2026-12-02" }), c({ tipo: "trt18", status: "dispensada", arquivo: undefined })]), ref)).toMatchObject({
      pronto: true,
      texto: "1 de 1 em dia",
    });
  });

  it("o item é marcado pelo painel e desmarcado quando a certidão vence", () => {
    const pronto = cobrarCertidoes(dossie([c({})]), ref);
    expect(comCertidoes({}, "certidoes", pronto, ref).certidoes).toEqual({ por: "Painel, pelas certidões", em: ref });
    // marcado à mão antes, mas a certidão venceu: volta a cobrar
    const vencida = cobrarCertidoes(dossie([c({ validade: "2026-11-01" })]), ref);
    expect(comCertidoes({ certidoes: { em: ref, por: "Alguém" }, outro: { em: ref, por: "X" } }, "certidoes", vencida)).toEqual({ outro: { em: ref, por: "X" } });
  });
});

describe("pós-venda", () => {
  it("divide a comissão e fecha no centavo", () => {
    const d = dividirComissao(venda({ valor: 333333.33, participantes: [{ nome: "X", papel: "Indicação", pct: 15 }] }), REGRAS, "Ana");
    expect(d.total).toBe(16666.67);
    expect(d.linhas.reduce((a, l) => a + l.valor, 0)).toBeCloseTo(d.total, 2);
    expect(d.linhas.at(-1)).toMatchObject({ nome: "Ana", pct: 65 });
    expect(dividirComissao(venda({ participantes: [{ nome: "X", papel: "", pct: 90 }] }), REGRAS, "").valido).toBe(false);
  });
  it("finaliza na assinatura: as partes, o checklist até a assinatura, Drive, parecer, dossiê e minuta", () => {
    const tudo = Object.fromEntries(itensDaVenda(venda()).map((i) => [i.id, ok]));
    const pronta = venda({
      corretorId: "c1",
      vendedor: { nome: "Dono", doc: "", tel: "", email: "" },
      comprador: { nome: "Quem compra", doc: "", tel: "", email: "" },
      checklist: tudo,
      drive: "https://drive.google.com/x",
      driveEm: ok,
      pareceres: [{ ...ok, aceita: true, obs: "" }],
    });
    const emDia: Certidao = { id: "c1", parteId: "p1", tipo: "cndt", status: "emitida", validade: "2099-01-01", arquivo: "pdf-1" };
    const ds = { id: "", titulo: "", origem: "venda" as const, partes: [], certidoes: [emDia], parecer: "", risco: "liberado" as const, criadoEm: "" };
    expect(pendenciasVenda(pronta, ds, true)).toEqual([]);
    expect(pendenciasVenda(venda(), undefined, false).slice(0, 3)).toEqual(["Corretor", "Vendedor (dono do imóvel)", "Comprador"]);
    expect(pendenciasVenda(pronta, undefined, true)).toEqual(["Dossiê de certidões não foi aberto"]);
    expect(pendenciasVenda(pronta, { ...ds, risco: "a_analisar" }, true)[0]).toContain("Gabi");
    // certidão sem o PDF guardado não vale, mesmo com o item marcado à mão
    expect(pendenciasVenda(pronta, { ...ds, certidoes: [{ ...emDia, arquivo: undefined }] }, true)).toEqual(["Certidões em dia: 0 de 1 em dia"]);
    expect(pendenciasVenda(pronta, ds, false)).toEqual(["Nenhuma minuta liberada pela Gabi"]);
    // pagamento, comissão e cartório ficam para depois da assinatura
    const semPosAssinatura = { ...pronta, checklist: { ...tudo, pix: undefined, lancada: undefined, escritura: undefined } } as Venda;
    expect(pendenciasVenda({ ...semPosAssinatura, comissaoStatus: "calcular" }, ds, true)).toEqual([]);
    // Drive e parecer marcados à mão não valem: quem marca é o painel
    expect(pendenciasVenda({ ...pronta, drive: "", pareceres: [{ ...ok, aceita: false, obs: "falta" }] }, ds, true)).toEqual([
      "Pasta do Drive ligada ao card",
      "Documentação aceita pelo jurídico",
    ]);
  });
  it("crédito só é exigido no financiado; a etapa é o primeiro grupo aberto", () => {
    expect(itensDaVenda(venda()).some((i) => i.id === "credito")).toBe(false);
    expect(itensDaVenda(venda({ forma: "financiado" })).some((i) => i.id === "credito")).toBe(true);
    expect(etapaDaVenda(venda(), {})).toBe(1);
    const tudo = Object.fromEntries(itensDaVenda(venda()).map((i) => [i.id, ok]));
    expect(etapaDaVenda(venda(), tudo)).toBe(10);
    expect(etapaDaVenda(venda(), { ...tudo, clicksign: undefined })).toBe(8);
    expect(etapaDaVenda(venda({ forma: "financiado" }), tudo)).toBe(10);
  });
  it("prazo do Pix de 24h", () => {
    const t = Date.parse("2026-11-24T12:00:00Z");
    expect(prazoPix(venda({ assinadoEm: "2026-11-24T00:00:00Z" }), REGRAS, t)).toEqual({ vencido: false, horas: 12 });
    expect(prazoPix(venda({ assinadoEm: "2026-11-22T00:00:00Z" }), REGRAS, t)?.vencido).toBe(true);
    expect(prazoPix(venda({ assinadoEm: "2026-11-22T00:00:00Z", pixEm: "x" }), REGRAS, t)).toBeNull();
  });
  it("minuta: campo vazio continua visível, nunca some", () => {
    const c = "Entre {{a}} e {{ b }}, {{a}}.";
    expect(camposDe(c)).toEqual(["a", "b"]);
    expect(preencher(c, { a: "X" })).toBe("Entre X e {{ b }}, X.");
    expect(camposVazios(c, { a: "X", b: " " })).toEqual(["b"]);
  });
  it("minuta de locação leva o aluguel escalonado para as condições especiais; a de administração, não", () => {
    const corpo = (id: string) => MODELOS_PROVISORIOS.find((m) => m.id === id)?.corpo ?? "";
    const k = { ...dadosDemo().contratos[0], aluguel: 1000, carencia: undefined, primeiroReajuste: undefined, indiceSubstituto: undefined, multaSemAviso: undefined };
    const esc = { ...k, faixas: [{ aPartirDoMes: 13, aluguel: 1200 }] };
    const minuta = preencher(corpo("mod_locacao"), camposDoContrato(esc, 10, corpo("mod_locacao")));
    expect(minuta).toMatch(/CONDIÇÕES ESPECIAIS\nAluguel escalonado: a partir do nº 13, R\$\s1\.200,00\./);
    expect(camposDoContrato(esc, 10, corpo("mod_adm")).condicoes).toBeUndefined();
    // a inscrição municipal do contrato entra no modelo que tiver o campo
    expect(camposDoContrato({ ...k, codigos: { iptu: "000.111.0222" } }, 10).imovel_inscricao).toBe("000.111.0222");
    expect(camposDoContrato({ ...k, codigos: undefined }, 10).imovel_inscricao).toBe("");
    // sem condição especial o campo continua à vista, para alguém preencher
    expect(camposDoContrato({ ...k, faixas: undefined }, 10, corpo("mod_locacao")).condicoes).toBeUndefined();
  });
  it("modelos provisórios nascem sem validação", () => {
    expect(MODELOS_PROVISORIOS.every((m) => !m.validado && camposDe(m.corpo).length > 2)).toBe(true);
  });
});

describe("comercial", () => {
  it("acha lead repetido pelos 8 últimos dígitos", () => {
    const l = { id: "a", tel: "(62) 98322-1010", email: "" } as never;
    expect(leadRepetido({ id: "b", tel: "5562983221010", email: "" }, [l])).toBe(l);
    expect(leadRepetido({ id: "b", tel: "62911112222", email: "" }, [l])).toBeUndefined();
    expect(leadRepetido({ id: "a", tel: "62983221010", email: "" }, [l])).toBeUndefined();
  });
  it("captação diz o que falta por tipo", () => {
    const d = dadosDemo();
    expect(faltando(d.captacoes[0])).toEqual([]);
    expect(faltando(d.captacoes[2])).not.toContain("quartos");
  });
});

describe("planilha", () => {
  it("normaliza cabeçalho", () => {
    expect(lerCsv("Área (m²);Preço\n120;10")[0]).toEqual({ area_m: "120", preco: "10" });
  });
});

describe("dados", () => {
  it("base vazia não traz cliente nenhum", () => {
    const d = dadosVazios();
    expect(d.contratos).toHaveLength(0);
    expect(d.leads).toHaveLength(0);
    expect(d.pendencias.length).toBeGreaterThan(40);
    expect(d.eventos).toHaveLength(3);
  });
  it("demonstração tem 15 contratos e ids únicos", () => {
    const d = dadosDemo();
    expect(d.contratos).toHaveLength(15);
    for (const l of Object.values(d) as { id: string }[][]) expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  });
});

describe("saída da demonstração", () => {
  it("não sobra nada inventado", () => {
    const { eventos, ...d } = semExemplos(dadosDemo());
    const { eventos: ev, ...v } = dadosVazios();
    expect(d).toEqual(v);
    expect(eventos.map((e) => e.id)).toEqual(ev.map((e) => e.id));
  });
  it("mantém o que a pessoa cadastrou e o que veio da varredura", () => {
    const d = dadosDemo();
    const meu = { ...d.leads[0], id: "abc123wxyz" };
    const anuncio = { ...d.anuncios[0], id: "q1w2e3r4t5" };
    const s = semExemplos({ ...d, leads: [meu, ...d.leads], anuncios: [anuncio, ...d.anuncios] });
    expect(s.leads).toEqual([meu]);
    expect(s.anuncios).toEqual([anuncio]);
  });
});

describe("captação a partir da varredura", () => {
  const a = {
    id: "x",
    portal: "OLX",
    url: "https://go.olx.com.br/x-1",
    titulo: "Casa no Anaville",
    tipo: "Casa em condomínio",
    bairro: "Residencial Anaville",
    cidade: "Anápolis",
    preco: 2_400_000,
    precoAnterior: 0,
    area: 245,
    quartos: 4,
    anunciante: "Maria",
    codAnunciante: "",
    particular: true,
    telefone: "62999990000",
    empreendimento: "Anaville",
    primeiraVez: "2026-11-20",
    vistoEm: "2026-11-27",
    status: "abordar" as const,
    obs: "",
  };
  it("leva os dados do anúncio e do dono", () => {
    const c = captacaoDoAnuncio(a, "venda", "2026-11-27");
    expect(c).toMatchObject({
      tipo: "condominio",
      finalidade: "venda",
      valor: 2_400_000,
      area: 245,
      quartos: 4,
      condominioNome: "Anaville",
      origem: "Varredura",
      anuncioUrl: a.url,
      etapa: "visita",
    });
    expect(c.proprietario).toMatchObject({ nome: "Maria", tel: "62999990000" });
  });
  it("de imobiliária não leva nome nem telefone como se fosse o dono", () => {
    const c = captacaoDoAnuncio({ ...a, particular: false, anunciante: "Imobiliária X" }, "locacao", "2026-11-27");
    expect(c.finalidade).toBe("locacao");
    expect(c.proprietario).toMatchObject({ nome: "", tel: "" });
  });
  it("locação vira card da captação de locação, sem tomar preço de venda por aluguel", () => {
    const venda = funilDoAnuncio(a, "2026-11-27", "contato");
    expect(venda).toMatchObject({ imovel: "Casa no Anaville", bairro: "Anaville", etapa: "contato", aluguel: 0, anuncioUrl: a.url, desde: "2026-11-27" });
    expect(venda.proprietario).toMatchObject({ nome: "Maria", tel: "62999990000" });
    expect(funilDoAnuncio({ ...a, negocio: "aluguel", preco: 3500 }, "2026-11-27", "contato").aluguel).toBe(3500);
    expect(funilDoAnuncio({ ...a, particular: false, anunciante: "Imobiliária X" }, "2026-11-27", "contato").proprietario).toMatchObject({ nome: "", tel: "" });
  });
  it("tipo pelo texto do anúncio", () => {
    expect(["Apartamento", "Cobertura", "Lote", "Terreno", "Sala comercial", "Galpão", "Casa", "Sobrado"].map(tipoDaCaptacao)).toEqual([
      "apartamento",
      "apartamento",
      "lote",
      "lote",
      "comercial",
      "comercial",
      "casa_rua",
      "casa_rua",
    ]);
  });
});

describe("parecer do jurídico", () => {
  // provisório: o jurídico ainda não tem conta (issue 172)
  it("na locação, quem abre o card registra; na venda e na minuta, só o jurídico", () => {
    for (const p of ["socios", "locacao", "comercial", "juridico"] as const) {
      expect(podeParecer(p, "locacao")).toBe(true);
      for (const origem of ["venda", "captacao", "avulso"] as const) expect(podeParecer(p, origem)).toBe(p === "juridico");
      expect(pode(p, "minuta")).toBe(p === "juridico");
    }
  });
});
