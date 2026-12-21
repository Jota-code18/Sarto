import { describe, expect, it } from "vitest";
import {
  avisosDaReserva,
  blocoDa,
  colunaDaOpcao,
  comValores,
  faltaNaReserva,
  manualAposReserva,
  mesmaVaga,
  novaReserva,
  opcoesDaTabela,
  reservasDo,
  resumoDasReservas,
  valorFinal,
  valoresDaTabela,
} from "./reservas";
import type { Empreendimento, ReservaLancamento, TabelaVendas } from "./tipos";

// tudo inventado: empreendimento, clientes e CPFs de exemplo (válidos só na conta dos dígitos)
const COLUNAS = ["Valor final", "Entrada 10%", "Opção 1 · 48x", "Opção 2 · 8 balões", "Opção 2 · entrega 50%"];
const tabela = (x: Partial<TabelaVendas> = {}): TabelaVendas => ({
  versao: "V3",
  titulo: "",
  arquivo: "",
  importadaEm: "2026-12-01T12:00:00.000Z",
  blocos: [
    { nome: "Sem vaga", vaga: false, colunas: COLUNAS },
    { nome: "Com vaga (+ R$ 30.000)", vaga: true, colunas: COLUNAS },
  ],
  unidades: [
    {
      n: "101",
      pavimento: 1,
      tipologia: "Studio",
      area: 30,
      varanda: 5,
      vista: "Rua",
      precos: [
        [200000, 20000, 1000, 5000, 100000],
        [230000, 23000, 1150, 5750, 115000],
      ],
    },
    {
      n: "102",
      pavimento: 1,
      tipologia: "Loft",
      area: 40,
      varanda: 0,
      vista: "Interna",
      precos: [
        [300000, 30000, 1500, 7500, 150000],
        [330000, 33000, 1650, 8250, 165000],
      ],
    },
  ],
  ...x,
});
const emp = (x: Partial<Empreendimento> = {}): Empreendimento => ({
  id: "e1",
  nome: "Torre Teste",
  incorporadora: "",
  obs: "",
  criadoEm: "2026-12-01",
  totalVagas: 40,
  tabela: tabela(),
  ...x,
});
const reserva = (x: Partial<ReservaLancamento> = {}): ReservaLancamento => ({
  ...novaReserva("e1", "2026-12-10", "101"),
  id: "r1",
  cliente: "Maria Exemplo",
  cpf: "12345678909",
  telefone: "62999990000",
  ...x,
});

describe("reservas dos lançamentos", () => {
  it("começa vazia, na unidade escolhida", () => {
    const r = novaReserva("e1", "2026-12-10", "203");
    expect({ ...r, id: "" }).toEqual({
      id: "",
      empreendimento: "e1",
      unidade: "203",
      cliente: "",
      cpf: "",
      telefone: "",
      email: "",
      vaga: "",
      opcao: "",
      obs: "",
      criadoEm: "2026-12-10",
      versao: "",
      bloco: "",
      colunas: [],
      valores: [],
    });
    expect(novaReserva("e1", "2026-12-10").unidade).toBe("");
  });

  it("as opções de pagamento saem dos nomes das colunas", () => {
    expect(opcoesDaTabela(tabela())).toEqual(["Opção 1", "Opção 2"]);
    expect(opcoesDaTabela(undefined)).toEqual([]);
    expect(opcoesDaTabela(tabela({ blocos: [{ nome: "Valores", vaga: false, colunas: ["Valor final", "  Opção 3  · 10x"] }] }))).toEqual(["Opção 3"]);
    expect(opcoesDaTabela(tabela({ blocos: [{ nome: "Valores", vaga: false, colunas: ["Valor final", "Entrada 10%"] }] }))).toEqual([]);
  });

  it("com nº de vaga, os valores vêm do bloco com vaga", () => {
    expect(blocoDa(tabela(), "")).toBe(0);
    expect(blocoDa(tabela(), " 25 ")).toBe(1);
    expect(blocoDa(tabela(), "  ")).toBe(0);
    const umBloco = tabela({ blocos: [{ nome: "Valores", vaga: false, colunas: COLUNAS }] });
    expect(blocoDa(umBloco, "")).toBe(0);
    expect(blocoDa(umBloco, "3")).toBe(-1);
    // a ordem dos blocos não importa: vale o que diz se é com vaga
    const invertida = tabela({ blocos: [...tabela().blocos].reverse() });
    expect(blocoDa(invertida, "5")).toBe(0);
    expect(blocoDa(invertida, "")).toBe(1);
    // unidade sem os valores do bloco com vaga: nenhum valor, em vez de inventar
    const semPreco = emp({ tabela: tabela({ unidades: [{ ...tabela().unidades[0], precos: [[200000, 20000, 1000, 5000, 100000]] }] }) });
    expect(valoresDaTabela(semPreco, "101", "5")?.valores).toEqual([]);
    expect(valoresDaTabela(emp(), " 102 ", "7")).toEqual({ versao: "V3", bloco: "Com vaga (+ R$ 30.000)", colunas: COLUNAS, valores: [330000, 33000, 1650, 8250, 165000] });
    expect(valoresDaTabela(emp(), "102", "")?.valores[0]).toBe(300000);
    expect(valoresDaTabela(emp(), "999", "")).toBeNull();
    expect(valoresDaTabela(emp({ tabela: undefined }), "101", "")).toBeNull();
    expect(valoresDaTabela(emp({ tabela: tabela({ blocos: [{ nome: "Valores", vaga: false, colunas: COLUNAS }] }) }), "101", "3")).toBeNull();
  });

  it("reserva nova pega os valores do dia; depois, quem reservou mantém o preço", () => {
    const nova = comValores(
      reserva({ cliente: "  Maria   Exemplo ", cpf: "123.456.789-09", telefone: "(62) 99999-0000", email: " Maria@Exemplo.COM ", vaga: " 12 ", obs: " ok " }),
      undefined,
      emp(),
    );
    expect(nova).toMatchObject({ cliente: "Maria Exemplo", cpf: "12345678909", telefone: "62999990000", email: "maria@exemplo.com", vaga: "12", obs: "ok" });
    expect(nova.valores).toEqual([230000, 23000, 1150, 5750, 115000]);
    expect(nova.versao).toBe("V3");

    // veio tabela nova, mais cara: a reserva feita continua com o preço antigo
    const subiu = emp({ tabela: tabela({ versao: "V4", unidades: tabela().unidades.map((u) => ({ ...u, precos: u.precos.map((b) => b.map((v) => v * 2)) })) }) });
    const editada = comValores({ ...nova, opcao: "Opção 1", vaga: "13" }, nova, subiu);
    expect(editada.valores).toEqual(nova.valores);
    expect(editada.versao).toBe("V3");
    expect(editada.opcao).toBe("Opção 1");

    // trocou de unidade ou tirou a vaga: valores da tabela de agora
    expect(comValores({ ...nova, unidade: "102" }, nova, subiu).valores[0]).toBe(660000);
    expect(comValores({ ...nova, vaga: "" }, nova, subiu).valores[0]).toBe(400000);
    expect(comValores({ ...nova, unidade: "999" }, nova, subiu)).toMatchObject({ versao: "", bloco: "", colunas: [], valores: [] });
    expect(comValores(reserva({ unidade: " 102 " }), undefined, emp())).toMatchObject({ unidade: "102", valores: [300000, 30000, 1500, 7500, 150000] });
  });

  it("diz o que falta antes de gravar", () => {
    const e = emp();
    const outra = reserva({ id: "r0", unidade: "102", vaga: "07", cliente: "João Exemplo" });
    expect(faltaNaReserva(reserva(), e, [outra])).toBeNull();
    expect(faltaNaReserva(reserva({ vaga: "08", email: "maria@exemplo.com.br", telefone: "6233330000", opcao: "Opção 2" }), e, [outra])).toBeNull();
    expect(faltaNaReserva(reserva({ email: "   " }), e, [])).toBeNull();
    const casos: [Partial<ReservaLancamento>, string][] = [
      [{ cliente: "  " }, "Preencha o nome do cliente."],
      [{ cpf: "12345678900" }, "Confira o CPF do cliente."],
      [{ cpf: "" }, "Confira o CPF do cliente."],
      [{ telefone: "999990000" }, "O telefone precisa ter DDD e o número, como (62) 99999-0000."],
      [{ telefone: "629999900001" }, "O telefone precisa ter DDD e o número, como (62) 99999-0000."],
      [{ email: "maria@exemplo" }, "Confira o e-mail do cliente."],
      [{ email: "ma ria@exemplo.com" }, "Confira o e-mail do cliente."],
      [{ email: "maria@exemplo.com x" }, "Confira o e-mail do cliente."],
      [{ unidade: " " }, "Diga qual é a unidade."],
      [{ unidade: "999" }, "A unidade 999 não está na tabela."],
      [{ unidade: "102" }, "A unidade 102 já tem reserva da Sarto, de João Exemplo."],
      [{ vaga: "7" }, "A vaga 7 já está na reserva da unidade 102."],
      [{ vaga: "41" }, "As vagas vão de 1 a 40."],
      [{ vaga: "0" }, "As vagas vão de 1 a 40."],
      [{ opcao: "Opção 9" }, "A Opção 9 não está na tabela atual. Escolha outra opção."],
    ];
    for (const [x, erro] of casos) expect(faltaNaReserva(reserva(x), e, [outra]), erro).toBe(erro);
    expect(faltaNaReserva(reserva(), emp({ tabela: undefined }), [])).toBe("Monte a tabela ou suba a planilha antes de reservar.");
    expect(faltaNaReserva(reserva({ vaga: "3" }), emp({ tabela: tabela({ blocos: [{ nome: "Valores", vaga: false, colunas: COLUNAS }] }) }), [])).toBe(
      "A tabela não tem preço com vaga: deixe a vaga em branco.",
    );
    // a própria reserva e as de outro lançamento não contam como repetidas
    expect(faltaNaReserva(reserva({ vaga: "7" }), e, [reserva({ vaga: "7" }), { ...outra, empreendimento: "e2" }])).toBeNull();
    // sem total de vagas no cadastro, qualquer número vale; vaga com letra também
    expect(faltaNaReserva(reserva({ vaga: "999" }), emp({ totalVagas: undefined }), [])).toBeNull();
    expect(faltaNaReserva(reserva({ vaga: "G2-15" }), e, [])).toBeNull();
  });

  it("vaga 02 e vaga 2 são a mesma; vazia não bate com nada", () => {
    expect(mesmaVaga("02", "2")).toBe(true);
    expect(mesmaVaga(" g2 ", "G2")).toBe(true);
    expect(mesmaVaga("3", "2")).toBe(false);
    expect(mesmaVaga("", "")).toBe(false);
    expect(mesmaVaga("  ", "  ")).toBe(false);
    // com letra, compara o texto: A12 e B12 são vagas diferentes, 12A e 13A também
    expect(mesmaVaga("A12", "B12")).toBe(false);
    expect(mesmaVaga("12A", "13A")).toBe(false);
    expect(mesmaVaga("12a", "12A")).toBe(true);
  });

  it("avisa quando a unidade ou a vaga já aparecem tomadas", () => {
    const site = emp({ fonteSituacao: "https://incorporadora.example.com/s" });
    const vivo = { unidades: { "101": "vendida" as const, "102": "indisponivel" as const }, vagasOcupadas: ["003"], em: "x" };
    expect(avisosDaReserva(reserva({ vaga: "3" }), site, vivo)).toEqual([
      "A unidade 101 aparece como vendida. Confirme com a incorporadora.",
      "A vaga 3 aparece ocupada no site. Se não é desta reserva, confirme com a incorporadora.",
    ]);
    expect(avisosDaReserva(reserva({ unidade: "102" }), site, vivo)).toEqual(["A unidade 102 aparece como indisponível. Confirme com a incorporadora."]);
    expect(avisosDaReserva(reserva({ vaga: "4" }), site, vivo)).toEqual(["A unidade 101 aparece como vendida. Confirme com a incorporadora."]);
    expect(avisosDaReserva(reserva({ unidade: "999" }), site, vivo)).toEqual([]);
    // sem leitura do site, nada a avisar; reservada não é aviso (pode ser a própria reserva)
    expect(avisosDaReserva(reserva({ vaga: "3" }), site, null)).toEqual([]);
    expect(avisosDaReserva(reserva(), emp({ situacaoManual: { "101": "reservada" } }), null)).toEqual([]);
    // marcada à mão também vale
    expect(avisosDaReserva(reserva(), emp({ situacaoManual: { "101": "vendida" } }), null)).toEqual(["A unidade 101 aparece como vendida. Confirme com a incorporadora."]);
  });

  it("lista na ordem em que foram feitas, numeradas, e soma como o topo da planilha", () => {
    const a = comValores(reserva({ id: "b", criadoEm: "2026-12-12", unidade: "102" }), undefined, emp());
    const b = comValores(reserva({ id: "a", criadoEm: "2026-12-10", vaga: "5" }), undefined, emp());
    const c = comValores(reserva({ id: "c", criadoEm: "2026-12-10", empreendimento: "e2" }), undefined, emp());
    const lista = reservasDo({ id: "e1" }, [a, b, c]);
    expect(lista.map((r) => [r.id, r.numero])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(resumoDasReservas(lista)).toEqual({ total: 2, vgv: 530000, comVaga: 1 });
    expect(resumoDasReservas([])).toEqual({ total: 0, vgv: 0, comVaga: 0 });
    // mesmo dia: desempata pelo id, para a ordem não pular
    expect(reservasDo({ id: "e1" }, [{ ...b, id: "z" }, b]).map((r) => r.id)).toEqual(["a", "z"]);
  });

  it("o valor final é a coluna com esse nome; sem ela, a primeira", () => {
    expect(valorFinal({ colunas: ["Entrada", "Valor final"], valores: [10, 200] })).toBe(200);
    expect(valorFinal({ colunas: ["Preço"], valores: [150] })).toBe(150);
    expect(valorFinal({ colunas: [], valores: [] })).toBe(0);
  });

  it("marca as colunas da opção escolhida", () => {
    expect(COLUNAS.filter((c) => colunaDaOpcao(c, "Opção 2"))).toEqual(["Valor final", "Entrada 10%", "Opção 2 · 8 balões", "Opção 2 · entrega 50%"]);
    expect(COLUNAS.filter((c) => colunaDaOpcao(c, ""))).toEqual([]);
    expect(colunaDaOpcao("Opção 10 · 48x", "Opção 1")).toBe(false);
    expect(colunaDaOpcao("Entradas parceladas", "Opção 1")).toBe(false);
  });

  it("sem o site, a unidade reservada pela Sarto aparece reservada e a solta volta a livre", () => {
    const e = emp({ situacaoManual: { "102": "vendida" } });
    expect(manualAposReserva(e, "101", null).situacaoManual).toEqual({ "101": "reservada", "102": "vendida" });
    const reservada = manualAposReserva(e, "101", null);
    // trocou de unidade: a antiga solta, a nova reserva; unidade vendida não muda
    expect(manualAposReserva({ ...reservada, situacaoManual: { "101": "reservada" } }, "103", "101").situacaoManual).toEqual({ "103": "reservada" });
    expect(manualAposReserva(e, "102", null)).toBe(e);
    // excluída: volta a livre
    expect(manualAposReserva(reservada, null, "101").situacaoManual).toEqual({ "102": "vendida" });
    // mesma unidade: continua reservada
    expect(manualAposReserva(reservada, "101", "101")).toBe(reservada);
    // com o site, quem diz é o site
    const site = emp({ fonteSituacao: "https://incorporadora.example.com/s" });
    expect(manualAposReserva(site, "101", "102")).toBe(site);
  });
});
