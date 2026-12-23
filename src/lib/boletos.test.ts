import { describe, expect, it } from "vitest";
import { boletoAberto, boletoDesatualizado, corpoDoBoleto, faltaParaBoleto, lerLiquidacao, recusaDoBoleto, valoresDoBoleto } from "./boletos";
import type { Boleto, Cobranca, Contrato } from "./tipos";

const contrato = (p: Partial<Contrato> = {}) =>
  ({
    id: "k",
    imovel: "Ap 101, Edifício de Teste",
    endereco: "Rua de Teste, 100, Quadra 2, Lote 3, Bloco B, Apartamento 101",
    bairro: "Centro",
    cep: "75000-000",
    cidade: "Anápolis",
    uf: "go",
    inquilino: { nome: "Inquilino de Teste", doc: "529.982.247-25", tel: "", email: "inq@exemplo.com" },
    proprietario: { nome: "Dono", doc: "", tel: "", email: "" },
    multaPct: 10,
    jurosMes: 1,
    ...p,
  }) as Contrato;
const cob = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c",
  contratoId: "k",
  comp: "2026-05",
  vencimento: "2026-05-10",
  aluguel: 2000,
  encargos: 100,
  extra: 0,
  extraMotivo: "",
  avisos: [],
  ...p,
});
const boleto = (p: Partial<Boleto> = {}) =>
  ({ id: "b", cobrancaId: "c", situacao: "aberto", valor: 2100, valorFatura: 2100, vencimento: "2026-05-10", multaPct: 10, jurosMes: 1, em: "1", ...p }) as Boleto;

describe("quando a fatura pode ganhar boleto", () => {
  it("o banco exige documento e endereço de quem paga", () => {
    expect(faltaParaBoleto(contrato())).toEqual([]);
    expect(faltaParaBoleto(contrato({ cep: "", uf: "", inquilino: { nome: "X", doc: "123", tel: "", email: "" } }))).toEqual(["CPF ou CNPJ do inquilino", "CEP", "UF"]);
  });
  it("paga, cancelada, sem valor ou de intermediação não emite", () => {
    expect(recusaDoBoleto(cob(), contrato())).toBeNull();
    expect(recusaDoBoleto(cob({ pagoEm: "2026-05-09" }), contrato())).toMatch(/já está paga/);
    expect(recusaDoBoleto(cob({ cancelada: { em: "", por: "", motivo: "" } }), contrato())).toMatch(/cancelada/);
    expect(recusaDoBoleto(cob({ aluguel: 0, encargos: 0 }), contrato())).toMatch(/não tem valor/);
    expect(recusaDoBoleto(cob(), contrato({ modalidade: "intermediacao" }))).toMatch(/intermediação/);
    expect(recusaDoBoleto(cob(), contrato({ cep: "" }))).toBe("Falta no contrato: CEP");
  });
});

describe("o que vai para o Sicoob", () => {
  it("em dia: valor da fatura, com a multa e os juros do contrato depois do vencimento", () => {
    const v = valoresDoBoleto(cob(), contrato(), "2026-05-01");
    expect(v).toEqual({ valor: 2100, vencimento: "2026-05-10", multaPct: 10, jurosMes: 1 });
    const c = corpoDoBoleto(cob(), contrato(), v, "abc", { numeroCliente: 7, conta: 99 }, "2026-05-01");
    expect(c).toMatchObject({
      numeroCliente: 7,
      numeroContaCorrente: 99,
      valor: 2100,
      dataVencimento: "2026-05-10",
      dataLimitePagamento: "2026-07-09",
      tipoMulta: 2,
      valorMulta: 10,
      dataMulta: "2026-05-11",
      tipoJurosMora: 2,
      valorJurosMora: 1,
      codigoCadastrarPIX: 1,
      codigoNegativacao: 3,
      codigoProtesto: 3,
    });
    expect(c.pagador).toMatchObject({ numeroCpfCnpj: "52998224725", cep: "75000000", uf: "GO", email: "inq@exemplo.com" });
    expect(c.pagador.endereco.length).toBeLessThanOrEqual(40);
  });
  it("em atraso: o total de hoje já traz a multa, que não é cobrada de novo", () => {
    const v = valoresDoBoleto(cob(), contrato(), "2026-05-25");
    // 2.100 + 210 de multa + 15 dias de juros (10,50)
    expect(v).toEqual({ valor: 2320.5, vencimento: "2026-05-25", multaPct: 0, jurosMes: 1 });
    expect(corpoDoBoleto(cob(), contrato({ jurosMes: 0 }), { ...v, jurosMes: 0 }, "a", { numeroCliente: 1, conta: 1 })).toMatchObject({ tipoMulta: 0, tipoJurosMora: 3 });
  });
  it("a fatura mudou de valor: o boleto aberto está desatualizado", () => {
    expect(boletoDesatualizado(boleto(), cob())).toBe(false);
    expect(boletoDesatualizado(boleto(), cob({ extra: 50 }))).toBe(true);
    expect(boletoDesatualizado(boleto({ situacao: "baixado" }), cob({ extra: 50 }))).toBe(false);
    expect(boletoAberto([boleto({ id: "a", situacao: "baixado", em: "2" }), boleto()], "c")?.id).toBe("b");
  });
});

describe("o boleto foi pago?", () => {
  it("só a situação Liquidado conta; o valor e o dia vêm do histórico do banco", () => {
    expect(lerLiquidacao({ situacaoBoleto: "Em Aberto", listaHistorico: [{ descricaoHistorico: "Liquidação de R$ 1,00" }] }, boleto())).toBeNull();
    expect(
      lerLiquidacao(
        {
          situacaoBoleto: "Liquidado",
          listaHistorico: [
            { dataHistorico: "2026-05-01", descricaoHistorico: "Entrada" },
            { dataHistorico: "2026-05-08T00:00:00-03:00", descricaoHistorico: "Liquidação: R$ 2.100,00" },
          ],
        },
        boleto(),
      ),
    ).toEqual({ pagoEm: "2026-05-08", valorPago: 2100, calculado: false });
  });
  it("sem o valor no histórico, calcula pelo boleto e avisa", () => {
    expect(lerLiquidacao({ situacaoBoleto: "LIQUIDADO", listaHistorico: [{ dataHistorico: "2026-05-25", descricaoHistorico: "Liquidação" }] }, boleto())).toEqual({
      pagoEm: "2026-05-25",
      valorPago: 2320.5,
      calculado: true,
    });
    expect(lerLiquidacao({ situacaoBoleto: "Liquidado" }, boleto(), "2026-05-10")).toEqual({ pagoEm: "2026-05-10", valorPago: 2100, calculado: true });
  });
});
