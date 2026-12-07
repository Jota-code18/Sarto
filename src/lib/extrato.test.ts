import { describe, expect, it } from "vitest";
import { categorizar } from "./extrato";

describe("extrato", () => {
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
