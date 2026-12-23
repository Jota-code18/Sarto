import { describe, expect, it } from "vitest";
import {
  acordoPago,
  assinantesDoAcordo,
  atualizarTexto,
  camposDaNotificacao,
  camposDoAcordo,
  comAcordoAssinado,
  datasDoTexto,
  diferenca,
  enviosDoCaso,
  type Fontes,
  faltaAssinante,
  faltaNoPlano,
  faltaNoTexto,
  impedeAcordo,
  minutaDoCaso,
  modeloDoTexto,
  montarParcelas,
  mudarAcordo,
  mudarPlano,
  nomeParcela,
  novoAcordo,
  novoTexto,
  parcelasAtrasadas,
  pendenciasDosCasos,
  textoMudou,
  totalAcordo,
} from "./acordo";
import { novoDespejo } from "./despejo";
import { camposDe, camposVazios, liberaSemRevisao, nomesEmLista, preencher } from "./juridico";
import { cob, k } from "./locacao.fixture";
import { MODELOS_PROVISORIOS } from "./modelos";
import type { AcordoDespejo, Assinatura, ContaInquilino, Contrato, Despejo, Minuta, Modelo } from "./tipos";

// pessoas, valores e documentos inventados
const REF = "2026-12-23";
/** o R$ da tela vem com espaço inquebrável */
const limpo = (t: string) => t.replace(/\s+/g, " ");
const contrato = (p: Partial<Contrato> = {}) =>
  k("a", {
    imovel: "Casa de teste",
    endereco: "Rua Um, 10",
    bairro: "Centro",
    cidade: "Anápolis",
    uf: "GO",
    garantia: "Sem garantia",
    proprietario: { nome: "Rui Dono", doc: "11144477735", tel: "", email: "rui@exemplo.com", pix: "" },
    inquilino: { nome: "Lia Teste", doc: "12345678909", tel: "", email: "lia@exemplo.com" },
    ...p,
  });
const fatura = cob("a", "2026-11", { id: "nov" });
const contas = [
  {
    id: "ci",
    contratoId: "a",
    comp: "2026-11",
    itens: {},
    detalhes: { energia: { valor: 150, vencimento: "2026-11-20" }, agua: { vencimento: "2026-11-25" } },
  } as unknown as ContaInquilino,
];
const caso = (p: Partial<Despejo> = {}): Despejo => ({ ...novoDespejo("d1", "a", "2026-12-01"), ...p });
const fontes = (d: Despejo = caso(), kk: Contrato = contrato()): Fontes => ({ d, k: kk, cobrancas: [fatura], contas });
/** 3.000 de novembro com 300 de multa e 43 de juros até 23/12 */
const DIVIDA = 3343;
const acordo = (p: Partial<AcordoDespejo> = {}): AcordoDespejo => ({
  ...novoAcordo(DIVIDA, REF),
  parcelas: [
    { id: "entrada", em: REF, valor: 343 },
    { id: "p1", em: "2027-01-23", valor: 1500 },
    { id: "p2", em: "2027-02-23", valor: 1500 },
  ],
  dono: { em: REF, por: "Igor" },
  ...p,
});
const modelo = (id: string) => MODELOS_PROVISORIOS.find((m) => m.id === id) as Modelo;
const [NOTA, ACORDO] = [modelo("mod_notificacao"), modelo("mod_acordo")];
const escrever = (doc: "notificacao" | "acordo", x: Fontes, p: Partial<Minuta> = {}): Minuta => ({
  ...novoTexto(doc, x, doc === "acordo" ? ACORDO : NOTA, { id: `m-${doc}`, agora: `${REF}T12:00:00.000Z`, hoje: REF, prazo: "" }),
  ...p,
});
const envio = (p: Partial<Assinatura> = {}) =>
  ({
    id: "env",
    despejoId: "d1",
    doc: "acordo",
    status: "enviado",
    enviado: { em: `${REF}T12:00:00.000Z`, por: "Igor" },
    assinantes: [],
    arquivo: { chave: "", nome: "x.docx" },
    ...p,
  }) as Assinatura;

describe("parcelas", () => {
  const novo = () => {
    let n = 0;
    return () => `p${++n}`;
  };
  const plano = { valor: 1000, entrada: 0, entradaEm: REF, vezes: 3, primeiraEm: "2027-01-31" };
  it("divide em partes iguais, com os centavos na última, e soma o combinado", () => {
    const p = montarParcelas(plano, novo());
    expect(p.map((x) => x.valor)).toEqual([333.33, 333.33, 333.34]);
    // todo mês no mesmo dia; mês curto vence no último
    expect(p.map((x) => x.em)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(totalAcordo({ parcelas: p })).toBe(1000);
  });
  it("a entrada vem antes, com a data dela, e não conta no número das parcelas", () => {
    const p = montarParcelas({ ...plano, entrada: 100, vezes: 2 }, novo());
    expect(p.map((x) => [x.em, x.valor])).toEqual([
      [REF, 100],
      ["2027-01-31", 450],
      ["2027-02-28", 450],
    ]);
    expect(p.map((_, i) => nomeParcela({ parcelas: p }, i))).toEqual(["Entrada", "1ª parcela", "2ª parcela"]);
    expect(nomeParcela({ parcelas: p.slice(1) }, 0)).toBe("1ª parcela");
    // a entrada paga tudo
    expect(montarParcelas({ ...plano, entrada: 1000 }, novo())).toHaveLength(1);
  });
  it("diz o que falta no plano e não monta parcela errada", () => {
    expect(faltaNoPlano(plano)).toBe("");
    const erros: [Partial<typeof plano>, RegExp][] = [
      [{ valor: 0 }, /total do acordo/],
      [{ entrada: 1000.01 }, /não pode passar/],
      [{ entrada: -1 }, /não pode passar/],
      [{ entrada: 10, entradaEm: "" }, /data da entrada/],
      [{ vezes: 0 }, /1 a 60/],
      [{ vezes: 61 }, /1 a 60/],
      [{ vezes: 1.5 }, /1 a 60/],
      [{ primeiraEm: "" }, /primeira parcela/],
      [{ entrada: 10, primeiraEm: "2026-12-22" }, /depois da entrada/],
    ];
    for (const [p, texto] of erros) {
      expect(faltaNoPlano({ ...plano, ...p })).toMatch(texto);
      expect(montarParcelas({ ...plano, ...p }, novo())).toEqual([]);
    }
    expect(faltaNoPlano({ ...plano, vezes: 60 })).toBe("");
    expect(faltaNoPlano({ ...plano, vezes: 1 })).toBe("");
    // sem entrada, a data dela não importa; no mesmo dia da entrada, pode
    expect(faltaNoPlano({ ...plano, primeiraEm: "2026-12-22" })).toBe("");
    expect(faltaNoPlano({ ...plano, entradaEm: "" })).toBe("");
    expect(faltaNoPlano({ ...plano, entrada: 10, primeiraEm: REF })).toBe("");
    // a entrada paga tudo: não sobra parcela para conferir
    expect(faltaNoPlano({ ...plano, entrada: 1000, vezes: 0, primeiraEm: "" })).toBe("");
  });
  it("mudou data, valor ou honorários, o ok do proprietário cai; baixa e observação não mexem nele", () => {
    const a = acordo();
    expect(mudarAcordo(a, { ...a, donoComo: "WhatsApp" }).dono).toBeDefined();
    expect(mudarAcordo(a, { ...a, parcelas: a.parcelas.map((p) => ({ ...p, pago: { em: REF, por: "Igor" } })) }).dono).toBeDefined();
    const mudancas: Partial<AcordoDespejo>[] = [
      { extras: 1 },
      { calculadoEm: "2026-12-24" },
      { parcelas: a.parcelas.slice(1) },
      { parcelas: a.parcelas.map((p) => ({ ...p, valor: p.valor + 1 })) },
      { parcelas: a.parcelas.map((p) => ({ ...p, em: "2027-05-01" })) },
    ];
    for (const m of mudancas) expect(mudarAcordo(a, { ...a, ...m })).not.toHaveProperty("dono");
  });
  it("o total acompanha a dívida até alguém mudar o total", () => {
    const divida = (ref: string) => (ref === REF ? DIVIDA : 3400);
    const a = novoAcordo(DIVIDA, REF);
    expect(a.plano).toMatchObject({ valor: DIVIDA, vezes: 3, primeiraEm: "2027-01-23" });
    expect(mudarPlano(a, { ...a, extras: 200 }, divida).plano.valor).toBe(3543);
    expect(mudarPlano(a, { ...a, calculadoEm: "2026-12-30" }, divida).plano.valor).toBe(3400);
    const com = { ...a, plano: { ...a.plano, valor: 3000 } };
    expect(mudarPlano(a, com, divida).plano.valor).toBe(3000);
    expect(mudarPlano(com, { ...com, extras: 200 }, divida).plano.valor).toBe(3000);
  });
  it("atraso conta do dia seguinte ao vencimento, só com o acordo firmado e o caso aberto", () => {
    const d = caso({ acordo: acordo(), acordoEm: REF });
    expect(parcelasAtrasadas(d, REF)).toEqual([]);
    expect(parcelasAtrasadas(d, "2026-12-24").map((p) => p.id)).toEqual(["entrada"]);
    expect(parcelasAtrasadas({ ...d, acordoEm: undefined }, "2026-12-24")).toEqual([]);
    expect(parcelasAtrasadas({ ...d, fim: { em: REF, como: "acordo" } }, "2026-12-24")).toEqual([]);
    const pagas = acordo().parcelas.map((p) => ({ ...p, pago: { em: REF, por: "Igor" } }));
    expect(acordoPago(d)).toBe(false);
    // uma paga não é o acordo pago
    expect(acordoPago({ ...d, acordo: acordo({ parcelas: [pagas[0], ...acordo().parcelas.slice(1)] }) })).toBe(false);
    expect(acordoPago({ acordoEm: REF })).toBe(false);
    expect(parcelasAtrasadas({ acordoEm: REF }, "2027-12-24")).toEqual([]);
    expect(acordoPago({ ...d, acordo: acordo({ parcelas: pagas }) })).toBe(true);
    expect(parcelasAtrasadas({ ...d, acordo: acordo({ parcelas: pagas }) }, "2027-12-24")).toEqual([]);
    expect(acordoPago({ ...d, acordo: acordo({ parcelas: [] }) })).toBe(false);
  });
  it("escreve a diferença para a dívida", () => {
    expect(diferenca(1000, 1000, 0)).toBe("sem desconto e sem acréscimo");
    expect(limpo(diferenca(900, 1000, 0))).toBe("com desconto de R$ 100,00");
    expect(limpo(diferenca(1300, 1000, 200))).toBe("com R$ 200,00 de honorários e custas e com acréscimo de R$ 100,00 pelo parcelamento");
    expect(limpo(diferenca(1200, 1000, 200))).toBe("com R$ 200,00 de honorários e custas");
  });
});

describe("texto da notificação", () => {
  it("sai completo do contrato e da dívida, com o prazo do caso", () => {
    const m = escrever("notificacao", fontes());
    expect(m).toMatchObject({ titulo: "Notificação: Casa de teste", status: "rascunho", despejoId: "d1", despejoDoc: "notificacao" });
    expect(camposVazios(NOTA.corpo, m.campos)).toEqual([]);
    const t = limpo(preencher(NOTA.corpo, m.campos));
    expect(t).toContain("NOTIFICADO: Lia Teste, CPF 123.456.789-09, locatário.");
    expect(t).toContain("IMÓVEL: Casa de teste, Rua Um, 10, Centro, Anápolis/GO, alugado por contrato iniciado em 10/01/2026.");
    expect(t).toContain("vencidos em 10/11/2026: R$ 3.000,00, mais multa de R$ 300,00 e juros de R$ 43,00. Total: R$ 3.343,00.");
    expect(t).toContain("TOTAL: R$ 3.343,00 (três mil, trezentos e quarenta e três reais)");
    expect(t).toContain("em até 10 dias corridos, contados do recebimento");
    expect(limpo(camposDaNotificacao(fontes(caso({ prazoDias: 15 })), REF).prazo_pagamento)).toBe("15 dias corridos");
  });
  it("sem o CPF do inquilino a notificação sai com o nome; o acordo não", () => {
    const x = fontes(caso({ acordo: acordo() }), contrato({ inquilino: { nome: "Lia Teste", doc: "", tel: "", email: "" } }));
    expect(camposDaNotificacao(x, REF).inquilino_identificacao).toBe("Lia Teste");
    expect(faltaNoTexto("notificacao", x.k)).toEqual([]);
    expect(camposDoAcordo(x, REF).acordo_devedor).toBe("");
    expect(faltaNoTexto("acordo", x.k)).toEqual(["CPF ou CNPJ do inquilino"]);
  });
  it("as contas do imóvel entram só se o caso soma, e só as que têm valor", () => {
    expect(camposDaNotificacao(fontes(), REF).divida_detalhe).not.toContain("Energia");
    const com = camposDaNotificacao(fontes(caso({ comContas: true })), REF);
    expect(limpo(com.divida_detalhe)).toMatch(/- Energia[^:]* de novembro de 2026, vencimento em 20\/11\/2026: R\$ 150,00\./);
    expect(com.divida_detalhe.split("\n")).toHaveLength(2);
    expect(limpo(com.divida_total)).toBe("R$ 3.493,00");
  });
  it("os juros do dia não pedem texto novo; fatura paga pede, e o texto volta para rascunho", () => {
    const m = escrever("notificacao", fontes(), { status: "liberada", texto: "revisado", revisao: { em: REF, por: "Gabi" } });
    expect(textoMudou(m, fontes(), NOTA, "2027-01-05")).toEqual([]);
    const paga = { ...fontes(), cobrancas: [fatura, cob("a", "2026-10", { id: "out" })] };
    expect(textoMudou(m, paga, NOTA, REF)).toEqual(expect.arrayContaining(["divida_total", "divida_detalhe"]));
    expect(textoMudou(m, fontes(caso({ prazoDias: 5 })), NOTA, REF)).toEqual(["prazo_pagamento"]);
    const n = atualizarTexto(m, paga, "2026-12-24");
    expect(n).toMatchObject({ status: "rascunho", texto: "", revisao: undefined });
    expect(n.campos.divida_ate).toBe("24/12/2026");
    expect(textoMudou(n, paga, NOTA, "2026-12-30")).toEqual([]);
  });
  it("a data do texto vira a do dia da liberação; a escrita à mão fica", () => {
    const m = escrever("notificacao", fontes());
    expect(datasDoTexto(m, "2026-12-28").campos?.data_extenso).toBe("28 de dezembro de 2026");
    expect(datasDoTexto({ ...m, campos: { ...m.campos, data_extenso: "no dia do envio" } }, "2026-12-28").campos.data_extenso).toBe("no dia do envio");
  });
});

describe("texto do acordo", () => {
  const x = fontes(caso({ acordo: acordo() }));
  it("sai completo, com as parcelas e as linhas de assinatura", () => {
    const m = escrever("acordo", x);
    expect(camposVazios(ACORDO.corpo, m.campos)).toEqual([]);
    const t = limpo(preencher(ACORDO.corpo, m.campos));
    expect(t).toContain("LOCADOR: Rui Dono, CPF 111.444.777-35.");
    expect(t).toContain("- Entrada: R$ 343,00, até 23/12/2026. - 1ª parcela: R$ 1.500,00, até 23/01/2027. - 2ª parcela: R$ 1.500,00, até 23/02/2027.");
    expect(t).toContain("o total de R$ 3.343,00 (três mil, trezentos e quarenta e três reais), sem desconto e sem acréscimo, pago assim:");
    expect(t).toContain("Na data deste acordo não há ação proposta.");
    expect(t).toContain("O contrato não tem fiador.");
    expect(t).toMatch(/_+ Rui Dono Proprietário _+ Lia Teste Inquilino/);
  });
  it("com ação proposta, cita o processo", () => {
    expect(camposDoAcordo(fontes(caso({ acordo: acordo(), ajuizadaEm: REF, processo: "0000001-33.2026.8.09.0006" })), REF).acordo_acao).toMatch(
      /suspensão do processo nº 0000001-33/,
    );
  });
  it("com fiador: ele entra no texto e entre os assinantes; garantia de fiador sem o nome trava o texto", () => {
    const fiador = { nome: "Ivo Fiador", doc: "", tel: "", email: "" };
    const com = fontes(x.d, contrato({ garantia: "Fiador", fiador }));
    expect(camposDoAcordo(com, REF).acordo_fiador).toMatch(/^Ivo Fiador, fiador do contrato, assina este acordo/);
    expect(assinantesDoAcordo(com.k).map((a) => a.papel)).toEqual(["proprietario", "inquilino", "fiador"]);
    const sem = fontes(x.d, contrato({ garantia: "Fiador" }));
    expect(camposDoAcordo(sem, REF).acordo_fiador).toBe("");
    expect(faltaNoTexto("acordo", sem.k)).toEqual(["nome do fiador"]);
    expect(faltaAssinante(sem.k, [{ papel: "inquilino" }, { papel: "proprietario" }])).toMatch(/Falta o fiador/);
    expect(faltaAssinante(com.k, assinantesDoAcordo(com.k))).toBeNull();
  });
  it("coproprietário sem documento deixa o campo vazio", () => {
    const co = (doc: string) =>
      contrato({ coproprietarios: [{ id: "c", nome: "Ana Sócia", doc, tel: "", email: "", pix: "", parte: 50 }] as unknown as Contrato["coproprietarios"] });
    expect(camposDoAcordo(fontes(x.d, co("")), REF).acordo_credores).toBe("");
    expect(faltaNoTexto("acordo", co(""))).toEqual(["CPF ou CNPJ dos coproprietários"]);
    expect(camposDoAcordo(fontes(x.d, co("11144477735")), REF).acordo_credores).toBe("Rui Dono, CPF 111.444.777-35; e Ana Sócia, CPF 111.444.777-35");
  });
  it("assinam pelo menos o inquilino e o proprietário ou o procurador", () => {
    const kk = contrato();
    expect(faltaAssinante(kk, [{ papel: "proprietario" }])).toMatch(/inquilino/);
    expect(faltaAssinante(kk, [{ papel: "inquilino" }])).toMatch(/proprietário/);
    expect(faltaAssinante(kk, [{ papel: "inquilino" }, { papel: "procurador" }])).toBeNull();
  });
});

describe("modelos dos textos", () => {
  it("vale o validado mais novo que tem o campo do texto; sem validado, o provisório", () => {
    expect(modeloDoTexto("notificacao", MODELOS_PROVISORIOS)?.id).toBe("mod_notificacao");
    expect(modeloDoTexto("acordo", MODELOS_PROVISORIOS)?.id).toBe("mod_acordo");
    const da = (id: string, em: string): Modelo => ({ id, nome: id, grupo: "", corpo: "{{prazo_pagamento}}", validado: { em, por: "Gabi" } });
    expect(modeloDoTexto("notificacao", [...MODELOS_PROVISORIOS, da("velho", "2026-01-01"), da("novo", "2026-12-01")])?.id).toBe("novo");
    expect(modeloDoTexto("acordo", [da("novo", "2026-12-01")])).toBeUndefined();
    // a ordem da lista não muda a escolha
    expect(modeloDoTexto("notificacao", [da("novo", "2026-12-01"), da("velho", "2026-01-01"), ...MODELOS_PROVISORIOS])?.id).toBe("novo");
  });
  it("todo campo dos dois modelos é preenchido pelo painel", () => {
    const x = fontes(caso({ acordo: acordo() }));
    expect(camposDe(NOTA.corpo).filter((c) => !(c in camposDaNotificacao(x, REF)))).toEqual([]);
    expect(camposDe(ACORDO.corpo).filter((c) => !(c in camposDoAcordo(x, REF)))).toEqual([]);
  });
  it("a minuta e os envios do caso são os dele, do mais novo ao mais velho", () => {
    const m = escrever("acordo", fontes(caso({ acordo: acordo() })));
    const nova = { ...m, id: "nova", criadaEm: "2026-12-24T12:00:00.000Z" };
    expect(minutaDoCaso({ id: "d1" }, "acordo", [m, nova, { ...nova, id: "outra", despejoId: "d2", criadaEm: "2027" }])?.id).toBe("nova");
    expect(minutaDoCaso({ id: "d1" }, "notificacao", [m])).toBeUndefined();
    const depois = envio({ id: "e2", enviado: { em: "2026-12-25T12:00:00.000Z", por: "" } });
    expect(enviosDoCaso({ id: "d1" }, [envio(), depois, envio({ id: "x", despejoId: "d2" })]).map((e) => e.id)).toEqual(["e2", "env"]);
  });
});

describe("mandar o acordo para assinatura", () => {
  const d = caso({ acordo: acordo() });
  const liberada = (x: Fontes) => {
    const m = escrever("acordo", x);
    return { ...m, status: "liberada" as const, texto: preencher(ACORDO.corpo, m.campos) };
  };
  const impede = (p: Partial<Despejo> = {}, y: { envios?: Assinatura[]; minuta?: Minuta; hoje?: string } = {}) =>
    impedeAcordo({ ...fontes({ ...d, ...p }), minuta: "minuta" in y ? y.minuta : liberada(fontes(d)), modelo: ACORDO, envios: y.envios ?? [], hoje: y.hoje ?? REF });
  it("só com parcelas certas, ok do proprietário, liberação da Gabi e nada mudado depois", () => {
    expect(impede()).toBeNull();
    expect(impede({ fim: { em: REF, como: "desistiu" } })).toMatch(/encerrado/);
    expect(impede({ acordo: undefined })).toMatch(/Monte as parcelas/);
    expect(impede({ acordo: acordo({ parcelas: [{ id: "p", em: "", valor: 10 }] }) })).toMatch(/Monte as parcelas/);
    expect(impede({ acordo: acordo({ parcelas: [{ id: "p", em: REF, valor: 0 }] }) })).toMatch(/Monte as parcelas/);
    // uma errada no meio das certas já trava
    expect(impede({ acordo: acordo({ parcelas: [...acordo().parcelas, { id: "p3", em: "2027-03-23", valor: 0 }] }) })).toMatch(/Monte as parcelas/);
    expect(impede({ acordo: acordo({ dono: undefined }) })).toMatch(/ok do proprietário/);
    expect(impede({}, { minuta: undefined })).toMatch(/Gabi liberar/);
    expect(impede({}, { minuta: { ...liberada(fontes(d)), status: "em_revisao" } })).toMatch(/Gabi liberar/);
    expect(impede({ acordo: acordo({ extras: 100 }) })).toMatch(/mudou depois do texto/);
    expect(impede({}, { hoje: "2026-12-24" })).toMatch(/já passou/);
  });
  it("não vai duas vezes; cancelado pode ir de novo", () => {
    expect(impede({}, { envios: [envio()] })).toMatch(/já está no ClickSign/);
    expect(impede({}, { envios: [envio({ status: "assinado" })] })).toMatch(/já foi assinado/);
    expect(impede({}, { envios: [envio({ status: "cancelado" })] })).toBeNull();
    expect(impede({ acordo: acordo({ assinado: { chave: "c", nome: "a.pdf", em: REF, por: "Igor" } }) })).toMatch(/anexado/);
  });
  it("assinado, o caso ganha a data de Brasília; a digitada fica", () => {
    // 1h da manhã em UTC ainda é o dia anterior aqui
    const assinado = envio({ status: "assinado", concluido: { em: "2026-12-29T01:00:00.000Z" } } as Partial<Assinatura>);
    expect(comAcordoAssinado(d, [assinado]).acordoEm).toBe("2026-12-28");
    expect(comAcordoAssinado({ ...d, acordoEm: REF }, [assinado]).acordoEm).toBe(REF);
    expect(comAcordoAssinado(d, [envio()])).toBe(d);
    expect(comAcordoAssinado(d, [{ ...assinado, despejoId: "d2" }])).toBe(d);
    // um envelope cancelado, mesmo mais novo, não dá a data
    const cancelado = {
      ...assinado,
      id: "e2",
      status: "cancelado",
      enviado: { em: "2026-12-30T12:00:00.000Z", por: "" },
      concluido: { em: "2026-12-31T12:00:00.000Z" },
    } as Assinatura;
    expect(comAcordoAssinado(d, [cancelado]).acordoEm).toBeUndefined();
    expect(comAcordoAssinado(d, [assinado, cancelado]).acordoEm).toBe("2026-12-28");
  });
});

describe("texto atualizado e cadastro", () => {
  it("o acordo atualizado continua acordo, com as parcelas novas e o nome do imóvel de agora", () => {
    const m = escrever("acordo", fontes(caso({ acordo: acordo() })), { status: "liberada" });
    const parcelas = [{ id: "p1", em: "2027-01-23", valor: 3000 }];
    const n = atualizarTexto(m, fontes(caso({ acordo: acordo({ parcelas }) }), contrato({ imovel: "Casa nova" })), REF);
    expect(n).toMatchObject({ titulo: "Acordo de pagamento: Casa nova", status: "rascunho", despejoDoc: "acordo" });
    expect(limpo(n.campos.acordo_parcelas)).toBe("- 1ª parcela: R$ 3.000,00, até 23/01/2027.");
  });
  it("diz pelo nome o que falta no contrato; o documento só pesa no acordo", () => {
    const vazio = contrato({
      imovel: " ",
      endereco: " ",
      proprietario: { nome: " ", doc: "", tel: "", email: "", pix: "" },
      inquilino: { nome: " ", doc: "", tel: "", email: "" },
    });
    const nomes = ["nome do proprietário", "nome do inquilino", "endereço do imóvel"];
    expect(faltaNoTexto("notificacao", vazio)).toEqual(nomes);
    expect(faltaNoTexto("acordo", vazio)).toEqual([...nomes, "CPF ou CNPJ do proprietário", "CPF ou CNPJ do inquilino"]);
    expect(faltaNoTexto("notificacao", contrato({ endereco: "" }))).toEqual([]);
  });
  it("sem dívida nem parcelas, os valores ficam vazios e a Gabi vê o que falta", () => {
    const campos = camposDoAcordo({ ...fontes(), cobrancas: [], contas: [] }, REF);
    for (const c of ["divida_total", "divida_total_extenso", "acordo_total", "acordo_total_extenso", "acordo_diferenca", "acordo_parcelas"]) expect(campos[c], c).toBe("");
  });
  it("o endereço não repete o nome do imóvel, e empresa sai com CNPJ", () => {
    const de = (p: Partial<Contrato>) => camposDaNotificacao(fontes(caso(), contrato(p)), REF);
    expect(de({}).imovel_endereco).toBe("Casa de teste, Rua Um, 10, Centro, Anápolis/GO");
    expect(de({ endereco: "" }).imovel_endereco).toBe("Casa de teste, Centro, Anápolis/GO");
    expect(de({ imovel: "Rua Um, 10", endereco: "Rua Um, 10, casa 2" }).imovel_endereco).toBe("Rua Um, 10, casa 2, Centro, Anápolis/GO");
    expect(de({ inquilino: { nome: "Loja Teste", doc: "11222333000181", tel: "", email: "" } }).inquilino_identificacao).toBe("Loja Teste, CNPJ 11.222.333/0001-81");
  });
});

describe("texto liberado", () => {
  it("quem não revisa não passa a liberação de um caso para outro, nem de um texto para o outro", () => {
    const m = escrever("notificacao", fontes(), { status: "liberada" });
    expect(liberaSemRevisao({ ...m, notas: "enviada por AR" }, m)).toBe(false);
    expect(liberaSemRevisao({ ...m, despejoId: "d2" }, m)).toBe(true);
    expect(liberaSemRevisao({ ...m, despejoDoc: "acordo" }, m)).toBe(true);
  });
  it("a lista do que mudou fica em minúscula, menos as siglas", () => {
    expect(nomesEmLista(["Total da dívida", "CPF do inquilino", "Parcelas"])).toBe("total da dívida, CPF do inquilino, parcelas");
  });
});

describe("o que o caso espera de alguém", () => {
  const ver = (p: Partial<Despejo>, minutas: Minuta[] = [], assinaturas: Assinatura[] = [], ref = REF) =>
    pendenciasDosCasos({ contratos: [contrato()], despejos: [caso(p)], minutas, assinaturas }, ref).map((x) => [limpo(x.texto), x.grave]);
  const nota = (status: Minuta["status"]) => escrever("notificacao", fontes(), { status });
  const doAcordo = (status: Minuta["status"]) => escrever("acordo", fontes(caso({ acordo: acordo() })), { status });
  it("notificação devolvida ou liberada sem envio", () => {
    expect(ver({}, [nota("rascunho")])).toEqual([]);
    expect(ver({}, [nota("ajustar")])).toEqual([["Ajustar a notificação de Lia Teste, devolvida pela Gabi", true]]);
    expect(ver({}, [nota("liberada")])).toEqual([["Mandar a notificação de Lia Teste e registrar o envio", false]]);
    expect(ver({ envios: [{ id: "e", meio: "ar", em: REF, obs: "" }] }, [nota("liberada")])).toEqual([]);
    expect(ver({ notificadoEm: REF }, [nota("ajustar"), nota("liberada")])).toEqual([]);
  });
  it("acordo devolvido, liberado ou recusado, até ser firmado", () => {
    expect(ver({}, [doAcordo("ajustar")])).toEqual([["Ajustar o acordo de Lia Teste, devolvido pela Gabi", true]]);
    expect(ver({}, [doAcordo("liberada")])).toEqual([["Mandar o acordo de Lia Teste para assinatura", false]]);
    expect(ver({}, [doAcordo("liberada")], [envio()])).toEqual([]);
    expect(ver({}, [], [envio({ status: "cancelado" })])).toEqual([["Acordo de Lia Teste cancelado ou recusado no ClickSign", true]]);
    expect(ver({ acordoEm: REF }, [doAcordo("liberada")])).toEqual([]);
  });
  it("parcela atrasada, com o nome e o valor; caso encerrado não avisa", () => {
    const p = { acordo: acordo(), acordoEm: REF };
    expect(ver(p, [], [], "2026-12-24")).toEqual([["Entrada do acordo de Lia Teste atrasada desde 23/12/2026: R$ 343,00", true]]);
    expect(ver({ ...p, fim: { em: REF, como: "acordo" } }, [], [], "2026-12-24")).toEqual([]);
    expect(ver({ fim: { em: REF, como: "pagou" } }, [nota("ajustar")])).toEqual([]);
    // caso de um contrato que não está mais aqui não vira aviso com o nome de outro inquilino
    expect(ver({ ...p, contratoId: "outro" }, [], [], "2026-12-24")).toEqual([]);
  });
});
