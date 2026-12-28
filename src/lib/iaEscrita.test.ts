import { describe, expect, it } from "vitest";
import { lerPedidoEscrita, preparar, verEscrita } from "./iaEscrita";
import type { Registro } from "./sincronia";

const socios = { perfil: "socios" as const, acessos: [] };
const mudar = (secao: string, campos: object) => lerPedidoEscrita("mudar", { secao, id: "x1", campos });
const prep = (ferramenta: string, entrada: object, dados: object, colecao: string) => {
  const p = lerPedidoEscrita(ferramenta, { id: "x1", ...entrada });
  if ("erro" in p || p.ferramenta === "enviar") throw new Error("pedido inválido");
  return preparar(socios, [{ colecao, id: "x1", dados: { id: "x1", ...dados } }] as Registro[], p);
};

describe("o que a IA pode mudar", () => {
  it("dinheiro, contrato, caso e documento ficam na tela, até para sócio", () => {
    for (const s of ["contratos_locacao", "cobrancas", "repasses", "boletos", "multas", "minutas", "despejos", "documentos", "dossies", "reservas", "vendas"]) {
      expect(mudar(s, { status: "x" })).toHaveProperty("tela");
      expect(lerPedidoEscrita("apagar", { secao: s, id: "x1" })).toHaveProperty("tela");
      expect(verEscrita(socios).mudar).not.toHaveProperty(s);
    }
    expect(mudar("fichas", { nome: "x" })).toHaveProperty("erro");
  });
  it("só campo previsto e valor do tipo certo", () => {
    for (const [s, c] of [
      ["chamados", { custo: 10 }],
      ["chamados", { status: "aprovado" }],
      ["marketing", { aprovado: "x" }],
      ["marketing", { status: "agendado" }],
      ["marketing", { data: "2026-02-30" }],
      ["agenda", { inicio: "25:00" }],
      ["captacao_venda", { valor: "10" }],
      ["captacao_venda", { valor: -1 }],
      ["captacao_venda", { "proprietario.doc": "1" }],
      ["captacao_venda", { constructor: "x" }],
      ["captacao_venda", {}],
    ] as const)
      expect(mudar(s, c)).toHaveProperty("erro");
    expect(mudar("captacao_venda", { valor: 10, "proprietario.tel": "1" })).not.toHaveProperty("erro");
  });
  it("texto mascarado ou cortado na leitura não volta por cima do original", () => {
    expect(mudar("pessoas", { obs: "CPF ***.456.789-**" })).toHaveProperty("erro");
    expect(mudar("pessoas", { obs: "início… (texto cortado)" })).toHaveProperty("erro");
  });
  it("muda o campo de dentro sem perder o resto", () => {
    const r = prep("mudar", { secao: "captacao_locacao", campos: { "proprietario.tel": "2" } }, { proprietario: { nome: "Dona", tel: "1", doc: "9" }, aluguel: 5 }, "funil");
    expect(r).toMatchObject({ op: { dados: { proprietario: { nome: "Dona", tel: "2", doc: "9" }, aluguel: 5 } } });
  });
  it("post aprovado e registro com arquivo ficam na tela", () => {
    expect(prep("mudar", { secao: "marketing", campos: { legenda: "y" } }, { aprovado: { em: "a", por: "b" } }, "posts")).toHaveProperty("erro");
    expect(prep("apagar", { secao: "captacao_venda" }, { fotos: ["f"] }, "captacoes")).toHaveProperty("erro");
    expect(prep("apagar", { secao: "captacao_venda" }, { fotos: [], anexos: { matricula: [{ chave: "a" }] } }, "captacoes")).toHaveProperty("erro");
    expect(prep("apagar", { secao: "captacao_venda" }, { fotos: [], anexos: {} }, "captacoes")).toHaveProperty("op");
  });
});
