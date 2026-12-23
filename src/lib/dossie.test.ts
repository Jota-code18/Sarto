import { describe, expect, it } from "vitest";
import { certidoesPadrao, cobrarCertidoes, escolherCertidoes, foraDoDossie, montarDossie, ondeFicaODossie, opcoesDaParte, parteDoNegocio } from "./certidoes";

describe("dossiê no card e no contrato", () => {
  it("a parte do negócio sai com o tipo pelo documento", () => {
    expect(parteDoNegocio("Inquilino", { nome: "Pessoa Teste", doc: "000.000.000-00" }, "p1")).toMatchObject({ id: "p1", papel: "Inquilino", tipo: "PF" });
    expect(parteDoNegocio("Inquilino", { nome: "Empresa Teste", doc: "00.000.000/0000-00" }, "p2").tipo).toBe("PJ");
    expect(parteDoNegocio("Imóvel", { nome: "Casa Teste", doc: "123" }, "p3")).toMatchObject({ tipo: "IMOVEL", doc: "" });
  });
  it("o dossiê novo traz as certidões a emitir de cada parte", () => {
    let n = 0;
    const id = () => `id${n++}`;
    const partes = [parteDoNegocio("Inquilino", { nome: "Pessoa Teste" }, "a"), parteDoNegocio("Fiador", { nome: "Outra Pessoa" }, "b")];
    const d = montarDossie({ titulo: "Locação: Pessoa Teste", origem: "locacao", origemId: "card1", partes }, id, "2026-12-01");
    expect(d).toMatchObject({ id: "id0", origem: "locacao", origemId: "card1", risco: "a_analisar", criadoEm: "2026-12-01", parecer: "" });
    expect(d.certidoes).toHaveLength(certidoesPadrao("PF").length * 2);
    expect(d.certidoes.every((c) => c.status === "pendente")).toBe(true);
    expect(new Set(d.certidoes.map((c) => c.parteId))).toEqual(new Set(["a", "b"]));
    const im = montarDossie({ titulo: "x", origem: "captacao", partes: [parteDoNegocio("Imóvel", { nome: "Casa" }, "c")], comCondominio: true }, id);
    expect(im.certidoes.map((c) => c.tipo)).toEqual(certidoesPadrao("IMOVEL", true));
  });
  it("a escolha tira e põe certidões sem mexer no que já chegou", () => {
    let n = 0;
    const id = () => `c${n++}`;
    const p = parteDoNegocio("Inquilino", { nome: "Pessoa Teste" }, "a");
    const novo = montarDossie({ titulo: "x", origem: "locacao", partes: [p, parteDoNegocio("Fiador", { nome: "Outra" }, "b")] }, id, "2026-12-01");
    // dossiê com partes espera a escolha; o que só recebe certidões prontas, não
    expect(novo.selecao).toEqual({});
    expect(montarDossie({ titulo: "x", origem: "locacao", partes: [] }, id).selecao).toBeUndefined();
    const tipos = (d: typeof novo) => d.certidoes.filter((c) => c.parteId === "a").map((c) => c.tipo);
    const sem = escolherCertidoes(novo, p, ["protestos", "cnib"], false, id);
    expect(tipos(sem)).not.toContain("protestos");
    expect(sem.certidoes.filter((c) => c.parteId === "b")).toHaveLength(certidoesPadrao("PF").length);
    expect(foraDoDossie(sem, p)).toEqual(["Consulta de protestos", "Indisponibilidade de bens"]);
    expect(cobrarCertidoes(sem).falta.some((x) => /protestos \(Inquilino\)/.test(x))).toBe(false);
    // a criminal não é de uso comum: entra só quando marcada, e marcar de novo não repete
    const criminal = escolherCertidoes(escolherCertidoes(sem, p, ["tjgo_criminal"], true, id), p, ["tjgo_criminal"], true, id);
    expect(tipos(criminal).filter((t) => t === "tjgo_criminal")).toHaveLength(1);
    expect(foraDoDossie(novo, p)).toEqual([]);
    // com arquivo ou já solicitada, não sai
    const comArquivo = {
      ...novo,
      certidoes: novo.certidoes.map((c) =>
        c.tipo === "cndt" ? { ...c, status: "emitida" as const, arquivo: "k" } : c.tipo === "trt18" ? { ...c, status: "solicitada" as const } : c,
      ),
    };
    expect(tipos(escolherCertidoes(comArquivo, p, ["cndt", "trt18"], false, id))).toEqual(expect.arrayContaining(["cndt", "trt18"]));
    expect(opcoesDaParte(comArquivo, p).find((o) => o.tipo === "cndt")).toMatchObject({ marcada: true, travada: true });
    // a que tem anotação fica guardada como dispensada e volta com ela
    const anotada = { ...novo, certidoes: novo.certidoes.map((c) => (c.tipo === "cnib" ? { ...c, obs: "pedir de novo" } : c)) };
    const fora = escolherCertidoes(anotada, p, ["cnib"], false, id);
    expect(fora.certidoes.find((c) => c.parteId === "a" && c.tipo === "cnib")).toMatchObject({ status: "dispensada", obs: "pedir de novo" });
    expect(escolherCertidoes(fora, p, ["cnib"], true, id).certidoes.find((c) => c.parteId === "a" && c.tipo === "cnib")).toMatchObject({
      status: "pendente",
      obs: "pedir de novo",
    });
  });
  it("a consulta aponta para a aba Dossiê de onde ele é montado", () => {
    const contratos = [{ id: "k1" }];
    expect(ondeFicaODossie({ id: "d", origem: "locacao", origemId: "k1" }, contratos)).toBe("/locacao?c=k1&aba=dossie");
    expect(ondeFicaODossie({ id: "d", origem: "locacao", origemId: "card9" }, contratos)).toBe("/locacao/contratacao?c=card9&aba=dossie");
    expect(ondeFicaODossie({ id: "d", origem: "venda", origemId: "v1" }, contratos)).toBe("/pos-venda/contrato?v=v1&aba=dossie");
    expect(ondeFicaODossie({ id: "d", origem: "captacao", origemId: "c 1" }, contratos)).toBe("/captacao?c=c%201&aba=dossie");
    expect(ondeFicaODossie({ id: "d 2", origem: "avulso" }, contratos)).toBe("/certidoes?d=d%202");
    expect(ondeFicaODossie({ id: "d", origem: "venda" }, contratos)).toBe("/certidoes?d=d");
  });
});
