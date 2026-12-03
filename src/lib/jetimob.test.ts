import { describe, expect, it } from "vitest";
import { acharNoJetimob, completarComJetimob, corretoresParaTrazer, ehCorretor, imovelPorCodigo, lerCorretores, lerImoveis, mesmoCodigo, soNumeros } from "./jetimob";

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

describe("trazer os corretores do JetImob", () => {
  const j = (id: string, nome: string, cargo: string, email = "") => ({ id, nome, email, tel: "", creci: "", cargo });
  it("só quem vende: corretor, corretora, gerente de vendas ou sem cargo", () => {
    expect(ehCorretor("Corretor de imóveis")).toBe(true);
    expect(ehCorretor("Corretora de Imóveis")).toBe(true);
    expect(ehCorretor("Gerente de vendas")).toBe(true);
    expect(ehCorretor("")).toBe(true);
    expect(ehCorretor("  ")).toBe(true);
    expect(ehCorretor("Diretor geral")).toBe(false);
    expect(ehCorretor("Gerente de aluguéis")).toBe(false);
    expect(ehCorretor("Assistente de locação")).toBe(false);
    expect(ehCorretor("Auxiliar administrativo")).toBe(false);
  });
  it("não traz de novo quem já está no painel, pelo id, e-mail ou nome", () => {
    const lista = [
      j("1", "Ana Teste", "Corretora de imóveis", "ana@x.com"),
      j("2", "Bruno Teste", ""),
      j("3", "Caio Teste", "Corretor"),
      j("4", "Dora Teste", "Diretor geral"),
      j("5", "Eva Teste", "Corretora"),
    ];
    const painel = [
      { jetimobId: "1", email: "", nome: "" },
      { email: "", nome: "Bruno  Teste" },
      { email: "EVA@x.com", nome: "Outra" },
    ];
    lista[4].email = "eva@x.com";
    expect(corretoresParaTrazer(lista, painel).map((x) => x.id)).toEqual(["3"]);
    expect(corretoresParaTrazer(lista, []).map((x) => x.id)).toEqual(["1", "2", "3", "5"]);
  });
  it("telefone fica só com os números", () => {
    expect(soNumeros("(62) 9 9999-0000")).toBe("62999990000");
  });
});

describe("imóvel do JetImob pelo código", () => {
  const im = (codigo: string, extra = {}) => ({
    id: codigo,
    codigo,
    titulo: "",
    tipo: "Apartamento",
    bairro: "Jundiaí",
    cidade: "Anápolis",
    contrato: "Locação",
    venda: 0,
    locacao: 3500,
    corretorId: "",
    ...extra,
  });
  it("acha com o código escrito de outro jeito", () => {
    const l = [im("AP0123"), im("CA77")];
    expect(imovelPorCodigo(l, "ap-123")?.codigo).toBe("AP0123");
    expect(imovelPorCodigo(l, " CA 077 ")?.codigo).toBe("CA77");
    expect(imovelPorCodigo(l, "")).toBeUndefined();
    expect(imovelPorCodigo(l, "AP12")).toBeUndefined();
    expect(mesmoCodigo("1023")).toBe("1023");
    expect(mesmoCodigo("AP-0010")).toBe("AP10");
  });
  it("só preenche o que está vazio no card", () => {
    const vazio = { imovel: "", bairro: "", aluguel: 0, outro: 1 };
    expect(completarComJetimob(vazio, im("AP1", { titulo: "Apto no Jundiaí" }))).toEqual({ imovel: "Apto no Jundiaí", bairro: "Jundiaí", aluguel: 3500, outro: 1 });
    expect(completarComJetimob(vazio, im("AP1")).imovel).toBe("Apartamento, Jundiaí");
    expect(completarComJetimob({ imovel: "Casa X", bairro: "Centro", aluguel: 2000 }, im("AP1"))).toEqual({ imovel: "Casa X", bairro: "Centro", aluguel: 2000 });
  });
});
