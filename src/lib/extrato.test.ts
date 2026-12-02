import { describe, expect, it } from "vitest";
import { categorizar, lerOfx } from "./extrato";

describe("extrato", () => {
  it("lê o OFX com tags sem fechar", () => {
    const t = "<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261110120000<TRNAMT>-321.45<FITID>abc<MEMO>PAG ENERGIA</STMTTRN><STMTTRN><DTPOSTED>20261111<TRNAMT>0</STMTTRN></OFX>";
    expect(lerOfx(t)).toEqual([{ data: "2026-11-10", descricao: "PAG ENERGIA", valor: -321.45, fitid: "abc" }]);
  });
  it("dá a primeira categoria com os nomes do financeiro", () => {
    expect(categorizar("PAG EQUATORIAL GOIAS")).toBe("Energia");
    expect(categorizar("Saneago fatura")).toBe("Água");
    expect(categorizar("Folha de pagamento")).toBe("RH e folha");
    expect(categorizar("TARIFA ASAAS BOLETO")).toBe("Tarifas Asaas");
    expect(categorizar("TIM CELULAR")).toBe("Contas fixas");
    // "das" e "iss" só como palavra: "Ferramentas" não vira imposto
    expect(categorizar("Pagamento Jetimob")).toBe("Ferramentas");
    expect(categorizar("Compra de cadeiras")).toBe("Outros");
    expect(categorizar("DAS Simples Nacional")).toBe("Impostos");
    expect(categorizar("Repasse aluguel proprietário")).toBe("Repasse a proprietário");
  });
});
