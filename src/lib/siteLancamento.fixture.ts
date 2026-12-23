/** Um tour e uma tabela inventados, na forma em que o site da incorporadora publica */
export const FONTE = "https://torre.example.com/visita/tours/torre/tour.json";
export const EM = "2026-12-20T12:00:00.000Z";

const real = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
/** 24 parcelas com juros depois das 36 primeiras, a 1% ao mês */
const price = (v: number) => ((v * 0.9 * 24) / 60) * (0.01 / (1 - 1.01 ** -24));
export const unidade = (n: string, tipo: string, area: string, varanda: string, vista: string, preco: number) => ({
  n,
  tipo,
  area,
  varanda,
  vista,
  vaga: "01 · G1",
  final: real(preco),
  entrada: real(preco * 0.1),
  op1: real((preco * 0.3) / 36),
  op2: real((preco * 0.2) / 36),
  baloes: real((preco * 0.1) / 6),
  saldo: real(preco * 0.6),
  op3: real((preco * 0.9) / 60),
  op3b: real(price(preco)),
});

export const tabelaDoTour = () => ({
  legend: [
    { id: "rua", label: "Rua das Flores" },
    { id: "praca", label: "Praça" },
  ],
  versions: {
    items: [
      { id: "sem", label: "Sem vaga", add: 0 },
      { id: "com", label: "Com vaga", add: 20000 },
    ],
  },
  flow: { total: "final", parts: { entrada: [10, 1], op1: [30, 36], op2: [20, 36], baloes: [10, 6], saldo: [60, 1], op3: [90, 60], op3b: { price: [90, 60, 36, 1] } } } as Record<
    string,
    unknown
  >,
  floors: [
    { id: "1", units: [unidade("101", "Studio", "30,50", "8,25", "rua", 200000), unidade("102", "Loft", "42", "", "praca", 300000)] },
    { id: "2", units: [unidade("201", "Studio", "30,50", "", "rua", 210000)] },
  ],
});

export const tour = () => ({
  salesTable: { note: "Versão 4 · correção mensal INCC", src: "uploads/tabela.json", source: { url: "https://outra.example.com/situacao" } },
  salesPage: {
    plans: [
      { cards: [{ tag: "Opção 3", big: "60", bigUnit: "parcelas", lines: ["10% de entrada", "Parcelas 1 a 36 corrigidas pelo INCC"] }] },
      {
        cards: [
          { tag: "À vista", big: "10%", bigUnit: "de desconto", lines: ["Pagamento integral"] },
          { tag: "Em 10 parcelas", big: "6,5%", bigUnit: "de desconto", lines: ["Sem correção do INCC"] },
          { tag: "Fluxo de 40% à vista", big: "3%", bigUnit: "de desconto", lines: ["Saldo na entrega"] },
        ],
      },
    ],
    footer: ["Valores sujeitos à disponibilidade.", "Correção mensal pelo INCC até a entrega."],
  },
  plans: {
    tabs: [
      {
        label: "Garagem 1",
        src: "plantas/g1.webp",
        w: 2000,
        h: 1000,
        parking: [
          { label: "010", kind: "est", x: 50, y: 20 },
          { label: "002", kind: "est", x: 10, y: 20 },
          { label: "V1", kind: "vis", x: 30, y: 30 },
        ],
      },
      { label: "Lazer", src: "plantas/lazer.webp", w: 2000, h: 1000 },
      {
        label: "Andar tipo",
        src: "plantas/tipo.webp",
        w: 3000,
        h: 2000,
        floors: [1, 2],
        units: [
          { f: 1, x: 25.5, y: 40 },
          { f: 2, x: 75, y: 60 },
        ],
      },
    ],
  },
  location: { lat: -10.5, lng: -48.25 },
  legal: { short: "Empreendimento de teste sem registro.", text: "Texto longo." },
});
