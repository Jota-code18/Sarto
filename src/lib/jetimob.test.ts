import { describe, expect, it } from "vitest";
import { acharNoJetimob, lerCorretores, lerImoveis } from "./jetimob";

describe("webservice do JetImob", () => {
  it("lê só os campos que o painel usa", () => {
    const c = lerCorretores([
      { id: 7, nome: "Ana Lima", email: "Ana@Exemplo.com", telefone: "62 3333", telefone_whatsapp: "62 99999", creci: "123", cargo: "Corretora", biografia: "longa" },
      { nome: "sem id" },
      "lixo",
    ]);
    expect(c).toEqual([{ id: "7", nome: "Ana Lima", email: "ana@exemplo.com", tel: "62 99999", creci: "123", cargo: "Corretora" }]);
    expect(lerCorretores({ erro: "x" })).toEqual([]);
  });
  it("lê a página de imóveis e quantas páginas faltam", () => {
    const r = lerImoveis({
      total: 2,
      totalPages: 3,
      data: [
        {
          id_imovel: 10,
          codigo: "CA01",
          titulo_anuncio: "Casa",
          subtipo: "Casa térrea",
          endereco_bairro: "Jundiaí",
          endereco_cidade: "Anápolis",
          contrato: "Compra",
          valor_venda: "450000",
          valor_locacao: null,
          id_corretor: 7,
          endereco_logradouro: "Rua X",
        },
        { codigo: "sem id" },
      ],
    });
    expect(r.paginas).toBe(3);
    expect(r.imoveis).toEqual([
      { id: "10", codigo: "CA01", titulo: "Casa", tipo: "Casa térrea", bairro: "Jundiaí", cidade: "Anápolis", contrato: "Compra", venda: 450000, locacao: 0, corretorId: "7" },
    ]);
    expect(lerImoveis(null)).toEqual({ paginas: 1, imoveis: [] });
    expect(lerImoveis({ totalPages: 9999, data: [] }).paginas).toBe(50);
  });
  it("acha o corretor pelo id, pelo e-mail ou pelo nome", () => {
    const lista = lerCorretores([
      { id: 1, nome: "José  Antônio", email: "jose@x.com" },
      { id: 2, nome: "Maria", email: "" },
    ]);
    expect(acharNoJetimob({ jetimobId: "2", email: "", nome: "" }, lista)?.id).toBe("2");
    expect(acharNoJetimob({ email: " JOSE@x.com ", nome: "Outro" }, lista)?.id).toBe("1");
    expect(acharNoJetimob({ email: "", nome: "jose antonio" }, lista)?.id).toBe("1");
    expect(acharNoJetimob({ email: "", nome: "" }, lista)).toBeUndefined();
    expect(acharNoJetimob({ email: "", nome: "Maria" }, lista)?.id).toBe("2");
  });
});
