import { describe, expect, it } from "vitest";
import {
  certidoesPadrao,
  certidoesPorEscolher,
  cobrarCertidoes,
  comLeitura,
  jaAssinado,
  lerCertidao,
  montarDossie,
  nomeCertidao,
  parteDoNegocio,
  resumoDossie,
  situacaoCert,
} from "./certidoes";
import type { Partes } from "./documentos";
import { acompanharPessoas, certidaoPeloNome, certidoesSoltas, dossieDe, dossieQueRecebe, guardarCertidao, levarAoDossie, quemTemCertidao, tituloDoDossie } from "./dossieLocacao";
import { REGRAS } from "./regras";
import type { Documento } from "./tipos";

const pessoa = (nome: string, doc = "") => ({ nome, doc, tel: "", email: "" });
const partes: Partes = {
  contratoId: "k1",
  codigo: "L001",
  imovel: "Edifício Teste, 101",
  proprietario: pessoa("Dono Exemplo"),
  coproprietarios: [{ id: "c1", ...pessoa("Outra Dona") }],
  inquilino: pessoa("Inquilino Exemplo", "111.444.777-35"),
  fiador: pessoa("Fiadora Exemplo"),
};
const doc = (id: string, nome: string, extra: Partial<Documento> = {}): Documento => ({
  id,
  tipo: "outro",
  nome,
  arquivo: { chave: `nuvem:documentos/${id}.pdf`, nome: `${id}.pdf`, em: "2026-12-01T10:00:00", por: "Equipe" },
  pessoas: [],
  contratoId: "k1",
  criadoEm: "2026-12-01",
  ...extra,
});
const ids = () => {
  let n = 0;
  return () => `i${n++}`;
};

describe("a certidão reconhecida pelo nome do arquivo", () => {
  it.each([
    ["Certidão criminal Fulano", "PF", "tjgo_criminal"],
    ["CERTIDAO CRIMINIAL", "PF", "tjgo_criminal"],
    ["Certidão Justiça Federal cível e criminal", "PF", "jf_trf1"],
    ["Certidão criminal federal", "PF", "jf_trf1"],
    ["Certidão Tribunal Regional Federal cível", "PF", "jf_trf1"],
    ["Certidão cível", "PF", "tjgo_civel"],
    ["Certidão cível", "PJ", "tjgo_civel_pj"],
    ["Certidão de ações trabalhistas", "PF", "trt18"],
    ["Certidão negativa de débitos trabalhistas", "PF", "cndt"],
    ["Certidão de tributos federais", "PF", "cnd_federal"],
    ["Certidão de tributos federais CNPJ", "PJ", "cnd_federal_pj"],
    ["Certidão de débito inscrito em dívida ativa", "PF", "sefaz_go"],
    ["Certidão municipal", "PF", "municipal"],
    ["Certidão de protesto", "PF", "protestos"],
    ["Certidão de indisponibilidade", "PF", "cnib"],
    ["Certidão da Ordem", "PF", "outra"],
    ["Certidão negativa do imóvel", "IMOVEL", "municipal"],
    ["Certidão negativa do condomínio", "IMOVEL", "condominio"],
    ["Certidão do cartório", "IMOVEL", "outra"],
  ] as const)("%s (%s) é %s", (nome, tipo, esperado) => {
    expect(certidaoPeloNome(nome, tipo)).toBe(esperado);
  });
  it.each([
    "Certidão de casamento",
    "Certidão de nascimento",
    "Certidão de óbito",
    "Certidão de matrícula",
    "Certidão de construção",
    "Certidão de ônus e ações",
    "RG e CPF",
    "Laudo",
  ])("%s continua em Documentos", (nome) => {
    expect(certidaoPeloNome(nome, "PF")).toBeNull();
  });
});

describe("certidões soltas entre os documentos", () => {
  it("são as deste contrato, na parte de quem são", () => {
    const docs = [
      doc("a", "Certidão cível", { papel: "inquilino" }),
      doc("b", "Certidão cível do fiador"),
      doc("c", "Certidão negativa do imóvel"),
      doc("d", "Certidão criminal da proprietária"),
      doc("e", "Certidão de casamento"),
      doc("f", "Certidão cível", { contratoId: "k2" }),
      doc("g", "Certidão cível", { tipo: "estado_civil" }),
      doc("h", "Certidão cível, sem dizer de quem"),
      doc("i", "Certidão cível Outra Dona", { papel: "coproprietario" }),
    ];
    expect(certidoesSoltas(docs, partes).map((x) => [x.doc.id, x.de.papel])).toEqual([
      ["a", "Inquilino"],
      ["b", "Fiador"],
      ["c", "Imóvel"],
      ["d", "Proprietário"],
      ["h", "Inquilino"],
      ["i", "Coproprietário"],
    ]);
    expect(certidoesSoltas([doc("a", "Certidão cível", { contratoId: undefined })], { ...partes, contratoId: undefined })).toEqual([]);
    expect(certidoesSoltas([doc("a", "Certidão cível", { contratoId: undefined, contratacaoId: "f1" })], { ...partes, contratoId: undefined, contratacaoId: "f1" })).toHaveLength(
      1,
    );
  });
  it("fiador que não está no cadastro entra sem nome, em vez de ficar para trás", () => {
    expect(certidoesSoltas([doc("a", "Certidão cível do fiador")], { ...partes, fiador: undefined })[0].de).toEqual({ papel: "Fiador", nome: "" });
  });
  it("quem pode ter certidão: só quem está no contrato", () => {
    expect(quemTemCertidao(partes).map((x) => x.papel)).toEqual(["Inquilino", "Fiador", "Proprietário", "Coproprietário", "Imóvel"]);
    expect(quemTemCertidao({ ...partes, fiador: undefined, coproprietarios: undefined, proprietario: pessoa(" ") }).map((x) => x.papel)).toEqual(["Inquilino", "Imóvel"]);
  });
});

describe("levar as certidões ao dossiê", () => {
  it("guarda o mesmo arquivo, sem conferência, e não pede nada de novo", () => {
    const id = ids();
    const docs = [
      doc("b", "Certidão cível", { criadoEm: "2026-12-02" }),
      doc("a", "Certidão cível, primeira"),
      doc("c", "Certidão negativa do fiador", {
        arquivo: { ...doc("c", "").arquivo, obs: "duas folhas", mais: [{ chave: "nuvem:documentos/c2.pdf", nome: "c2.pdf", em: "2026-12-01T10:00:00", por: "Equipe" }] },
      }),
    ];
    const base = dossieQueRecebe([], partes, id, "2026-12-22");
    if (!base) throw new Error("sem dossiê");
    expect(base).toMatchObject({ titulo: "Locação L001: Inquilino Exemplo", origem: "locacao", origemId: "k1", criadoEm: "2026-12-22", partes: [], certidoes: [] });
    const { dossie, sairam } = levarAoDossie(certidoesSoltas(docs, partes), base, id);
    expect(sairam.map((d) => d.id)).toEqual(["a", "c", "b"]);
    expect(dossie.partes.map((p) => [p.papel, p.nome, p.tipo])).toEqual([
      ["Inquilino", "Inquilino Exemplo", "PF"],
      ["Fiador", "Fiadora Exemplo", "PF"],
    ]);
    expect(dossie.certidoes.map((c) => [c.tipo, c.arquivo, c.obs, c.status])).toEqual([
      ["tjgo_civel", "nuvem:documentos/a.pdf", "Certidão cível, primeira", "emitida"],
      ["outra", "nuvem:documentos/c.pdf", "Certidão negativa do fiador. duas folhas", "emitida"],
      ["outra", "nuvem:documentos/c2.pdf", "Certidão negativa do fiador. duas folhas", "emitida"],
      ["tjgo_civel", "nuvem:documentos/b.pdf", "Certidão cível", "emitida"],
    ]);
    // sem data nem resultado, não conta como em dia
    expect(dossie.certidoes.every((c) => situacaoCert(c, "2026-12-22") === "a_conferir")).toBe(true);
    expect(resumoDossie(dossie.certidoes, "2026-12-22")).toMatchObject({ total: 4, prontas: 0, pendentes: 0, semConferencia: 4 });
    expect(cobrarCertidoes(dossie, "2026-12-22")).toMatchObject({ pronto: false });
    expect(cobrarCertidoes(dossie, "2026-12-22").falta).toContain("Certidão negativa do fiador. duas folhas (Fiador): a conferir");
  });
  it("ocupa a certidão que estava a emitir; a segunda do mesmo tipo entra ao lado", () => {
    const id = ids();
    const d = montarDossie({ titulo: "x", origem: "locacao", origemId: "k1", partes: [parteDoNegocio("Inquilino", partes.inquilino, "p1")] }, id, "2026-12-01");
    const antes = d.certidoes.length;
    const arq = (k: string) => ({ chave: k, nome: `${k}.pdf`, em: "2026-12-01T10:00:00", por: "Equipe" });
    const de = { papel: "Inquilino", nome: "Inquilino Exemplo" };
    const um = guardarCertidao(d, "Certidão cível", [arq("k_a")], de, id);
    expect(um.certidoes).toHaveLength(antes);
    expect(um.partes).toHaveLength(1);
    expect(um.certidoes.find((c) => c.tipo === "tjgo_civel")).toMatchObject({ status: "emitida", arquivo: "k_a", obs: "Certidão cível" });
    expect(guardarCertidao(um, "Certidão cível", [arq("k_b")], de, id).certidoes).toHaveLength(antes + 1);
    const dispensada = { ...d, certidoes: d.certidoes.map((c) => (c.tipo === "tjgo_civel" ? { ...c, status: "dispensada" as const } : c)) };
    expect(guardarCertidao(dispensada, "Certidão cível", [arq("k_c")], de, id).certidoes).toHaveLength(antes + 1);
  });
  it("sem CPF nem CNPJ, o nome do arquivo diz que é empresa", () => {
    const arq = [{ chave: "k", nome: "k.pdf", em: "2026-12-01T10:00:00", por: "Equipe" }];
    const vazio = montarDossie({ titulo: "x", origem: "locacao", origemId: "k1", partes: [] }, ids(), "2026-12-01");
    const d = guardarCertidao(vazio, "Certidão federal CNPJ", arq, { papel: "Inquilino", nome: "Loja Exemplo", doc: "" }, ids());
    expect([d.partes[0].tipo, d.certidoes[0].tipo]).toEqual(["PJ", "cnd_federal_pj"]);
  });
  it("cada coproprietário tem a sua parte", () => {
    const id = ids();
    const arq = [{ chave: "k", nome: "k.pdf", em: "2026-12-01T10:00:00", por: "Equipe" }];
    const vazio = montarDossie({ titulo: "x", origem: "locacao", origemId: "k1", partes: [] }, id, "2026-12-01");
    const um = guardarCertidao(vazio, "Certidão cível", arq, { papel: "Coproprietário", nome: "Um Dono" }, id);
    const dois = guardarCertidao(um, "Certidão cível", arq, { papel: "Coproprietário", nome: "Outro Dono" }, id);
    expect(dois.partes.map((p) => p.nome)).toEqual(["Um Dono", "Outro Dono"]);
  });
  it("o dossiê do contrato é o mais novo dele, e não o de outro", () => {
    const d = (id: string, origemId: string, criadoEm: string) => ({ ...montarDossie({ titulo: id, origem: "locacao", origemId, partes: [] }, () => id, criadoEm) });
    const ds = [d("velho", "k1", "2026-01-01"), d("novo", "k1", "2026-06-01"), d("alheio", "k2", "2026-12-01")];
    expect(dossieDe(ds, "k1")?.id).toBe("novo");
    expect(dossieDe(ds, "k3")).toBeUndefined();
    expect(dossieQueRecebe(ds, partes, () => "outro")?.id).toBe("novo");
    expect(dossieQueRecebe(ds, { ...partes, contratoId: undefined }, () => "outro")).toBeUndefined();
    expect(tituloDoDossie({ imovel: "Casa", inquilino: pessoa("") })).toBe("Locação: Casa");
  });
});

describe("ler o PDF que já estava guardado", () => {
  const p = parteDoNegocio("Inquilino", partes.inquilino, "p1");
  it("preenche datas, resultado e tipo, e continua sem conferência", () => {
    const l = { ...lerCertidao(""), tipo: "cndt", emitidaEm: "2026-12-01", resultado: "negativa" as const, numero: "123", docs: ["11144477735"], avisos: [] };
    const c = comLeitura({ id: "c", parteId: "p1", tipo: "outra", status: "emitida", arquivo: "k", obs: "certidão" }, l, p, REGRAS, "2026-12-22");
    expect(c).toMatchObject({ tipo: "cndt", emitidaEm: "2026-12-01", resultado: "negativa", numero: "123", obs: "certidão", conferida: undefined, alertas: [] });
    expect(c.validade && c.validade > "2026-12-22").toBe(true);
    // o tipo escolhido por alguém não muda; o painel só avisa que o PDF parece outro
    const outro = comLeitura({ id: "c", parteId: "p1", tipo: "trt18", status: "emitida", arquivo: "k" }, l, p, REGRAS, "2026-12-22");
    expect(outro.tipo).toBe("trt18");
    expect(outro.alertas?.[0]).toContain("O PDF parece ser de");
  });
  it("na empresa, o tipo lido é o da empresa", () => {
    const pj = parteDoNegocio("Inquilino", { nome: "Loja Exemplo", doc: "11.222.333/0001-81" }, "p2");
    const l = { ...lerCertidao(""), tipo: "cnd_federal", avisos: [] };
    expect(comLeitura({ id: "c", parteId: "p2", tipo: "outra", status: "emitida" }, l, pj, REGRAS, "2026-12-22").tipo).toBe("cnd_federal_pj");
  });
  it("PDF que não se lê não apaga o que já estava preenchido", () => {
    const c = comLeitura(
      { id: "c", parteId: "p1", tipo: "cndt", status: "emitida", emitidaEm: "2026-12-01", validade: "2027-01-01", resultado: "negativa" },
      lerCertidao(""),
      p,
      REGRAS,
      "2026-12-22",
    );
    expect(c).toMatchObject({ emitidaEm: "2026-12-01", resultado: "negativa" });
  });
  it("reconhece a certidão criminal do TJGO sem confundir com a cível", () => {
    expect(lerCertidao("PODER JUDICIÁRIO Tribunal de Justiça do Estado de Goiás CERTIDÃO NEGATIVA DE AÇÕES CRIMINAIS nada consta criminal").tipo).toBe("tjgo_criminal");
    expect(lerCertidao("Tribunal de Justiça do Estado de Goiás certidão negativa de ações cíveis nada consta cível").tipo).toBe("tjgo_civel");
  });
});

it("a certidão fora da lista mostra o nome que deram a ela", () => {
  expect(nomeCertidao({ tipo: "outra", obs: "Certidão da Ordem\nfolha 2" })).toBe("Certidão da Ordem");
  expect(nomeCertidao({ tipo: "outra" })).toBe("Outra certidão");
  expect(nomeCertidao({ tipo: "cndt", obs: "certidão" })).not.toBe("certidão");
});

it("no contrato assinado, certidão vencida não é pendência; no card, é", () => {
  expect(jaAssinado({ origem: "locacao", origemId: "k1" }, [{ id: "k1" }])).toBe(true);
  expect(jaAssinado({ origem: "locacao", origemId: "card" }, [{ id: "k1" }])).toBe(false);
  expect(jaAssinado({ origem: "venda", origemId: "k1" }, [{ id: "k1" }])).toBe(false);
});

describe("o dossiê ainda em rascunho segue as pessoas do contrato", () => {
  const id = ids();
  const parte = (papel: string, nome: string, documento = "") => parteDoNegocio(papel, pessoa(nome, documento), id());
  const lia = parte("Inquilino", "Lia Exemplo");
  const beto = parte("Fiador", "Beto Exemplo");
  const base = montarDossie({ titulo: "Teste", origem: "locacao", partes: [lia, beto] }, id, "2026-12-22");
  /** a equipe já tirou a primeira certidão da inquilina */
  const escolhido = { ...base, certidoes: base.certidoes.slice(1), selecao: { feita: { por: "V", em: "2026-12-22" } } };
  const de = (d: typeof base, parteId: string) => d.certidoes.filter((c) => c.parteId === parteId).map((c) => c.tipo);

  it("corrigir o nome ou o CPF mantém o que foi escolhido", () => {
    const d = acompanharPessoas(escolhido, [parte("Inquilino", "Lia Exemplo Corrigida", "111.444.777-35"), parte("Fiador", "Beto Exemplo")], id);
    expect(d.partes.map((x) => [x.id, x.nome, x.doc])).toEqual([
      [lia.id, "Lia Exemplo Corrigida", "111.444.777-35"],
      [beto.id, "Beto Exemplo", ""],
    ]);
    expect(d.certidoes).toEqual(escolhido.certidoes);
    expect(certidoesPorEscolher(d)).toBe(false);
  });
  it("quem saiu leva as suas, e quem entrou traz as de uso comum e pede a escolha de novo", () => {
    const sem = acompanharPessoas(escolhido, [parte("Inquilino", "Lia Exemplo")], id);
    expect(de(sem, beto.id)).toEqual([]);
    expect(certidoesPorEscolher(sem)).toBe(false);
    const rui = parte("Inquilino", "Rui Exemplo");
    const com = acompanharPessoas(escolhido, [parte("Inquilino", "Lia Exemplo"), rui, parte("Fiador", "Beto Exemplo")], id);
    expect(de(com, lia.id)).toEqual(de(escolhido, lia.id));
    expect(de(com, rui.id)).toEqual(certidoesPadrao("PF"));
    expect(certidoesPorEscolher(com)).toBe(true);
  });
  it("de pessoa para empresa a lista é outra", () => {
    const empresa = parte("Fiador", "Beto Exemplo", "11.222.333/0001-81");
    const d = acompanharPessoas(escolhido, [parte("Inquilino", "Lia Exemplo"), empresa], id);
    expect(empresa.tipo).toBe("PJ");
    expect(de(d, empresa.id)).toEqual(certidoesPadrao("PJ"));
    expect(certidoesPorEscolher(d)).toBe(true);
  });
  it("dossiê antigo, sem escolha, não é cobrado", () => {
    expect(certidoesPorEscolher({})).toBe(false);
    expect(certidoesPorEscolher({ selecao: {} })).toBe(true);
  });
});
