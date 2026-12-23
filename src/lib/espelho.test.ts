import { describe, expect, it } from "vitest";
import {
  alcanceDosFiltros,
  andares,
  enderecoDaFonte,
  faltaNoEmpreendimento,
  FILTRO_VAZIO,
  filtrosAMais,
  lerSituacao,
  marcarSituacao,
  menorValor,
  novoEmpreendimento,
  opcoes,
  resumoDoEspelho,
  situacaoDa,
  situacaoDoTexto,
  tabelaDasAbas,
  temFiltro,
} from "./espelho";
import type { Empreendimento } from "./tipos";

// tabela inventada, no formato das incorporadoras: título, grupos de preço e cabeçalho
const ABA_TABELA = [
  ["Residencial Exemplo · Tabela de Vendas V3 · válida até 30/06/2027"],
  ["Unidade", "", "", "", "", "", "SEM VAGA", "", "", "COM VAGA (+ R$ 20.000)"],
  ["Nº", "Pavimento", "Tipologia", "Área privativa (m²)", "Varanda (m²)", "Vista", "Valor final", "Entrada 10%", "Opção 1 · 48x", "Valor final", "Entrada 10%", "Opção 1 · 48x"],
  ["101", "1", "Studio", "30.5", "8.25", "Rua", "200000", "20000", "1041.67", "220000", "22000", "1145.83"],
  ["102", "1", "Studio amplo", "40", "", "Avenida", "300000", "30000", "1562.5", "320000", "32000", "1666.67"],
  ["201.0", "2", "Studio", "30,5", "8,25", "Rua", "R$ 210.000", "21000", "1093.75", "230000", "23000", "1197.92"],
  ["101", "1", "Studio", "30.5", "8.25", "Rua", "999", "1", "1", "999", "1", "1"],
  ["", "", "", "", "", "", "", "", "", "", "", ""],
  ["Total", "", "", "", "", "", "", "", "", "", "", ""],
];
// outra aba com cara de tabela, mas com menos unidades: não é a escolhida
const ABA_RESERVAS = [
  ["Nº", "Cliente", "Unidade", "Valor final"],
  ["1", "Fulano de Tal", "101", "200000"],
];

const empreendimento = (x: Partial<Empreendimento> = {}): Empreendimento => {
  const r = tabelaDasAbas([ABA_TABELA], "tabela.xlsx", "2026-12-19T10:00:00.000Z");
  if ("erro" in r) throw new Error(r.erro);
  return { ...novoEmpreendimento("2026-12-19"), nome: "Residencial Exemplo", tabela: r.tabela, ...x };
};

describe("tabela de vendas do Excel", () => {
  it("lê unidades, blocos de preço, versão e título", () => {
    const r = tabelaDasAbas([ABA_RESERVAS, ABA_TABELA], "tabela.xlsx", "2026-12-19T10:00:00.000Z");
    if ("erro" in r) throw new Error(r.erro);
    const { tabela } = r;
    expect(tabela.versao).toBe("V3");
    expect(tabela.titulo).toContain("válida até 30/06/2027");
    expect(tabela.arquivo).toBe("tabela.xlsx");
    expect(tabela.blocos).toEqual([
      { nome: "Sem vaga", vaga: false, colunas: ["Valor final", "Entrada 10%", "Opção 1 · 48x"] },
      { nome: "Com vaga (+ R$ 20.000)", vaga: true, colunas: ["Valor final", "Entrada 10%", "Opção 1 · 48x"] },
    ]);
    expect(tabela.unidades.map((u) => u.n)).toEqual(["101", "102", "201"]);
    expect(tabela.unidades[0]).toEqual({
      n: "101",
      pavimento: 1,
      tipologia: "Studio",
      area: 30.5,
      varanda: 8.25,
      vista: "Rua",
      precos: [
        [200000, 20000, 1041.67],
        [220000, 22000, 1145.83],
      ],
    });
  });
  it("aceita número com vírgula e com R$, e a unidade escrita como 201.0", () => {
    const r = tabelaDasAbas([ABA_TABELA], "t.xlsx", "x");
    if ("erro" in r) throw new Error(r.erro);
    const u = r.tabela.unidades.find((x) => x.n === "201");
    expect(u).toMatchObject({ area: 30.5, varanda: 8.25, precos: [[210000, 21000, 1093.75], expect.any(Array)] });
  });
  it("a unidade repetida fica de fora, com aviso", () => {
    const r = tabelaDasAbas([ABA_TABELA], "t.xlsx", "x");
    if ("erro" in r) throw new Error(r.erro);
    expect(r.tabela.unidades.find((u) => u.n === "101")?.precos[0][0]).toBe(200000);
    expect(r.avisos).toEqual(["1 linha repetia uma unidade e ficou de fora."]);
  });
  it("sem coluna de andar, o andar vem do número da unidade", () => {
    const r = tabelaDasAbas(
      [
        [
          ["Unidade", "Preço"],
          ["2301", "500000"],
          ["904", "400000"],
        ],
      ],
      "t.xlsx",
      "x",
    );
    if ("erro" in r) throw new Error(r.erro);
    expect(r.tabela.unidades.map((u) => [u.n, u.pavimento])).toEqual([
      ["2301", 23],
      ["904", 9],
    ]);
    expect(r.tabela.blocos).toEqual([{ nome: "Valores", vaga: false, colunas: ["Preço"] }]);
    expect(r.tabela.versao).toBe("");
  });
  it("coluna que só começa com 'Valor' não abre bloco de preço", () => {
    const r = tabelaDasAbas(
      [
        [
          ["Nº", "Valor do condomínio", "Valor final"],
          ["101", "500", "300000"],
        ],
      ],
      "t.xlsx",
      "x",
    );
    if ("erro" in r) throw new Error(r.erro);
    expect(r.tabela.blocos.map((b) => b.colunas)).toEqual([["Valor final"]]);
  });
  it("arquivo sem número de unidade ou sem preço explica o que falta", () => {
    expect(tabelaDasAbas([[["Nome", "Telefone"]]], "t.xlsx", "x")).toEqual({
      erro: "Não achei a tabela no arquivo. Ela precisa de uma coluna com o número da unidade (Nº ou Unidade) e uma de preço (Valor final).",
    });
  });
  it("avisa quando há dois blocos e nenhum diz que é com vaga", () => {
    const r = tabelaDasAbas(
      [
        [
          ["Nº", "Valor final", "Valor final"],
          ["101", "300000", "320000"],
        ],
      ],
      "t.xlsx",
      "x",
    );
    if ("erro" in r) throw new Error(r.erro);
    expect(r.tabela.blocos.map((b) => b.nome)).toEqual(["Valores 1", "Valores 2"]);
    expect(r.avisos).toContain("Não achei qual bloco de preços é com vaga: confira os nomes dos blocos.");
  });
});

describe("situação ao vivo", () => {
  it("lê o formato do site: unidades por número e vagas ocupadas", () => {
    expect(lerSituacao({ unidades: { "101": "reservada", "102": "vendida", "2301": "bloqueada" }, vagas_ocupadas: ["001", 2] }, "agora")).toEqual({
      unidades: { "101": "reservada", "102": "vendida", "2301": "indisponivel" },
      vagasOcupadas: ["001", "2"],
      em: "agora",
    });
  });
  it("aceita unidades em lista", () => {
    expect(
      lerSituacao(
        {
          unidades: [
            { unidade: "101", situacao: "Reservado" },
            { numero: 102, status: "disponível" },
          ],
        },
        "x",
      )?.unidades,
    ).toEqual({
      "101": "reservada",
      "102": "livre",
    });
  });
  it("formato estranho devolve nada, para a tela não mostrar tudo livre", () => {
    expect(lerSituacao(null, "x")).toBeNull();
    expect(lerSituacao("ok", "x")).toBeNull();
    expect(lerSituacao({ itens: [] }, "x")).toBeNull();
  });
  it("número de unidade com caractere estranho é ignorado", () => {
    expect(lerSituacao({ unidades: { "<script>": "livre", "101": "reservada" } }, "x")?.unidades).toEqual({ "101": "reservada" });
  });
  it("texto desconhecido não vira livre", () => {
    expect(situacaoDoTexto("Livre")).toBe("livre");
    expect(situacaoDoTexto("DISPONÍVEL")).toBe("livre");
    expect(situacaoDoTexto("em análise")).toBe("indisponivel");
    expect(situacaoDoTexto(undefined)).toBe("indisponivel");
  });
  it("o servidor só lê endereço https público", () => {
    expect(enderecoDaFonte("https://incorporadora.example.com/vendas/situacao?emp=x")).toBe("https://incorporadora.example.com/vendas/situacao?emp=x");
    for (const ruim of [
      "http://incorporadora.example.com/x",
      "https://user:senha@incorporadora.example.com/x",
      "https://incorporadora.example.com:8443/x",
      "https://10.0.0.1/x",
      "https://[::1]/x",
      "https://localhost/x",
      "https://servidor.local/x",
      "https://metadata.internal/x",
      "https://intranet/x",
      "javascript:alert(1)",
      "",
      undefined,
    ])
      expect(enderecoDaFonte(ruim)).toBeNull();
  });
});

describe("espelho", () => {
  const aoVivo = { unidades: { "102": "reservada" as const }, vagasOcupadas: ["001", "002"], em: "x" };

  it("com endereço, vale o site; a unidade que ele não cita está livre", () => {
    const e = empreendimento({ fonteSituacao: "https://incorporadora.example.com/s", situacaoManual: { "101": "vendida" } });
    expect(situacaoDa(e, "102", aoVivo)).toBe("reservada");
    expect(situacaoDa(e, "101", aoVivo)).toBe("livre");
    expect(situacaoDa(e, "101", null)).toBe("sem-leitura");
  });
  it("sem endereço, vale a marcação à mão, que guarda só o que não está livre", () => {
    let e = empreendimento();
    e = marcarSituacao(e, "101", "reservada");
    e = marcarSituacao(e, "102", "vendida");
    e = marcarSituacao(e, "102", "livre");
    expect(e.situacaoManual).toEqual({ "101": "reservada" });
    expect(situacaoDa(e, "101", aoVivo)).toBe("reservada");
    expect(situacaoDa(e, "102", aoVivo)).toBe("livre");
  });
  it("resume a situação, o VGV pelo 1º bloco e as vagas livres", () => {
    const e = empreendimento({ fonteSituacao: "https://incorporadora.example.com/s", totalVagas: 10 });
    expect(resumoDoEspelho(e, aoVivo)).toEqual({
      total: 3,
      conta: { livre: 2, reservada: 1, vendida: 0, indisponivel: 0, "sem-leitura": 0 },
      vgv: 710000,
      vgvLivre: 410000,
      vagasOcupadas: 2,
      vagasLivres: 8,
    });
    expect(resumoDoEspelho(e, null).vagasOcupadas).toBeNull();
    expect(resumoDoEspelho({ ...e, totalVagas: undefined }, aoVivo).vagasLivres).toBeNull();
  });
  it("andares de cima para baixo, com filtros", () => {
    const e = empreendimento({ fonteSituacao: "https://incorporadora.example.com/s" });
    expect(andares(e, aoVivo, FILTRO_VAZIO).map((a) => [a.pavimento, a.unidades.map((u) => u.n)])).toEqual([
      [2, ["201"]],
      [1, ["101", "102"]],
    ]);
    const so = (f: Partial<typeof FILTRO_VAZIO>) =>
      andares(e, aoVivo, { ...FILTRO_VAZIO, ...f })
        .flatMap((a) => a.unidades)
        .map((u) => u.n);
    expect(so({ situacao: "livre" })).toEqual(["201", "101"]);
    expect(so({ situacao: "reservada" })).toEqual(["102"]);
    expect(so({ tipologia: "Studio amplo" })).toEqual(["102"]);
    expect(so({ vista: "Rua", valorAte: 205000 })).toEqual(["101"]);
    expect(opcoes(e, "tipologia")).toEqual(["Studio", "Studio amplo"]);
    expect(opcoes(e, "vista")).toEqual(["Avenida", "Rua"]);
  });
  describe("faixas do filtro", () => {
    const u = (n: string, pavimento: number, area: number, varanda: number, precos: number[][]) => ({ n, pavimento, tipologia: "Studio", area, varanda, vista: "Rua", precos });
    const e = empreendimento({
      tabela: {
        versao: "V1",
        titulo: "",
        arquivo: "",
        importadaEm: "x",
        blocos: [
          { nome: "Sem vaga", vaga: false, colunas: ["Valor final", "Parcela"] },
          { nome: "Com vaga", vaga: true, colunas: ["Valor final", "Parcela"] },
        ],
        unidades: [
          u("1", 0, 30, 0, [[100, 10], [150]]),
          u("2", 1, 30.77, 5, [
            [200, 20],
            [250, 25],
          ]),
          u("3", 2, 45, 0, [
            [300, 30],
            [350, 35],
          ]),
          u("4", 3, 0, 8, [[], []]),
        ],
      },
    });
    const so = (f: Partial<typeof FILTRO_VAZIO>) =>
      andares(e, null, { ...FILTRO_VAZIO, ...f })
        .flatMap((a) => a.unidades)
        .map((x) => x.n);
    it("vista separa as unidades, e no andar a 9 vem antes da 10", () => {
      const tabela = e.tabela && {
        ...e.tabela,
        unidades: [
          { ...u("110", 1, 30, 0, [[1]]), vista: "Praça" },
          { ...u("19", 1, 30, 0, [[1]]), vista: "Praça" },
          { ...u("201", 2, 30, 0, [[1]]), vista: "" },
          u("18", 1, 30, 0, [[1]]),
          u("001", 0, 30, 0, [[1]]),
        ],
      };
      const x = { ...e, tabela };
      const lista = (f: Partial<typeof FILTRO_VAZIO>) => andares(x, null, { ...FILTRO_VAZIO, ...f }).map((a) => [a.pavimento, ...a.unidades.map((v) => v.n)]);
      expect(lista({ vista: "Praça" })).toEqual([[1, "19", "110"]]);
      expect(lista({})).toEqual([
        [2, "201"],
        [1, "18", "19", "110"],
        [0, "001"],
      ]);
      expect(opcoes(x, "vista")).toEqual(["Praça", "Rua"]);
      expect(alcanceDosFiltros(x).andares).toEqual([0, 1, 2]);
    });
    it("metragem: limites incluídos, só um lado, e unidade sem área na tabela fica fora", () => {
      expect(so({})).toEqual(["4", "3", "2", "1"]);
      expect(so({ areaDe: 30.77 })).toEqual(["3", "2"]);
      expect(so({ areaAte: 30 })).toEqual(["1"]);
      expect(so({ areaDe: 30, areaAte: 45 })).toEqual(["3", "2", "1"]);
      // os dois trocados querem dizer a mesma faixa
      expect(so({ areaDe: 40, areaAte: 30 })).toEqual(["2", "1"]);
    });
    it("andar: o térreo é um andar como os outros", () => {
      expect(so({ andarAte: 0 })).toEqual(["1"]);
      expect(so({ andarDe: 0, andarAte: 1 })).toEqual(["2", "1"]);
      expect(so({ andarDe: 2 })).toEqual(["4", "3"]);
      expect(so({ andarDe: 1, andarAte: 0 })).toEqual(["2", "1"]);
    });
    it("varanda, com ou sem", () => {
      expect(so({ varanda: "com" })).toEqual(["4", "2"]);
      expect(so({ varanda: "sem" })).toEqual(["3", "1"]);
    });
    it("valor: o bloco e a coluna escolhidos é que contam, e quem não tem o valor fica fora", () => {
      expect(so({ valorDe: 200 })).toEqual(["3", "2"]);
      expect(so({ valorAte: 200 })).toEqual(["2", "1"]);
      expect(so({ bloco: 1, valorAte: 250 })).toEqual(["2", "1"]);
      expect(so({ coluna: 1, valorDe: 20, valorAte: 25 })).toEqual(["2"]);
      expect(so({ bloco: 1, coluna: 1, valorAte: 30 })).toEqual(["2"]);
      expect(so({ bloco: 7, valorAte: 30 })).toEqual([]);
    });
    it("menor valor das unidades mostradas, na coluna do filtro", () => {
      const us = e.tabela?.unidades ?? [];
      expect(menorValor([...us].reverse(), FILTRO_VAZIO)).toBe(100);
      expect(menorValor(us, { ...FILTRO_VAZIO, bloco: 1, coluna: 1 })).toBe(25);
      expect(menorValor([], FILTRO_VAZIO)).toBe(0);
      expect(menorValor([us[3]], FILTRO_VAZIO)).toBe(0);
    });
    it("alcance: andares em ordem, menor e maior área e se há varanda para separar", () => {
      expect(alcanceDosFiltros(e)).toEqual({ andares: [0, 1, 2, 3], areaMin: 30, areaMax: 45, varanda: true });
      expect(alcanceDosFiltros({ ...e, tabela: undefined })).toEqual({ andares: [], areaMin: 0, areaMax: 0, varanda: false });
      const tabela = e.tabela;
      if (!tabela) throw new Error("sem tabela");
      expect(alcanceDosFiltros({ ...e, tabela: { ...tabela, unidades: tabela.unidades.filter((x) => x.varanda > 0) } }).varanda).toBe(false);
      expect(alcanceDosFiltros({ ...e, tabela: { ...tabela, unidades: tabela.unidades.filter((x) => !x.varanda) } }).varanda).toBe(false);
    });
    it("sabe se há filtro em uso e quantos estão guardados em Mais filtros", () => {
      expect(temFiltro(FILTRO_VAZIO)).toBe(false);
      expect(temFiltro({ ...FILTRO_VAZIO })).toBe(false);
      expect(temFiltro({ ...FILTRO_VAZIO, andarDe: 0 })).toBe(true);
      expect(filtrosAMais({ ...FILTRO_VAZIO, tipologia: "Studio", areaDe: 30, situacao: "livre", valorAte: 9 })).toBe(0);
      expect(filtrosAMais({ ...FILTRO_VAZIO, andarDe: 0, andarAte: 3, situacao: "vendida" })).toBe(2);
      expect(filtrosAMais({ ...FILTRO_VAZIO, andarAte: 0, varanda: "com", bloco: 1, coluna: 1, valorDe: 5 })).toBe(4);
    });
  });
  it("o cadastro pede nome e endereço https", () => {
    const e = novoEmpreendimento("2026-12-19");
    expect(faltaNoEmpreendimento(e)).toBe("Escreva o nome do empreendimento.");
    expect(faltaNoEmpreendimento({ ...e, nome: "X", fonteSituacao: "http://x.example.com" })).toBe("O endereço da situação precisa começar com https:// e ser de um site público.");
    expect(faltaNoEmpreendimento({ ...e, nome: "X", fonteTour: "https://localhost/tour.json" })).toMatch(/tour/);
    expect(faltaNoEmpreendimento({ ...e, nome: "X", fonteTour: "https://x.example.com/tour.json" })).toBeNull();
    expect(faltaNoEmpreendimento({ ...e, nome: "X", descontos: { vista: 80 } })).toMatch(/entre 0% e 50%/);
    expect(faltaNoEmpreendimento({ ...e, nome: "X", totalVagas: 2.5 })).toBe("O total de vagas precisa ser um número inteiro.");
    expect(faltaNoEmpreendimento({ ...e, nome: "X", fonteSituacao: "https://x.example.com/s", totalVagas: 10 })).toBeNull();
  });
});

describe("tamanho do cadastro", () => {
  it("tabela que passa do limite de gravação é recusada", async () => {
    const { grandeDemais } = await import("./espelho");
    const e = empreendimento();
    const tabela = e.tabela;
    if (!tabela) throw new Error("sem tabela");
    expect(grandeDemais(e)).toBe(false);
    const enorme = Array.from({ length: 3000 }, (_, i) => ({ ...tabela.unidades[0], n: String(1000 + i) }));
    expect(grandeDemais({ ...e, tabela: { ...tabela, unidades: enorme } })).toBe(true);
  });
});
