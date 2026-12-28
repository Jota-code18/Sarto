import { describe, expect, it } from "vitest";
import { ETAPAS_CONTRATO } from "./contratacao";
import { avisosDoCard, combinarEtapa, escolhidosDa, responsaveisDa, ultimoMovimento } from "./prazosEtapa";
import type { Checklist, ContratacaoLocacao, Documento } from "./tipos";

const pessoa = (nome: string) => ({ nome, doc: "", tel: "", email: "" });
const card = (x: Partial<ContratacaoLocacao> = {}): ContratacaoLocacao => ({
  id: "c1",
  imovel: "Casa teste",
  bairro: "",
  codigo: "",
  proprietario: pessoa("Dono"),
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
  ...x,
});
const o = { horas: 24, diasParado: 5, hoje: "2026-12-12", agora: Date.parse("2026-12-12T12:00:00.000Z"), docs: [] as Documento[] };
const avisos = (c: ContratacaoLocacao, x: Partial<typeof o> = {}, check: Checklist = {}) => avisosDoCard(c, check, { ...o, ...x });
const tudoDa = (etapa: string): Checklist => Object.fromEntries((ETAPAS_CONTRATO.find((e) => e.id === etapa)?.itens ?? []).map((i) => [i.id, { por: "V", em: "2026-12-10" }]));

describe("quem cuida da etapa", () => {
  it("sem escolha, o jurídico na análise e na confecção, a locação no resto", () => {
    expect(responsaveisDa({}, "analise")).toEqual(["juridico"]);
    expect(responsaveisDa({}, "confeccao")).toEqual(["juridico"]);
    expect(responsaveisDa({}, "vistoria")).toEqual(["locacao"]);
  });
  it("aceita mais de um, na mesma ordem sempre", () => {
    const etapas = combinarEtapa({}, "analise", { responsaveis: ["juridico", "comercial"] });
    expect(etapas).toEqual({ analise: { responsaveis: ["comercial", "juridico"] } });
    expect(responsaveisDa({ etapas }, "analise")).toEqual(["comercial", "juridico"]);
    expect(responsaveisDa({ etapas }, "confeccao")).toEqual(["juridico"]);
  });
  it("quem não abre o funil não vira responsável", () => {
    expect(combinarEtapa({}, "analise", { responsaveis: ["marketing"] })).toBeUndefined();
    expect(escolhidosDa({ etapas: { analise: { responsaveis: ["marketing"] } } }, "analise")).toEqual([]);
    expect(responsaveisDa({ etapas: { analise: { responsaveis: ["marketing"] } } }, "analise")).toEqual(["juridico"]);
  });
  it("sem responsável nem prazo a etapa volta ao padrão, e as outras ficam", () => {
    const etapas = { analise: { prazo: "2026-12-20" }, vistoria: { responsaveis: ["comercial" as const] } };
    expect(combinarEtapa({ etapas }, "analise", {})).toEqual({ vistoria: { responsaveis: ["comercial"] } });
    expect(combinarEtapa({ etapas: { analise: { prazo: "2026-12-20" } } }, "analise", {})).toBeUndefined();
  });
});

describe("o lembrete do card", () => {
  it("prazo por vencer não avisa; no dia avisa; depois é grave", () => {
    const c = (prazo: string) => card({ etapas: { completa: { prazo } } });
    expect(avisos(c("2026-12-13"))).toEqual([]);
    expect(avisos(c("2026-12-12"))).toMatchObject([{ tipo: "prazo", selo: "Prazo hoje", grave: false }]);
    expect(avisos(c("2026-12-11"))).toMatchObject([{ tipo: "prazo", etapa: "completa", selo: "Prazo venceu em 11/12", grave: true, responsaveis: ["locacao"] }]);
  });
  it("etapa pronta não cobra mais o prazo", () => {
    expect(avisos(card({ etapas: { completa: { prazo: "2026-12-11" } } }), {}, tudoDa("completa"))).toEqual([]);
  });
  it("um item feito não basta: a etapa começada continua cobrada", () => {
    const [um] = Object.entries(tudoDa("completa"));
    expect(avisos(card({ etapas: { completa: { prazo: "2026-12-11" } } }), {}, Object.fromEntries([um]))).toHaveLength(1);
  });
  it("a frase diz a etapa, ou a coluna com o nome que a equipe deu", () => {
    const etapa = ETAPAS_CONTRATO.find((e) => e.id === "completa")?.nome;
    expect(avisos(card({ etapas: { completa: { prazo: "2026-12-12" } } }))[0].texto).toBe(`${etapa}: prazo hoje`);
    expect(avisos(card({ etapas: { completa: { prazo: "2026-12-11" } } }))[0].texto).toBe(`${etapa}: prazo venceu em 11/12/2026`);
    const naAnalise = card({ coluna: "analise", entrouEm: "2026-12-11T00:00:00.000Z" });
    expect(avisos(naAnalise)[0].texto).toBe(`${ETAPAS_CONTRATO.find((e) => e.id === "analise")?.nome} passou de 24h`);
    const parado = card({ entrouEm: "2026-12-07T12:00:00.000Z", criadoEm: "2026-12-07" });
    expect(avisos(parado)[0].texto).toBe("Parado há 5 dias em proposta fechada");
    expect(avisosDoCard(parado, {}, { ...o, nomeColuna: "Conferir com o Igor" })[0].texto).toBe("Parado há 5 dias em conferir com o Igor");
    expect(avisos({ ...parado, coluna: "col_nova" })[0].texto).toBe("Parado há 5 dias em contrato");
  });
  it("na coluna de cancelados não há lembrete: nem parado, nem prazo, nem as 24h", () => {
    const parado = card({ coluna: "col_nova", entrouEm: "2026-12-01T12:00:00.000Z", criadoEm: "2026-12-01" });
    const vencido = { ...parado, etapas: { completa: { prazo: "2026-12-02" } } };
    const naAnalise = { ...parado, coluna: "analise" };
    for (const c of [parado, vencido, naAnalise]) {
      expect(avisosDoCard(c, {}, { ...o, nomeColuna: "Em andamento" })).toHaveLength(1);
      for (const nomeColuna of ["Cancelados", "Contrato Cancelado", "CANCELADAS"]) expect(avisosDoCard(c, {}, { ...o, nomeColuna })).toEqual([]);
    }
  });
  it("prazo de etapa que esta operação não tem não avisa", () => {
    expect(avisos(card({ operacao: "aditivo", etapas: { vistoria: { prazo: "2026-12-01" } } }))).toEqual([]);
  });
  it("as 24h do jurídico valem até alguém combinar outro prazo", () => {
    const c = card({ coluna: "analise", entrouEm: "2026-12-11T00:00:00.000Z" });
    expect(avisos(c)).toMatchObject([{ tipo: "horas", selo: "Passou 24h", grave: true, responsaveis: ["juridico"] }]);
    expect(avisos({ ...c, etapas: { analise: { prazo: "2026-12-20" } } })).toEqual([]);
  });
  it("parado a partir do número de dias escolhido; zero desliga", () => {
    const c = card({ entrouEm: "2026-12-07T12:00:00.000Z", criadoEm: "2026-12-07" });
    expect(avisos(c)).toMatchObject([{ tipo: "parado", selo: "Parado há 5 dias", grave: false }]);
    expect(avisos(c, { diasParado: 6 })).toEqual([]);
    expect(avisos(c, { diasParado: 0 })).toEqual([]);
  });
  it("com atraso, não repete que está parado", () => {
    const c = card({ coluna: "analise", entrouEm: "2026-12-01T12:00:00.000Z", criadoEm: "2026-12-01" });
    expect(avisos(c).map((a) => a.tipo)).toEqual(["horas"]);
  });
  it("com prazo combinado por vencer na coluna, não está parado: está no prazo", () => {
    const c = card({ entrouEm: "2026-12-01T12:00:00.000Z", criadoEm: "2026-12-01", etapas: { proposta: { prazo: "2026-12-20" } } });
    expect(avisos(c)).toEqual([]);
  });
  it("o grave vem primeiro", () => {
    const c = card({ etapas: { completa: { prazo: "2026-12-12" }, vistoria: { prazo: "2026-12-10" } } });
    expect(avisos(c).map((a) => a.grave)).toEqual([true, false]);
  });
});

describe("a última coisa feita no card", () => {
  it("conta item marcado, parecer e documento anexado neste card", () => {
    const doc = (contratacaoId: string, em: string) => ({ contratacaoId, arquivo: { chave: "a", nome: "a", por: "V", em } }) as Documento;
    expect(ultimoMovimento(card(), [])).toBe("2026-12-10");
    expect(ultimoMovimento(card({ checklist: { proposta: { por: "V", em: "2026-12-11T09:00:00.000Z" } } }), [])).toBe("2026-12-11");
    expect(ultimoMovimento(card(), [doc("c1", "2026-12-12T09:00:00.000Z"), doc("outro", "2026-12-15T09:00:00.000Z")])).toBe("2026-12-12");
  });
});
