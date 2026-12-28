import { describe, expect, it } from "vitest";
import { abaDoContrato, assumirAdministracao, comLocacao, imovelEmAdministracao, juntarDossies, prazoDaAdministracao, semLocacao, trocarModalidade } from "./administracao";
import { recusaDoBoleto } from "./boletos";
import { montarDossie } from "./certidoes";
import { paraNotificar } from "./despejo";
import { entraNaDimob } from "./dimob";
import { documentosExigidos } from "./documentos";
import { mudouDestino } from "./donos";
import { partesDoDossie } from "./dossieLocacao";
import { semEmail } from "./emails";
import { aPedir, encargosDoMes, quemPaga, textoPedido } from "./encargos";
import { camposDoContrato } from "./juridico";
import { alertasContrato, emLocacao, gerarCobrancas, semInquilino } from "./locacao";
import { porContrato } from "./graficosLocacao";
import { base, k } from "./locacao.fixture";
import { REGRAS } from "./regras";
import { relatorioLocacao } from "./relatorioLocacao";
import type { Contrato } from "./tipos";

// pessoas e imóveis inventados
const pessoa = (nome: string, doc = "") => ({ nome, doc, tel: "", email: "" });
const alugado = k("a1");
const cadastro = (x: Partial<Contrato> = {}) =>
  semLocacao(
    k("v1", {
      imovel: "Casa Vaga",
      proprietario: { ...pessoa("Dona Teste"), pix: "dona@teste.com" },
      adm: { inicio: "2026-01-10", renovaAuto: true, prazo: "determinado", meses: 12 },
      ...x,
    }),
  );
const vago = cadastro();
let n = 0;
const id = () => `id${++n}`;

describe("imóvel em administração, ainda sem inquilino", () => {
  it("tem a sua aba; as outras duas continuam como eram", () => {
    expect([vago, alugado, k("i1", { modalidade: "intermediacao" })].map(abaDoContrato)).toEqual(["administracao", "locacao", "intermediacao"]);
    expect([vago, alugado, k("i1", { modalidade: "intermediacao" })].map(emLocacao)).toEqual([false, true, false]);
  });

  it("não gera cobrança, boleto, aviso, notificação, linha na DIMOB nem número no relatório", () => {
    // com datas, para provar que quem barra é a modalidade
    const comDatas = { ...vago, inicio: alugado.inicio, fim: alugado.fim };
    expect(gerarCobrancas([alugado, comDatas], [], "2026-04").map((c) => c.contratoId)).toEqual(["a1"]);
    const cobranca = { ...gerarCobrancas([alugado], [], "2026-04")[0], contratoId: vago.id };
    expect(recusaDoBoleto(cobranca, vago)).toMatch(/sem inquilino/);
    expect(semEmail([comDatas], { emailPassos: [-5, 0] })).toEqual([]);
    expect(paraNotificar({ contratos: [comDatas], cobrancas: [{ ...cobranca, vencimento: "2026-01-10" }], despejos: [] }, REGRAS, "2026-04-20")).toEqual([]);
    expect(entraNaDimob(vago)).toBe(false);
    expect(entraNaDimob({ ...vago, dimob: true })).toBe(false);
    const rel = relatorioLocacao(base({ contratos: [alugado, comDatas] }), REGRAS, "2026-04", "2026-04-20");
    expect(rel.ativos).toBe(1);
    // nem aparece "em ordem" sem ter sido avaliado
    expect(porContrato({ ...rel, fora: [] }, [alugado, comDatas]).certos).toEqual([alugado.imovel]);
  });

  it("pede os documentos do dono e do imóvel, e nenhum de quem aluga, da garantia ou do contrato de locação", () => {
    const ids = documentosExigidos({ ...vago, contratoId: vago.id, coproprietarios: [{ ...pessoa("Outro Dono"), id: "c1" }] }).map((d) => d.id);
    for (const x of ["proprietario:identidade", "coproprietario:c1:identidade", "imovel:matricula", "imovel:contrato_adm", "imovel:procuracao"]) expect(ids).toContain(x);
    expect(ids.filter((x) => /^(inquilino|outro_inquilino|ocupante|fiador|outro_fiador|contrato|saida):/.test(x))).toEqual([]);
  });

  it("não acusa vistoria, seguro, garantia, prazo nem reajuste, mas avisa quando o contrato de administração vence", () => {
    expect(alertasContrato(vago, [], [], REGRAS, "2026-12-20")).toEqual([]);
    // nem com as datas e o checklist de um contrato alugado, que acusaria tudo isso
    const comDatas = { ...vago, inicio: "2026-01-10", fim: "2026-12-31", ultimoReajuste: "2025-01-10", garantiaVence: "2026-12-01", seguroVence: "2026-12-01", checklist: {} };
    expect(alertasContrato({ ...comDatas, modalidade: "administracao" }, [], [], REGRAS, "2026-12-20").length).toBeGreaterThan(3);
    expect(alertasContrato(comDatas, [], [], REGRAS, "2026-12-20")).toEqual([]);
    const semRenovar = cadastro({ adm: { inicio: "2026-01-10", renovaAuto: false, prazo: "determinado", meses: 12 } });
    expect(alertasContrato(semRenovar, [], [], REGRAS, "2026-12-31").map((a) => [a.tipo, a.cor])).toEqual([["administracao", "vermelho"]]);
    expect(prazoDaAdministracao(vago, REGRAS, "2026-12-20")).toBe("renova em 10/01/2027");
    expect(prazoDaAdministracao(semRenovar, REGRAS, "2027-02-01")).toBe("venceu em 10/01/2027");
    expect(prazoDaAdministracao(semRenovar, REGRAS, "2027-01-10")).toBe("vence em 10/01/2027");
    expect(prazoDaAdministracao(cadastro({ adm: { prazo: "indeterminado" } }), REGRAS)).toBe("prazo indeterminado");
    expect(prazoDaAdministracao(cadastro({ adm: { inicio: "2026-01-10", prazo: "indeterminado" } }), REGRAS)).toBe("prazo indeterminado, desde 10/01/2026");
    expect(prazoDaAdministracao(cadastro({ adm: undefined }), REGRAS)).toBe("");
  });

  it("as contas do imóvel são do proprietário, e o pedido de comprovante vai para ele", () => {
    const es = encargosDoMes(vago, "2026-04", [], "2026-04-20");
    expect(new Set(es.map((e) => e.quem))).toEqual(new Set(["proprietario"]));
    expect(textoPedido(vago, aPedir(es))).toContain("Dona");
    const atrasada = { id: "ci", contratoId: vago.id, comp: "2026-04", itens: {}, detalhes: { agua: { valor: 80, vencimento: "2026-04-10" } } };
    expect(alertasContrato(vago, [], [atrasada], REGRAS, "2026-04-20")[0].texto).toMatch(/Quem paga é o proprietário$/);
    // no alugado, o normal é o inquilino pagar: o aviso não precisa dizer
    expect(alertasContrato(alugado, [], [{ ...atrasada, contratoId: "a1" }], REGRAS, "2026-04-20").some((a) => a.texto.includes("Quem paga"))).toBe(false);
  });

  it("depois de alugado, a conta de um mês anterior ao contrato continua do proprietário", () => {
    const depois = { ...alugado, inicio: "2026-04-10" };
    expect(quemPaga(depois, "agua", "2026-03")).toBe("proprietario");
    expect(quemPaga(depois, "agua", "2026-04")).toBe("inquilino");
  });

  it("o dossiê começa pelos donos", () => {
    expect(partesDoDossie({ ...vago, coproprietarios: [{ ...pessoa("Outro Dono"), id: "c1" }] }, id).map((p) => p.nome)).toEqual(["Dona Teste", "Outro Dono"]);
    expect(partesDoDossie(alugado, id).every((p) => p.papel !== "Proprietário")).toBe(true);
  });

  it("na minuta, o que é da locação sai vazio, e não com data inválida", () => {
    const c = camposDoContrato({ ...vago, aluguel: 0 }, 10);
    expect([c.inicio, c.fim, c.prazo_meses, c.aluguel, c.aluguel_extenso]).toEqual(["", "", "", "", ""]);
  });
});

describe("troca entre Administração e Locação", () => {
  it("grava sem nada de quem aluga, e guarda o que é do imóvel", () => {
    const antes = k("x", { fiador: pessoa("Ivo Fiador"), garantiaTipo: "fiador", faixas: [{ aPartirDoMes: 1, aluguel: 10 }], status: "encerrando", matricula: "123" });
    const s = semLocacao(antes);
    expect(s).toMatchObject({
      modalidade: "sem_inquilino",
      inicio: "",
      fim: "",
      ultimoReajuste: "",
      garantia: "",
      garantiaVence: "",
      seguroVence: "",
      status: "ativo",
      matricula: "123",
    });
    expect(s.inquilino).toEqual({ nome: "", doc: "", tel: "", email: "" });
    for (const c of ["fiador", "garantiaTipo", "faixas", "dimob"]) expect(s).not.toHaveProperty(c);
    expect(s.proprietario).toEqual(antes.proprietario);
    expect(semLocacao({ ...antes, status: "encerrado" }).status).toBe("encerrado");
  });

  it("alugou: abre o prazo de 30 meses, volta à DIMOB e reabre a escolha dos documentos", () => {
    const feita = { por: "Equipe", em: "2026-02-01T10:00:00.000Z" };
    const l = comLocacao({ ...vago, dimob: false, docsSelecao: { feita, pedidos: ["x"] } }, "2026-05-10");
    expect(l).toMatchObject({ id: "v1", modalidade: "administracao", inicio: "2026-05-10", fim: "2028-11-10", ultimoReajuste: "2026-05-10", dimob: true });
    expect(l.docsSelecao).toEqual({ feita: undefined, pedidos: ["x"] });
    // alugado só com intermediação: fora da DIMOB
    expect(comLocacao({ ...vago, modalidade: "intermediacao" }, "2026-05-10")).toMatchObject({ modalidade: "intermediacao", dimob: false });
  });

  it("mudar e desmudar o campo na tela não perde a escolha de documentos já salva", () => {
    const salvo = { ...vago, docsSelecao: { feita: { por: "Equipe", em: "2026-02-01T10:00:00.000Z" } } };
    const foi = trocarModalidade(salvo, { ...salvo, modalidade: "administracao" as const }, salvo);
    expect(foi.docsSelecao?.feita).toBeUndefined();
    expect(trocarModalidade(foi, { ...foi, modalidade: "sem_inquilino" as const }, salvo).docsSelecao).toEqual(salvo.docsSelecao);
    // contrato novo, ainda sem nada salvo: fica como foi digitado
    expect(trocarModalidade(alugado, { ...alugado, modalidade: "sem_inquilino" as const }).docsSelecao).toBe(alugado.docsSelecao);
    const outro = { ...alugado, aluguel: 5 };
    expect(trocarModalidade(alugado, outro)).toBe(outro);
  });
});

describe("locação do funil para um imóvel que já estava em Administração", () => {
  const card = k("novo", { imovel: "casa  vaga", codigo: "L099", proprietario: { ...pessoa("Dona Teste"), pix: "" }, aluguel: 2500, endereco: "casa vaga", condominio: 0 });

  it("acha pelo dono e pelo nome, código ou matrícula; só o nome não basta", () => {
    expect(imovelEmAdministracao([alugado, vago], card)?.id).toBe("v1");
    expect(imovelEmAdministracao([vago], { ...card, proprietario: { ...pessoa("Outra Pessoa"), pix: "" } })).toBeUndefined();
    expect(imovelEmAdministracao([{ ...vago, status: "encerrado" }], card)).toBeUndefined();
    expect(imovelEmAdministracao([{ ...vago, matricula: "55" }], { ...card, imovel: "Outro nome", matricula: "55" })?.id).toBe("v1");
    // outro imóvel da mesma pessoa, e campos em branco dos dois lados, não são o mesmo imóvel
    expect(imovelEmAdministracao([vago], { ...card, imovel: "Casa Dois" })).toBeUndefined();
    expect(imovelEmAdministracao([{ ...vago, codigo: "", matricula: " " }], { ...card, imovel: "Casa Dois", codigo: "", matricula: " " })).toBeUndefined();
    expect(imovelEmAdministracao([vago], { ...card, imovel: "Outro nome", codigo: "V1" })?.id).toBe("v1");
    // o imóvel já alugado não é tomado por outro contrato
    expect(imovelEmAdministracao([{ ...alugado, imovel: "Casa Vaga", proprietario: vago.proprietario }], card)).toBeUndefined();
  });

  it("usa o mesmo registro: vale o que o card diz, e o que ele não diz continua", () => {
    const antes = { ...vago, codigo: "L007", endereco: "Rua Um, 10", condominio: 300, taxaAdmPct: 8, codigos: { agua: "123" }, obs: "Chave na Sarto" };
    const r = assumirAdministracao(antes, { ...card, obs: "Pede vaga" });
    expect(r).toMatchObject({
      id: "v1",
      codigo: "L007",
      endereco: "Rua Um, 10",
      condominio: 300,
      taxaAdmPct: 8,
      aluguel: 2500,
      codigos: { agua: "123" },
      modalidade: "administracao",
    });
    expect(r.adm?.inicio).toBe("2026-01-10");
    expect(r.obs).toBe("Chave na Sarto\nPede vaga");
    expect(assumirAdministracao(vago, { ...card, obs: "Pede vaga" }).obs).toBe("Pede vaga");
    // o repasse combinado com o proprietário é o do imóvel; sem ele, o do card
    const combinado = { ...antes, repasseModo: "dia_fixo" as const, diaRepasse: 20 };
    expect(assumirAdministracao(combinado, { ...card, repasseModo: "dias_uteis", diaRepasse: 5 })).toMatchObject({ repasseModo: "dia_fixo", diaRepasse: 20, status: "ativo" });
    expect(assumirAdministracao({ ...antes, repasseModo: undefined, diaRepasse: 0 }, { ...card, repasseModo: "dias_uteis", diaRepasse: 5 })).toMatchObject({
      repasseModo: "dias_uteis",
      diaRepasse: 5,
    });
    // o card não apaga o que deixou vazio
    expect(assumirAdministracao({ ...antes, matricula: "55" }, { ...card, matricula: undefined }).matricula).toBe("55");
    expect(assumirAdministracao({ ...antes, bairro: "Centro", checklist: { chaves: { em: "x", por: "y" } } }, { ...card, bairro: "", checklist: {} })).toMatchObject({
      bairro: "Centro",
      checklist: { chaves: { em: "x", por: "y" } },
    });
    expect(semInquilino(r)).toBe(false);
  });

  it("não muda para onde vai o repasse: isso só em Dados do contrato, com a senha", () => {
    const r = assumirAdministracao(vago, {
      ...card,
      proprietario: { ...pessoa("Dona Teste"), pix: "outra@teste.com" },
      coproprietarios: [{ ...pessoa("Novo Dono"), id: "c9", parte: 50 }],
    });
    expect(mudouDestino(vago, r)).toBe(false);
    expect(r.proprietario.pix).toBe("dona@teste.com");
    // sem conta nenhuma no imóvel, entra a do card
    const semConta = cadastro({ proprietario: { ...pessoa("Dona Teste"), pix: "" } });
    expect(assumirAdministracao(semConta, { ...card, proprietario: { ...pessoa("Dona Teste"), pix: "outra@teste.com" } }).proprietario.pix).toBe("outra@teste.com");
  });

  it("o dossiê do dono entra no da locação, com as certidões e o parecer", () => {
    const doDono = { ...montarDossie({ titulo: "A", origem: "locacao", origemId: "v1", partes: partesDoDossie(vago, id) }, id), parecer: "Dono ok" };
    const daLocacao = montarDossie({ titulo: "B", origem: "locacao", origemId: "v1", partes: partesDoDossie(alugado, id) }, id);
    const j = juntarDossies(daLocacao, doDono);
    expect(j).toMatchObject({ id: daLocacao.id, titulo: "B", parecer: "Dono ok" });
    expect(j.partes).toHaveLength(daLocacao.partes.length + doDono.partes.length);
    expect(j.certidoes).toHaveLength(daLocacao.certidoes.length + doDono.certidoes.length);
  });
});
