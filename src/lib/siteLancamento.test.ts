import { describe, expect, it } from "vitest";
import { condicoesDaReserva } from "./contratoReserva";
import { mensagemDaUnidade } from "./mensagemUnidade";
import { opcoesDaTabela } from "./reservas";
import {
  comOSite,
  descontosDoSite,
  enderecoDaPlanta,
  enderecoDaTabela,
  enderecoNoSite,
  lerSite,
  lugarDaUnidade,
  novidadesDoSite,
  paginaDoTour,
  type SiteDoLancamento,
  tabelaDoSite,
  vagasLivres,
  variacaoMedia,
} from "./siteLancamento";
import { EM, FONTE, tabelaDoTour, tour, unidade } from "./siteLancamento.fixture";
import type { Empreendimento, TabelaVendas } from "./tipos";

const site = (t: unknown = tour(), tabela: unknown = tabelaDoTour()) => lerSite(t, tabela, FONTE, EM) as SiteDoLancamento;
const lida = (x: unknown = tabelaDoTour(), nota = "Versão 4") => tabelaDoSite(x, nota, EM) as TabelaVendas;
const erro = (x: unknown) => (tabelaDoSite(x, "", EM) as { erro?: string }).erro;
const emp = (x: Partial<Empreendimento> = {}): Empreendimento => ({ id: "e1", nome: "Torre Teste", incorporadora: "Construtora Teste", obs: "", criadoEm: "2026-12-01", ...x });

describe("endereços do tour", () => {
  it("a tabela e a planta só valem no mesmo site do tour", () => {
    expect(enderecoDaTabela(tour(), FONTE)).toBe("https://torre.example.com/visita/tours/torre/uploads/tabela.json");
    expect(enderecoDaPlanta(tour(), FONTE, 2)).toBe("https://torre.example.com/visita/tours/torre/plantas/tipo.webp");
    expect(enderecoDaPlanta(tour(), FONTE, 9)).toBeNull();
    expect(enderecoDaTabela({}, FONTE)).toBeNull();
    for (const src of ["https://outra.example.com/t.json", "//outra.example.com/t.json", "http://torre.example.com/t.json", "javascript:alert(1)", "", " ", 7, null, "https://"])
      expect(enderecoNoSite(src, FONTE)).toBeNull();
    expect(enderecoNoSite("a.json", "sem endereço")).toBeNull();
  });
  it("a página do tour sai do endereço do arquivo; em outro formato, não tem link", () => {
    expect(paginaDoTour(FONTE)).toBe("https://torre.example.com/visita/?tour=torre");
    expect(paginaDoTour("https://torre.example.com/dados.json")).toBeNull();
    expect(paginaDoTour(`${FONTE}?x=1`)).toBeNull();
  });
});

describe("tabela do site", () => {
  it("sai no mesmo formato da planilha, com os nomes de coluna que a reserva e o contrato leem", () => {
    const t = lida();
    expect(t).toMatchObject({ versao: "V4", titulo: "Versão 4", importadaEm: EM });
    expect(t.blocos).toEqual([
      { nome: "Sem vaga", vaga: false, colunas: t.blocos[0].colunas },
      { nome: "Com vaga (+ R$ 20.000)", vaga: true, colunas: t.blocos[0].colunas },
    ]);
    expect(t.blocos[0].colunas).toEqual([
      "Valor final",
      "Entrada 10%",
      "Opção 1 · 36x",
      "Opção 2 · 36x",
      "Opção 2 · 6 balões",
      "Saldo 60% entrega",
      "Opção 3 · 1 a 36",
      "Opção 3 · 37 a 60",
    ]);
    expect(opcoesDaTabela(t)).toEqual(["Opção 1", "Opção 2", "Opção 3"]);
    expect(t.unidades.map((u) => [u.n, u.pavimento, u.tipologia, u.area, u.varanda, u.vista])).toEqual([
      ["101", 1, "Studio", 30.5, 8.25, "Rua das Flores"],
      ["102", 1, "Loft", 42, 0, "Praça"],
      ["201", 2, "Studio", 30.5, 0, "Rua das Flores"],
    ]);
  });
  it("o bloco com vaga é calculado com as condições publicadas, inclusive as parcelas com juros", () => {
    const [u] = lida().unidades;
    expect(u.precos[0]).toEqual([200000, 20000, 1667, 1111, 3333, 120000, 3000, 3389]);
    expect(u.precos[1]).toEqual([220000, 22000, 1833, 1222, 3667, 132000, 3300, 3728]);
    // a mesma leitura do contrato fecha com o preço
    const r = { colunas: lida().blocos[0].colunas, valores: u.precos[0], opcao: "Opção 1" };
    expect(condicoesDaReserva(r).replace(/\s/g, " ")).toBe(
      "36 parcelas mensais, sendo as 35 primeiras de R$ 1.666,00 e a última de R$ 1.690,00; e saldo de R$ 120.000,00 na entrega das chaves",
    );
  });
  it("valor que não fecha com as condições é recusado: a tabela não entra errada", () => {
    const t = tabelaDoTour();
    t.floors[1].units[0].op1 = "R$ 1.752";
    expect(erro(t)).toMatch(/unidade 201 não fecham/);
    // R$ 1 de diferença é arredondamento
    t.floors[1].units[0].op1 = "R$ 1.751";
    expect(erro(t)).toBeUndefined();
  });
  it("forma desconhecida é recusada, sem adivinhar", () => {
    const com = (muda: (t: ReturnType<typeof tabelaDoTour>) => void) => {
      const t = tabelaDoTour();
      muda(t);
      return erro(t);
    };
    const NAO_LI = /Não reconheci a tabela/;
    for (const x of [null, [], "texto", {}, { floors: [] }]) expect(erro(x)).toMatch(NAO_LI);
    expect(com((t) => Object.assign(t.flow.parts as object, { op4: [50, 10] }))).toMatch(NAO_LI);
    expect(com((t) => Object.assign(t.flow.parts as object, { op1: [0, 36] }))).toMatch(NAO_LI);
    expect(com((t) => Object.assign(t.flow.parts as object, { op1: [30, 0] }))).toMatch(NAO_LI);
    expect(com((t) => Object.assign(t.flow.parts as object, { op3b: { price: [90, 60, 60, 1] } }))).toMatch(NAO_LI);
    expect(com((t) => Object.assign(t.flow.parts as object, { op3b: { price: [90, 60, 36, 0] } }))).toMatch(NAO_LI);
    expect(com((t) => t.floors.splice(0))).toMatch(NAO_LI);
    expect(com((t) => t.floors[1].units.push(unidade("101", "Studio", "30", "", "rua", 200000)))).toMatch(NAO_LI);
    expect(com((t) => t.floors[1].units.push({ ...unidade("202", "Studio", "30", "", "rua", 200000), final: "consulte" }))).toMatch(NAO_LI);
    expect(com((t) => t.floors[1].units.push(unidade("<b>", "Studio", "30", "", "rua", 200000)))).toMatch(NAO_LI);
  });
  it("sem vaga à parte e sem juros, fica um bloco só e a opção 3 inteira", () => {
    const t = tabelaDoTour();
    const { op3b: _, ...partes } = t.flow.parts as Record<string, unknown>;
    const x = lida({ ...t, versions: undefined, flow: { parts: partes } }, "Tabela de dezembro");
    expect(x.versao).toBe("");
    expect(x.blocos.map((b) => [b.nome, b.vaga])).toEqual([["Valores", false]]);
    expect(x.blocos[0].colunas.at(-1)).toBe("Opção 3 · 60x");
    expect(x.unidades[0].precos).toHaveLength(1);
  });
  it("vista sem legenda fica como veio", () => {
    expect(lida({ ...tabelaDoTour(), legend: undefined }).unidades[0].vista).toBe("rua");
  });
});

describe("condições, vagas e plantas", () => {
  it("lê os descontos pelos cartões da página de vendas", () => {
    expect(descontosDoSite(tour())).toEqual({ vista: 10, parcelas: 6.5, vezes: 10, semCorrecao: true, fluxo: 3, parte: 40 });
    // site que publica planos, mas nenhum com desconto: não há desconto; site sem planos: não se sabe
    expect(descontosDoSite({ salesPage: { plans: [{ cards: [{ tag: "Opção 1", big: "36", bigUnit: "mensais" }] }] } })).toEqual({});
    expect(descontosDoSite({})).toBeNull();
    const um = (c: object) => descontosDoSite({ salesPage: { plans: [{ cards: [c] }] } });
    expect(um({ tag: "À vista", big: "10%", bigUnit: "de entrada" })).toEqual({});
    expect(um({ tag: "Promoção", big: "10%", bigUnit: "de desconto" })).toEqual({});
    // só vale o cartão que diz exatamente a condição e o percentual
    for (const tag of ["Entrada à vista", "À vista com permuta"]) expect(um({ tag, big: "10%", bigUnit: "de desconto" })).toEqual({});
    for (const big of ["até 10%", "10% ou mais", "10"]) expect(um({ tag: "À vista", big, bigUnit: "de desconto" })).toEqual({});
    expect(um({ tag: "À vista", big: "10,25%", bigUnit: "de desconto", lines: ["Tudo no ato"] })).toEqual({ vista: 10.25 });
    expect(um({ tag: "Em 5x", big: "4%", bigUnit: "de desconto", lines: ["Mensais", "Sem correção"] })).toEqual({ parcelas: 4, vezes: 5, semCorrecao: true });
    expect(um({ tag: "Em 5x", big: "4 %", bigUnit: "de desconto", lines: ["Corrigidas"] })).toEqual({ parcelas: 4, vezes: 5, semCorrecao: false });
  });
  it("só as vagas privativas entram, com o andar e o lugar", () => {
    const s = site();
    expect(s.vagas).toEqual([
      { n: "010", lugar: "Garagem 1", planta: 0, x: 50, y: 20 },
      { n: "002", lugar: "Garagem 1", planta: 0, x: 10, y: 20 },
    ]);
    // a planta sem unidade nem vaga não serve para marcar lugar
    expect(s.plantas.map((p) => [p.i, p.nome])).toEqual([
      [0, "Garagem 1"],
      [2, "Andar tipo"],
    ]);
  });
  it("lugar fora da imagem ou sem número fica de fora", () => {
    const t = tour();
    Object.assign(t.plans.tabs[0], {
      parking: [
        { label: "1", kind: "est", x: 101, y: 2 },
        { label: "2", kind: "est", x: 3 },
        { label: "3", kind: "est", x: 0, y: 100 },
      ],
    });
    Object.assign(t.plans.tabs[2], {
      units: [
        { f: 1, x: -1, y: 2 },
        { f: "2", x: 1, y: 1 },
      ],
    });
    const s = site(t);
    expect(s.vagas.map((v) => v.n)).toEqual(["3"]);
    expect(s.plantas.map((p) => p.i)).toEqual([0]);
  });
  it("acha a unidade na planta do andar dela pelo final", () => {
    const { plantas } = site();
    expect(lugarDaUnidade(plantas, { n: "202", pavimento: 2 })).toMatchObject({ planta: { i: 2 }, x: 75, y: 60 });
    expect(lugarDaUnidade(plantas, { n: "203", pavimento: 2 })).toBeNull();
    expect(lugarDaUnidade(plantas, { n: "301", pavimento: 3 })).toBeNull();
    expect(lugarDaUnidade(plantas, { n: "Loja", pavimento: 1 })).toBeNull();
  });
  it("lista só as vagas livres, em ordem, e mantém a da própria reserva", () => {
    const { vagas } = site();
    expect(vagasLivres(vagas, [], "").map((v) => v.n)).toEqual(["002", "010"]);
    expect(vagasLivres(vagas, ["2"], "").map((v) => v.n)).toEqual(["010"]);
    expect(vagasLivres(vagas, ["002", "10"], "2").map((v) => v.n)).toEqual(["002"]);
  });
  it("o resto do tour: correção, aviso, mapa e links; tour vazio não vale", () => {
    expect(site()).toMatchObject({
      correcao: "Correção mensal pelo INCC até a entrega.",
      notas: { "Opção 3": "Parcelas 1 a 36 corrigidas pelo INCC", "Em 10 parcelas": "Sem correção do INCC" },
      aviso: "Empreendimento de teste sem registro.",
      mapa: "https://www.google.com/maps?q=-10.5,-48.25",
      tour: "https://torre.example.com/visita/?tour=torre",
    });
    expect(site({ ...tour(), legal: { text: "Só o longo." }, location: { lat: 91, lng: 0 } })).toMatchObject({ aviso: "Só o longo.", mapa: null });
    for (const x of [null, {}, [], "x"]) expect(lerSite(x, tabelaDoTour(), FONTE, EM)).toBeNull();
  });
  it("sem tabela no tour não há erro; com tabela que não dá para ler, diz o motivo", () => {
    expect(lerSite(tour(), undefined, FONTE, EM)).toMatchObject({ tabela: null });
    expect(lerSite(tour(), undefined, FONTE, EM)).not.toHaveProperty("erroTabela");
    expect(site(tour(), {})).toMatchObject({ tabela: null, erroTabela: expect.stringMatching(/Não reconheci/) });
  });
});

describe("o que mudou no site", () => {
  const e = () => emp({ tabela: lida(), descontos: descontosDoSite(tour()) ?? undefined });
  it("tudo igual não avisa, mesmo lido em outro dia", () => {
    expect(novidadesDoSite(e(), { ...site(), tabela: { ...lida(), importadaEm: "2027-01-01T00:00:00.000Z", titulo: "outro", arquivo: "x" } })).toBeNull();
    expect(novidadesDoSite(e(), { tabela: null, descontos: null })).toBeNull();
  });
  it("aponta versão, preço, unidade que entra e que sai e outro dado", () => {
    const t = tabelaDoTour();
    t.floors[0].units[0] = unidade("101", "Studio", "30,50", "8,25", "rua", 206000);
    t.floors[0].units[1] = unidade("102", "Loft", "43", "", "praca", 300000);
    t.floors[1].units[0] = unidade("202", "Studio", "30,50", "", "rua", 210000);
    const x = novidadesDoSite(e(), { ...site(), tabela: lida(t, "Versão 5") });
    expect(x).toEqual({
      versao: { antes: "V4", depois: "V5" },
      precos: [{ n: "101", antes: 200000, depois: 206000 }],
      outras: ["102"],
      entram: ["202"],
      saem: ["201"],
      descontos: false,
      primeira: false,
    });
    expect(variacaoMedia(x?.precos ?? [])).toBeCloseTo(3);
    expect(variacaoMedia([])).toBe(0);
  });
  it("condição de pagamento nova com o mesmo preço também conta", () => {
    const t = lida();
    t.blocos = t.blocos.map((b) => ({ ...b, colunas: b.colunas.map((c) => c.replace("36x", "40x")) }));
    expect(novidadesDoSite(e(), { ...site(), tabela: t })?.outras).toEqual(["101", "102", "201"]);
  });
  it("desconto diferente avisa; site que não publica condições, não", () => {
    expect(novidadesDoSite({ ...e(), descontos: undefined }, site())).toMatchObject({ descontos: true, precos: [] });
    expect(novidadesDoSite({ ...e(), descontos: { vista: 5 } }, { tabela: null, descontos: {} })).toMatchObject({ descontos: true });
    expect(novidadesDoSite({ ...e(), descontos: { vista: 5 } }, { ...site(), descontos: null })).toBeNull();
  });
  it("sem tabela no painel, é a primeira", () => {
    expect(novidadesDoSite(emp(), site())).toMatchObject({ primeira: true, precos: [], entram: [] });
  });
  it("atualizar troca só o que o site tem e sai da tabela montada no painel", () => {
    const base = emp({ planta: {} as Empreendimento["planta"], descontos: { vista: 5 }, obs: "fica" });
    expect(comOSite(base, site())).toMatchObject({ tabela: { versao: "V4" }, planta: undefined, descontos: { vista: 10 }, totalVagas: 2, obs: "fica" });
    expect(comOSite({ ...base, totalVagas: 9 }, { tabela: null, descontos: null, vagas: [] })).toMatchObject({ planta: {}, descontos: { vista: 5 }, totalVagas: 9 });
    expect(comOSite(base, { tabela: null, descontos: {}, vagas: [] })).toMatchObject({ descontos: {}, totalVagas: undefined });
  });
});

describe("mensagem para o cliente", () => {
  const e = emp({ tabela: lida(), descontos: { vista: 10, parcelas: 6, vezes: 10, semCorrecao: true, fluxo: 3, parte: 40 } });
  const msg = (opcao: string, vaga = false, x: Partial<Empreendimento> = {}) => mensagemDaUnidade({ ...e, ...x }, "101", { vaga, opcao, site: site() });
  it("diz a unidade, o preço, como se paga, a correção e os links", () => {
    expect(msg("Opção 1", true)).toBe(
      [
        "*Torre Teste*, unidade 101\nStudio, 30,50 m² + varanda de 8,25 m², 1º andar, vista: Rua das Flores",
        "Valor com vaga de garagem: R$ 220.000\nOpção 1: entrada de R$ 22.000; 36 parcelas mensais, sendo as 35 primeiras de R$ 1.833,00 e a última de R$ 1.845,00; e saldo de R$ 132.000,00 na entrega das chaves.\nCorreção mensal pelo INCC até a entrega.",
        "Fotos, plantas e tour 360°: https://torre.example.com/visita/?tour=torre\nLocalização: https://www.google.com/maps?q=-10.5,-48.25",
        "Valores da tabela V4, sujeitos a disponibilidade e a mudança sem aviso.\nEmpreendimento de teste sem registro.",
      ].join("\n\n"),
    );
    expect(msg("Opção 3")).toContain("Parcelas 1 a 36 corrigidas pelo INCC");
  });
  it("na condição com desconto, mostra o preço de antes e o de agora", () => {
    expect(msg("À vista")).toContain("Valor: de R$ 200.000 por R$ 180.000 (10% de desconto)\nPagamento integral, à vista.\n\n");
    const parcelado = msg("Em 10 parcelas");
    expect(parcelado).toContain("por R$ 188.000 (6% de desconto)\nEm 10 parcelas: 10 parcelas mensais de R$ 18.800,00, sem correção do INCC.\n\n");
    expect(msg("Fluxo de 40% à vista")).toContain("Fluxo de 40% à vista: R$ 77.600,00 à vista (40% do preço); e saldo de R$ 116.400,00 na entrega das chaves.\nCorreção mensal");
  });
  it("só o valor, sem site e sem unidade", () => {
    const x = mensagemDaUnidade(e, "101", { vaga: false, opcao: "" });
    expect(x).toContain("Valor: R$ 200.000\n\nValores da tabela V4");
    expect(x).toMatch(/sem registro de incorporação\. Mensagem informativa, não é oferta de venda\.$/);
    expect(msg("", false, { registradoEm: "2026-12-10" })).toMatch(/mudança sem aviso\.$/);
    expect(mensagemDaUnidade(e, "999", { vaga: false, opcao: "" })).toBe("");
    expect(mensagemDaUnidade(emp(), "101", { vaga: false, opcao: "" })).toBe("");
  });
});
