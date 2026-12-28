import { describe, expect, it } from "vitest";
import { lerCard, nomeComDono, partesDoCard } from "./cardDaLocacao";
import { faltaParaContrato } from "./contratacao";
import { aceitarComRessalva, documentosExigidos, novoDocumento } from "./documentos";
import { dadosVazios } from "./base";
import type { ContratacaoLocacao, Documento } from "./tipos";

// pessoas inventadas
const f = { por: "Verônica", em: "2026-12-01T10:00:00.000Z" };
const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const card = {
  id: "c1",
  imovel: "Casa teste",
  codigo: "",
  bairro: "",
  proprietario: { ...pessoa("Dona"), pix: "" },
  inquilino: pessoa("Lia"),
  aluguel: 1000,
  garantia: "",
  coluna: "proposta",
  entrouEm: "2026-12-10T12:00:00.000Z",
  checklist: {},
  drive: "",
  pareceres: [],
  obs: "",
  criadoEm: "2026-12-10",
  docsSelecao: { feita: f },
} as ContratacaoLocacao;

describe("a leitura do card do funil", () => {
  it("o documento anexado marca o item na leitura, sem gravar no card", () => {
    const p = partesDoCard(card);
    const doItem = documentosExigidos(p).filter((i) => !i.dado && i.dono === "inquilino");
    const docs = doItem.map((i) => novoDocumento(i, p, { chave: `nuvem:documentos/${i.id}.pdf`, nome: `${i.id}.pdf`, ...f }, i.id));
    const antes = lerCard(card, dadosVazios());
    const depois = lerCard(card, { ...dadosVazios(), documentos: docs });
    expect(antes.marcados).toEqual([]);
    expect(depois.marcados.length).toBeGreaterThan(0);
    for (const m of depois.marcados) expect(depois.check[m]).toBeTruthy();
    expect(card.checklist).toEqual({});
  });
  it("com ressalva também marca", () => {
    const p = partesDoCard(card);
    const docs = documentosExigidos(p)
      .filter((i) => !i.dado && i.dono === "inquilino")
      .map(
        (i) => aceitarComRessalva(novoDocumento(i, p, { chave: "nuvem:documentos/a.pdf", nome: "a.pdf", ...f }, i.id, "2020-01-01"), "vencido, novo em janeiro", f) as Documento,
      );
    expect(lerCard(card, { ...dadosVazios(), documentos: docs }).marcados.length).toBeGreaterThan(0);
  });
  it("diz o nome de cada documento que falta antes da assinatura", () => {
    const p = partesDoCard(card);
    const docs = documentosExigidos(p)
      .filter((i) => !i.dado && !["imovel:iptu", "inquilino:renda", "contrato:contrato_locacao"].includes(i.id))
      .map((i) => novoDocumento(i, p, { chave: "nuvem:documentos/a.pdf", nome: "a.pdf", ...f }, i.id));
    const comDados = { ...card, inquilino: { ...card.inquilino, tel: "62999990000" }, proprietario: { ...card.proprietario, tel: "62999990001", pix: "a@exemplo.com" } };
    const r = lerCard(comDados, { ...dadosVazios(), documentos: docs });
    expect(r.docsOk).toBeUndefined();
    expect(r.check.drive).toBeUndefined();
    expect(r.faltamAntes.map(nomeComDono)).toEqual(["IPTU (Imóvel)", "Últimos 3 comprovantes de renda (Inquilino)"]);
  });
  it("sem nenhum documento a esperar, a etapa da documentação não fica presa", () => {
    const docsDispensados = Object.fromEntries(documentosExigidos(partesDoCard(card)).map((i) => [i.id, f]));
    expect(lerCard({ ...card, docsDispensados }, dadosVazios()).check.drive).toEqual(f);
    // sem a escolha feita ninguém disse que não há o que esperar
    expect(lerCard({ ...card, docsDispensados, docsSelecao: {} }, dadosVazios()).check.drive).toBeUndefined();
  });
  it("card marcado antes de separar os documentos continua com tudo marcado", () => {
    const { check } = lerCard({ ...card, docsSelecao: undefined, checklist: { renda_inquilino: f, docs_imovel: f } }, dadosVazios());
    for (const id of ["ir_inquilino", "comprovantes_inquilino", "atividade_inquilino", "matricula_imovel", "iptu_imovel", "endereco_imovel", "agua_imovel", "energia_imovel"])
      expect(check[id], id).toEqual(f);
    expect(check.renda_inquilino).toBeUndefined();
    expect(faltaParaContrato(card, check).filter((x) => /IPTU|renda|talão|Matrícula/i.test(x))).toEqual([]);
  });
  it("o que foi marcado à mão continua com o autor", () => {
    const feito = { por: "Igor", em: "2026-12-05T10:00:00.000Z" };
    expect(lerCard({ ...card, checklist: { proposta: feito } }, dadosVazios()).check.proposta).toEqual(feito);
  });
});
