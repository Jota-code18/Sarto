import { describe, expect, it } from "vitest";
import { chavesLiberadas, ETAPAS_CONTRATO, etapasDoCard, ITENS_DA_VISTORIA } from "./contratacao";
import { comDocsNoCard, comDocsNoContrato, lugarNaSaida, lugarNoCard, lugarNoContrato, lugarNoFunil, naEtapa, PELOS_DADOS, porLugar } from "./docsNoChecklist";
import { documentosExigidos, novoDocumento, type Partes, situacaoDocumentos } from "./documentos";
import { alertasContrato, CHECK_CONTRATO, CHECK_SAIDA } from "./locacao";
import { REGRAS } from "./regras";
import type { Checklist, ContratacaoLocacao, Contrato, Documento } from "./tipos";

// pessoas e documentos inventados
const f = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
const depois = { por: "Igor", em: "2026-12-05T10:00:00.000Z" };
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const partes = (x: Partial<Partes> = {}): Partes => ({
  contratacaoId: "c1",
  imovel: "Casa teste",
  proprietario: { ...pessoa("Dono"), tel: "62999990000", profissao: "médica", pix: "dono@exemplo.com" } as Partes["proprietario"],
  inquilino: { ...pessoa("Inquilino"), tel: "62999990001" },
  garantiaTipo: "caucao",
  docsSelecao: { feita: f },
  ...x,
});
/** Um arquivo para cada documento pedido que passe no filtro */
const anexar = (p: Partes, quais: (id: string) => boolean, por = f): Documento[] =>
  documentosExigidos(p)
    .filter((i) => !i.dado && quais(i.id))
    .map((i) => novoDocumento(i, p, { chave: `nuvem:documentos/${i.id}.pdf`, nome: `${i.id}.pdf`, ...por }, i.id));
const noCard = (p: Partes, docs: Documento[], check: Checklist = {}, selecao = p.docsSelecao) =>
  comDocsNoCard(check, porLugar(situacaoDocumentos(p, docs, "2026-12-10"), lugarNoFunil), { docsSelecao: selecao, proprietario: p.proprietario }, "2026-12-10");

const contrato = (x: Partial<Contrato> = {}): Contrato => ({
  id: "k",
  codigo: "L1",
  imovel: "Casa teste",
  endereco: "",
  bairro: "",
  proprietario: { ...pessoa("Dono"), pix: "" },
  inquilino: pessoa("Inquilino"),
  aluguel: 3000,
  condominio: 0,
  iptuMensal: 0,
  encargosNoBoleto: false,
  diaVencimento: 10,
  diaRepasse: 15,
  inicio: "2026-11-01",
  fim: "2028-10-31",
  indice: "IPCA",
  ultimoReajuste: "2026-11-01",
  garantia: "",
  garantiaVence: "",
  seguroVence: "2027-11-01",
  imoveisDoDono: 1,
  multaPct: 10,
  jurosMes: 1,
  status: "ativo",
  saida: {},
  obs: "",
  checklist: {},
  ...x,
});
const doContrato = (k: Contrato): Partes => ({ ...k, contratoId: k.id });

describe("lugar de cada documento", () => {
  const cheio = partes({
    modalidade: undefined,
    garantiaTipo: "fiador",
    fiador: pessoa("Ivo Fiador"),
    outrosFiadores: [{ id: "of", ...pessoa("Eva Fiadora") }],
    outrosInquilinos: [{ id: "oi", ...pessoa("Bia Junto") }],
    coproprietarios: [{ id: "cp", ...pessoa("Rui Sócio") }] as Partes["coproprietarios"],
    ocupantes: [{ id: "oc", nome: "Leo Morador", doc: "" }] as Partes["ocupantes"],
    mobilia: "completa" as Partes["mobilia"],
    adm: { anterior: "Outra" },
  });
  it("no funil, tudo que se pede tem um item ou uma etapa que existe", () => {
    const itens = new Set(ETAPAS_CONTRATO.flatMap((e) => [naEtapa(e.id), ...e.itens.map((i) => i.id)]));
    for (const i of documentosExigidos(cheio)) {
      const onde = lugarNoFunil(i);
      expect(onde && itens.has(onde), `${i.id} ficou em ${onde}`).toBe(true);
    }
  });
  it("no contrato e na saída, tudo que se pede tem um item que existe", () => {
    const itens = new Set(CHECK_CONTRATO.map((i) => i.id));
    const saida = new Set(CHECK_SAIDA.map((i) => i.id));
    for (const i of documentosExigidos({ ...cheio, status: "encerrando", renovacoes: [1] })) {
      const [onde, lista] = i.dono === "saida" ? [lugarNaSaida(i), saida] : [lugarNoContrato(i), itens];
      expect(onde && lista.has(onde), `${i.id} ficou em ${onde}`).toBe(true);
      expect(!!lugarNoContrato(i)).toBe(i.dono !== "saida");
    }
  });
  it("renda, administração e banco têm item próprio; documento avulso do contrato vai para o fim", () => {
    expect(lugarNoFunil({ dono: "outro_inquilino", tipo: "renda" })).toBe("comprovantes_inquilino");
    expect(lugarNoFunil({ dono: "fiador", tipo: "renda" })).toBe("docs_garantia");
    expect(lugarNoFunil({ dono: "imovel", tipo: "procuracao" })).toBe("adm_assinado");
    expect(lugarNoFunil({ dono: "proprietario", tipo: "pix" })).toBe("banco_proprietario");
    expect(lugarNoFunil({ dono: "contrato", tipo: "extra:x" })).toBeUndefined();
    expect(lugarNoContrato({ dono: "fiador", tipo: "identidade" })).toBe("documentos");
    expect(lugarNoContrato({ dono: "fiador", tipo: "apolice_fianca" })).toBe("garantia");
  });
});

describe("um item por documento", () => {
  const doCard = (p: Partes) => ({
    inquilino: p.inquilino as Contrato["inquilino"],
    outrosInquilinos: p.outrosInquilinos,
    docsSelecao: p.docsSelecao,
    ficha: { condominio: p.condominio },
  });
  const visiveis = (p: Partes) => new Set(etapasDoCard(doCard(p)).flatMap((e) => e.itens.map((i) => i.id)));
  const empresa = { ...pessoa("Loja Teste Ltda"), doc: "11222333000181" };
  it("nenhum documento cai num item que o card não mostra", () => {
    for (const p of [
      partes({ mobilia: "total" as Partes["mobilia"] }),
      partes({ inquilino: empresa }),
      partes({ inquilino: empresa, outrosInquilinos: [{ id: "oi", ...pessoa("Bia Junto") }] }),
      partes({ docsSelecao: { feita: f, extras: [{ id: "x", nome: "Habite-se", dono: "imovel" }] } }),
      partes({ condominio: 450 }),
    ]) {
      const ids = visiveis(p);
      const perdidos = documentosExigidos(p)
        .map((i) => ({ doc: i.id, lugar: lugarNoCard(doCard(p))(i) }))
        .filter((x) => x.lugar && !x.lugar.startsWith("etapa:") && !ids.has(x.lugar));
      expect(perdidos).toEqual([]);
    }
  });
  it("empresa não tem imposto de renda nem atividade profissional a entregar", () => {
    expect(visiveis(partes()).has("ir_inquilino")).toBe(true);
    expect(visiveis(partes({ inquilino: empresa })).has("ir_inquilino")).toBe(false);
    expect(visiveis(partes({ inquilino: empresa })).has("atividade_inquilino")).toBe(false);
    expect(visiveis(partes({ inquilino: empresa })).has("comprovantes_inquilino")).toBe(true);
    expect(visiveis(partes({ inquilino: empresa, outrosInquilinos: [{ id: "oi", ...pessoa("Bia Junto") }] })).has("ir_inquilino")).toBe(true);
    expect(visiveis(partes()).has("outros_imovel")).toBe(false);
  });
  it("cada documento da renda e do imóvel marca só o item dele", () => {
    const p = partes();
    const donos: [string, string][] = [
      ["inquilino:imposto_renda", "ir_inquilino"],
      ["inquilino:renda", "comprovantes_inquilino"],
      ["inquilino:atividade", "atividade_inquilino"],
      ["imovel:matricula", "matricula_imovel"],
      ["imovel:iptu", "iptu_imovel"],
      ["imovel:endereco_imovel", "endereco_imovel"],
      ["imovel:talao_agua", "agua_imovel"],
      ["imovel:talao_energia", "energia_imovel"],
    ];
    for (const [doc, item] of donos) {
      const { check } = noCard(
        p,
        anexar(p, (id) => id === doc, depois),
      );
      expect(
        donos.filter(([, i]) => check[i]).map(([, i]) => i),
        doc,
      ).toEqual([item]);
      expect(check[item]).toEqual(depois);
    }
  });
  it("a guia de condomínio tem item no imóvel com condomínio; nos outros, o arquivo acompanha a etapa", () => {
    const guia = { dono: "imovel", tipo: "guia_condominio" } as const;
    const com = partes({ condominio: 450 });
    expect(visiveis(com).has("condominio_imovel")).toBe(true);
    expect(lugarNoCard(doCard(com))(guia)).toBe("condominio_imovel");
    expect(visiveis(partes()).has("condominio_imovel")).toBe(false);
    expect(lugarNoCard(doCard(partes()))(guia)).toBe(naEtapa("completa"));
    const ler = (docs: Documento[], p = com) =>
      comDocsNoCard({}, porLugar(situacaoDocumentos(p, docs, "2026-12-10"), lugarNoCard(doCard(p))), { ...doCard(p), proprietario: p.proprietario }, "2026-12-10").check
        .condominio_imovel;
    expect(ler([])).toBeUndefined();
    expect(ler(anexar(com, (id) => id === "imovel:guia_condominio", depois))).toEqual(depois);
    // fora da seleção, quem marca é a escolha
    expect(ler([], { ...com, docsDispensados: { "imovel:guia_condominio": f } })).toEqual(f);
  });
  it("a análise de crédito fica com as certidões e não as marca; o resumo fica na proposta", () => {
    const p = partes();
    const docs = anexar(p, (id) => id === "inquilino:analise_credito" || id === "contrato:resumo_negociacao");
    const { lugares } = porLugar(situacaoDocumentos(p, docs, "2026-12-10"), lugarNoFunil);
    expect(lugares.certidoes.docs.map((x) => x.item.id)).toEqual(["inquilino:analise_credito"]);
    expect(lugares[naEtapa("proposta")].docs.map((x) => x.item.id)).toEqual(["contrato:resumo_negociacao"]);
    const { check, marcados } = noCard(p, docs);
    expect([check.certidoes, check.proposta, check.docs_inquilino]).toEqual([undefined, undefined, undefined]);
    expect(marcados).not.toContain("certidoes");
  });
  it("documento do imóvel acrescentado na escolha tem item próprio e segura o card até chegar", () => {
    const p = partes({ docsSelecao: { feita: f, extras: [{ id: "x", nome: "Habite-se", dono: "imovel" }] } });
    expect(lugarNoFunil({ dono: "imovel", tipo: "extra:x" })).toBe("outros_imovel");
    expect(noCard(p, []).check.outros_imovel).toBeUndefined();
    expect(
      noCard(
        p,
        anexar(p, (id) => id === "imovel:extra:x"),
      ).check.outros_imovel,
    ).toEqual(f);
  });
});

describe("valores, mobília e regras do proprietário", () => {
  const ler = (ficha: ContratacaoLocacao["ficha"], docs: "com" | "sem" = "sem", aluguel = 2000) => {
    const p = partes({ mobilia: ficha?.mobilia, moveis: ficha?.moveis });
    const anexos = docs === "com" ? anexar(p, (id) => id === "imovel:moveis", depois) : [];
    return comDocsNoCard(
      {},
      porLugar(situacaoDocumentos(p, anexos, "2026-12-10"), lugarNoFunil),
      { docsSelecao: p.docsSelecao, proprietario: p.proprietario, aluguel, ficha },
      "2026-12-10",
    ).check.regras_imovel;
  };
  it("marca quando está tudo escrito", () => {
    expect(ler({ mobilia: "sem", regrasDono: "Sem animais" })).toEqual({ por: PELOS_DADOS, em: "2026-12-10" });
    expect(ler({ mobilia: "sem", regrasDono: "  " })).toBeUndefined();
    expect(ler({ regrasDono: "Sem animais" })).toBeUndefined();
    expect(ler({ mobilia: "sem", regrasDono: "Sem animais" }, "sem", 0)).toBeUndefined();
  });
  it("com móveis, espera a lista: escrita ou anexada", () => {
    expect(ler({ mobilia: "total", regrasDono: "Nenhuma" })).toBeUndefined();
    expect(ler({ mobilia: "total", regrasDono: "Nenhuma", moveis: "Sofá" })).toEqual({ por: PELOS_DADOS, em: "2026-12-10" });
    expect(ler({ mobilia: "total", regrasDono: "Nenhuma" }, "com")).toEqual(depois);
  });
});

describe("documentos marcam o checklist do card", () => {
  it("só marca com o item completo, com quem anexou o último", () => {
    const p = partes();
    const quase = anexar(p, (id) => id === "inquilino:identidade");
    expect(noCard(p, quase).check.docs_inquilino).toBeUndefined();
    const ultimo = anexar(p, (id) => id === "inquilino:residencia", depois);
    const r = noCard(p, [...quase, ...ultimo]);
    expect(r.check.docs_inquilino).toEqual(depois);
    expect(r.marcados).toContain("docs_inquilino");
    expect(r.check.comprovantes_inquilino).toBeUndefined();
    // tirou o arquivo: a marca do painel sai junto
    expect(noCard(p, ultimo).check.docs_inquilino).toBeUndefined();
  });
  it("a marca feita à mão vale mesmo sem arquivo e não muda de autor", () => {
    const p = partes();
    const r = noCard(p, [], { docs_inquilino: f });
    expect(r.check.docs_inquilino).toEqual(f);
    expect(r.marcados).not.toContain("docs_inquilino");
    const todos = anexar(p, (id) => id.startsWith("inquilino:"), depois);
    expect(noCard(p, todos, { docs_inquilino: f }).check.docs_inquilino).toEqual(f);
  });
  it("sem documento escolhido, o item de reunir papel não segura o card; sem escolha feita, segura", () => {
    const p = partes({ modalidade: "intermediacao" });
    expect(noCard(p, []).check.adm_assinado).toEqual(f);
    expect(noCard({ ...p, docsSelecao: undefined }, []).check.adm_assinado).toBeUndefined();
    expect(noCard({ ...p, docsSelecao: {} }, []).check.adm_assinado).toBeUndefined();
    const semGarantia = partes({ garantiaTipo: "sem" });
    expect(noCard(semGarantia, []).check.docs_garantia).toEqual(f);
    // sem garantia não quer dizer garantia formalizada
    expect(noCard(semGarantia, []).check.garantia).toBeUndefined();
  });
  it("tirar da lista o contrato, a vistoria ou o termo não assina nada", () => {
    const fora = { "contrato:contrato_locacao": f, "contrato:vistoria_entrada": f, "contrato:termo_chaves": f };
    const { check } = noCard(partes({ docsDispensados: fora }), []);
    for (const id of ["assinado", "enviado", "chaves", ...ITENS_DA_VISTORIA]) expect(check[id], id).toBeUndefined();
  });
  it("banco do proprietário pede a conta e a profissão", () => {
    const p = partes();
    expect(noCard(p, []).check.banco_proprietario).toEqual({ por: "Painel, pelos dados", em: "2026-12-10" });
    expect(noCard({ ...p, proprietario: { ...p.proprietario, profissao: " " } }, []).check.banco_proprietario).toBeUndefined();
    // empresa não tem profissão
    expect(noCard({ ...p, proprietario: { ...p.proprietario, doc: "11222333000181", profissao: "" } }, []).check.banco_proprietario).toBeDefined();
  });
  it("o papel da garantia formaliza a garantia; o do fiador, não", () => {
    const p = partes();
    const r = noCard(
      p,
      anexar(p, (id) => id === "fiador:comprovante_caucao"),
    );
    expect(r.check.docs_garantia).toEqual(f);
    expect(r.check.garantia).toEqual(f);
    const comFiador = partes({ garantiaTipo: "fiador", fiador: pessoa("Ivo Fiador") });
    const g = noCard(
      comFiador,
      anexar(comFiador, (id) => id.startsWith("fiador:")),
    );
    expect(g.check.docs_garantia).toEqual(f);
    expect(g.check.garantia).toBeUndefined();
  });
  it("contrato assinado marca envio e assinatura; as chaves esperam a vistoria assinada", () => {
    const p = partes();
    const termo = anexar(p, (id) => id === "contrato:termo_chaves");
    const assinado = anexar(p, (id) => id === "contrato:contrato_locacao", depois);
    const laudo = anexar(p, (id) => id === "contrato:vistoria_entrada", depois);
    const so = noCard(p, [...termo, ...assinado]);
    expect(so.check.enviado).toEqual(depois);
    expect(so.check.assinado).toEqual(depois);
    expect(so.check.chaves).toBeUndefined();
    const tudo = noCard(p, [...termo, ...assinado, ...laudo]);
    expect(chavesLiberadas(tudo.check)).toBe(true);
    expect(tudo.check.chaves).toEqual(f);
    expect(tudo.marcados).toEqual(expect.arrayContaining(["chaves", "vistoria_feita", "vist_igor"]));
  });
});

describe("documentos marcam o checklist do contrato", () => {
  it("o laudo marca a vistoria e destrava o termo de chaves", () => {
    const k = contrato();
    const p = doContrato(k);
    const termo = anexar(p, (id) => id === "contrato:termo_chaves");
    expect(comDocsNoContrato(k, termo).k.checklist.chaves).toBeUndefined();
    const laudo = anexar(p, (id) => id === "contrato:vistoria_entrada", depois);
    const r = comDocsNoContrato(k, [...termo, ...laudo]);
    expect(r.k.checklist.vistoria).toEqual(depois);
    expect(r.k.checklist.chaves).toEqual(f);
    expect(r.marcados).toEqual(["vistoria", "chaves"]);
    // o que está gravado no contrato não muda
    expect(k.checklist).toEqual({});
  });
  it("anexo antigo do checklist continua valendo, também o da garantia", () => {
    const anexo = { chave: "nuvem:contrato/a.pdf", nome: "a.pdf", ...f };
    const k = contrato({ garantiaTipo: "seguro_fianca", anexos: { seguro: anexo, garantia: anexo } });
    const r = comDocsNoContrato(k, []);
    expect(r.k.checklist.seguro).toEqual(f);
    expect(r.k.checklist.garantia).toEqual(f);
    // com fiador, os documentos são dele: o anexo solto não prova
    expect(comDocsNoContrato(contrato({ garantiaTipo: "fiador", anexos: { garantia: anexo } }), []).k.checklist.garantia).toBeUndefined();
  });
  it("a garantia só fica formalizada com o papel dela no painel", () => {
    const p = partes();
    expect(noCard(p, []).check.garantia).toBeUndefined();
    expect(noCard(p, []).marcados).not.toContain("garantia");
    const r = noCard(
      p,
      anexar(p, (id) => id.startsWith("fiador:")),
    );
    expect(r.check.garantia).toEqual(f);
  });
  it("sem a profissão do proprietário, o item do banco segue aberto, mesmo com o Pix", () => {
    const p = partes({ proprietario: { ...pessoa("Dono"), tel: "62999990000", pix: "dono@exemplo.com" } as Partes["proprietario"] });
    expect(noCard(p, []).marcados).not.toContain("banco_proprietario");
    expect(noCard(partes(), []).marcados).toContain("banco_proprietario");
  });
  it("no contrato, os papéis da saída ficam fora do checklist de entrada", () => {
    const s = situacaoDocumentos(doContrato(contrato({ status: "encerrando" })), [], "2026-12-10");
    const { soltos, lugares } = porLugar(s, lugarNoContrato);
    expect(soltos.length).toBeGreaterThan(0);
    expect(soltos.every((x) => x.item.dono === "saida")).toBe(true);
    expect(
      Object.values(lugares)
        .flatMap((x) => x.docs)
        .some((x) => x.item.dono === "saida"),
    ).toBe(false);
  });
  it("sem e-mail nem telefone, o papel marca o item do funil, mas a documentação do contrato segue incompleta", () => {
    const p = partes({ inquilino: pessoa("Inquilino") });
    const r = noCard(
      p,
      anexar(p, (id) => id.startsWith("inquilino:")),
    );
    expect(r.marcados).toContain("docs_inquilino");
    const lugares = porLugar(situacaoDocumentos(p, [], "2026-12-10"), lugarNoFunil).lugares;
    // o contato aparece na lista do item, fora da conta
    expect(lugares.docs_inquilino.docs.some((x) => x.item.dado)).toBe(true);
    expect(lugares.docs_inquilino.total).toBe(lugares.docs_inquilino.docs.filter((x) => !x.item.dado && x.estado === "falta").length);

    const k = contrato({ docsSelecao: { feita: f } });
    expect(
      comDocsNoContrato(
        k,
        anexar(doContrato(k), () => true),
      ).marcados,
    ).not.toContain("documentos");
    const completo = contrato({
      docsSelecao: { feita: f },
      inquilino: { ...pessoa("Inquilino"), tel: "62999990001" },
      proprietario: { ...pessoa("Dono"), tel: "62999990000", pix: "dono@exemplo.com" },
    });
    expect(
      comDocsNoContrato(
        completo,
        anexar(doContrato(completo), () => true),
      ).marcados,
    ).toContain("documentos");
  });
  it("na saída, cada papel marca o item dele, sem trava de vistoria nas chaves", () => {
    const k = contrato({ status: "encerrando" });
    const r = comDocsNoContrato(
      k,
      anexar(doContrato(k), (id) => id === "saida:devolucao_chaves" || id === "saida:distrato"),
    );
    expect(r.marcadosSaida).toEqual(["distrato", "chaves"]);
    expect(r.k.saida.chaves).toEqual(f);
    expect(r.k.checklist.chaves).toBeUndefined();
    // contrato ativo não olha a saída
    expect(comDocsNoContrato(contrato(), []).marcadosSaida).toEqual([]);
  });
  it("o alerta de item pendente some quando o documento chega", () => {
    const k = contrato();
    const textos = (docs: Documento[]) => alertasContrato(comDocsNoContrato(k, docs).k, [], [], REGRAS, "2026-12-10").map((a) => a.texto);
    const pendente = "Pendente: seguro incêndio contratado";
    expect(textos([])).toContain(pendente);
    expect(textos(anexar(doContrato(k), (id) => id === "contrato:seguro_incendio"))).not.toContain(pendente);
  });
});
