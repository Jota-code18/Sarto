import { describe, expect, it } from "vitest";
import {
  anexosDas,
  avisoDoRegistro,
  avisosDaReserva,
  bloqueadaAte,
  bloquear,
  blocoDa,
  colunaDaOpcao,
  comValores,
  DOCS_RESERVA,
  donaDa,
  encerrar,
  faltaDoCliente,
  faltaNaReserva,
  filaDa,
  manualAposReserva,
  mesmaVaga,
  novaReserva,
  ocupa,
  opcoesDaTabela,
  OUTROS_DOCS,
  pedidoAoCliente,
  promessaAte,
  pendenciasDasReservas,
  reabrir,
  reservasDo,
  resumoDasReservas,
  situacaoReserva,
  valorFinal,
  valoresDaTabela,
  vezDaFila,
  opcoesDaReserva,
  valorDeTabela,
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

const AGORA = "2026-12-10T15:00:00.000Z";
const horas = (n: number, de = AGORA) => new Date(new Date(de).getTime() + n * 3_600_000).toISOString();
const anexo = { chave: "reserva_x", nome: "arquivo.pdf", em: AGORA, por: "Igor" };
const igor = { em: AGORA, por: "Igor" };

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
      AGORA,
    );
    expect(nova).toMatchObject({ cliente: "Maria Exemplo", cpf: "12345678909", telefone: "62999990000", email: "maria@exemplo.com", vaga: "12", obs: "ok" });
    expect(nova.valores).toEqual([230000, 23000, 1150, 5750, 115000]);
    expect(nova.versao).toBe("V3");

    // veio tabela nova, mais cara: a reserva feita continua com o preço antigo
    const subiu = emp({ tabela: tabela({ versao: "V4", unidades: tabela().unidades.map((u) => ({ ...u, precos: u.precos.map((b) => b.map((v) => v * 2)) })) }) });
    const editada = comValores({ ...nova, opcao: "Opção 1", vaga: "13" }, nova, subiu, AGORA);
    expect(editada.valores).toEqual(nova.valores);
    expect(editada.versao).toBe("V3");
    expect(editada.opcao).toBe("Opção 1");

    // trocou de unidade ou tirou a vaga: valores da tabela de agora
    expect(comValores({ ...nova, unidade: "102" }, nova, subiu, AGORA).valores[0]).toBe(660000);
    expect(comValores({ ...nova, vaga: "" }, nova, subiu, AGORA).valores[0]).toBe(400000);
    expect(comValores({ ...nova, unidade: "999" }, nova, subiu, AGORA)).toMatchObject({ versao: "", bloco: "", colunas: [], valores: [] });
    expect(comValores(reserva({ unidade: " 102 " }), undefined, emp(), AGORA)).toMatchObject({ unidade: "102", valores: [300000, 30000, 1500, 7500, 150000] });
  });

  it("diz o que falta antes de gravar", () => {
    const e = emp();
    const outra = reserva({ id: "r0", unidade: "102", vaga: "07", cliente: "João Exemplo", cpf: "11144477735" });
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
      [{ opcao: "Opção 9" }, 'A condição "Opção 9" não está na tabela atual. Escolha outra opção.'],
    ];
    for (const [x, erro] of casos) expect(faltaNaReserva(reserva(x), e, [outra]), erro).toBe(erro);
    expect(faltaNaReserva(reserva(), emp({ tabela: undefined }), [])).toBe("Monte a tabela ou suba a planilha antes de reservar.");
    expect(faltaNaReserva(reserva({ vaga: "3" }), emp({ tabela: tabela({ blocos: [{ nome: "Valores", vaga: false, colunas: COLUNAS }] }) }), [])).toBe(
      "A tabela não tem preço com vaga: deixe a vaga em branco.",
    );
    // o mesmo cliente não entra duas vezes na mesma unidade
    expect(faltaNaReserva(reserva({ unidade: "102", cpf: "111.444.777-35" }), e, [outra])).toBe("João Exemplo já tem reserva da unidade 102.");
    const espera = { ...outra, filaEm: AGORA };
    expect(faltaNaReserva(reserva({ unidade: "102", cpf: "11144477735" }), e, [espera])).toBe("João Exemplo já está na fila da unidade 102.");
    // vários por CPF: o mesmo cliente pode ter outra unidade, e quem encerrou pode voltar à mesma
    expect(faltaNaReserva(reserva({ unidade: "101", cpf: "11144477735" }), e, [outra])).toBeNull();
    expect(faltaNaReserva(reserva({ unidade: "102", cpf: "11144477735" }), e, [encerrar(outra, "Cliente desistiu", igor)])).toBeNull();
    // na fila, a unidade ocupada e a vaga dela não impedem; quem está na fila ou saiu não ocupa
    expect(faltaNaReserva(reserva({ unidade: "102", vaga: "7", filaEm: AGORA }), e, [outra])).toBeNull();
    expect(faltaNaReserva(reserva({ unidade: "102", vaga: "7" }), e, [espera])).toBeNull();
    expect(faltaNaReserva(reserva({ unidade: "102", vaga: "7" }), e, [encerrar(outra, "Cliente desistiu", igor)])).toBeNull();
    expect(faltaNaReserva(encerrar(reserva({ unidade: "102", vaga: "7" }), "Cliente desistiu", igor), e, [outra])).toBeNull();
    // a própria reserva e as de outro lançamento não contam como repetidas
    expect(faltaNaReserva(reserva({ vaga: "7" }), e, [reserva({ vaga: "7" }), { ...outra, empreendimento: "e2" }])).toBeNull();
    // a primeira e a última vaga valem; espaço em branco é sem vaga; a ordem dos blocos não importa
    for (const vaga of ["1", "40", "  "]) expect(faltaNaReserva(reserva({ vaga }), e, []), vaga).toBeNull();
    expect(faltaNaReserva(reserva({ vaga: "5" }), emp({ tabela: tabela({ blocos: [...tabela().blocos].reverse() }) }), [])).toBeNull();
    // sem total de vagas no cadastro, qualquer número vale; vaga com letra também
    expect(faltaNaReserva(reserva({ vaga: "999" }), emp({ totalVagas: undefined }), [])).toBeNull();
    for (const vaga of ["G2-15", "G99", "99G"]) expect(faltaNaReserva(reserva({ vaga }), e, []), vaga).toBeNull();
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
    // confirmada, mas livre no site: a incorporadora pode não ter registrado
    const livre = { unidades: {}, vagasOcupadas: [], em: "x" };
    const confirmada = reserva({ confirmada: igor });
    expect(avisosDaReserva(confirmada, site, livre)).toEqual(["A unidade 101 aparece livre no site, mas a reserva está confirmada. Avise a incorporadora."]);
    expect(avisosDaReserva(reserva(), site, livre)).toEqual([]);
    expect(avisosDaReserva({ ...confirmada, filaEm: AGORA }, site, livre)).toEqual([]);
    expect(avisosDaReserva(confirmada, emp(), null)).toEqual([]);
    expect(avisosDaReserva(encerrar(reserva({ vaga: "3" }), "Cliente desistiu", igor), site, vivo)).toEqual([]);
    // marcada à mão também vale
    expect(avisosDaReserva(reserva(), emp({ situacaoManual: { "101": "vendida" } }), null)).toEqual(["A unidade 101 aparece como vendida. Confirme com a incorporadora."]);
  });

  it("lista na ordem em que foram feitas, numeradas, e soma como o topo da planilha", () => {
    const a = comValores(reserva({ id: "b", criadoEm: "2026-12-12", unidade: "102" }), undefined, emp(), AGORA);
    const b = comValores(reserva({ id: "a", criadoEm: "2026-12-10", vaga: "5" }), undefined, emp(), AGORA);
    const c = comValores(reserva({ id: "c", criadoEm: "2026-12-10", empreendimento: "e2" }), undefined, emp(), AGORA);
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

  it("a situação sai da confirmação, do comprovante, da fila e da hora do bloqueio", () => {
    const nova = comValores(reserva(), undefined, emp(), AGORA);
    expect(nova.bloqueioEm).toBe(AGORA);
    expect(bloqueadaAte(nova)).toBe(horas(24));
    expect(situacaoReserva(nova, horas(23.9))).toBe("bloqueada");
    expect(situacaoReserva(nova, horas(24))).toBe("vencida");
    const confirmada = { ...nova, confirmada: igor };
    expect(situacaoReserva(confirmada, horas(99))).toBe("confirmada");
    expect(situacaoReserva({ ...confirmada, docs: { identidade: anexo } }, horas(99))).toBe("confirmada");
    expect(situacaoReserva({ ...confirmada, docs: { comprovante: anexo } }, horas(99))).toBe("paga");
    // comprovante sem a confirmação da incorporadora não vale como paga
    expect(situacaoReserva({ ...nova, docs: { comprovante: anexo } }, AGORA)).toBe("bloqueada");
    expect(situacaoReserva({ ...confirmada, filaEm: AGORA }, AGORA)).toBe("fila");
    expect(situacaoReserva(encerrar(confirmada, "Sem pagamento", igor), AGORA)).toBe("encerrada");
    // sem a hora guardada, conta desde o dia em que foi feita
    expect(bloqueadaAte({ criadoEm: "2026-12-10" })).toBe(new Date("2026-12-11T00:00:00").toISOString());
  });

  it("trocar de unidade pede outra confirmação; o resto da ficha não mexe no bloqueio", () => {
    const antes = { ...comValores(reserva(), undefined, emp(), AGORA), confirmada: igor };
    expect(comValores({ ...antes, vaga: "9", obs: "x" }, antes, emp(), horas(5))).toMatchObject({ bloqueioEm: AGORA, confirmada: igor });
    const trocou = comValores({ ...antes, unidade: "102" }, antes, emp(), horas(5));
    expect(trocou.bloqueioEm).toBe(horas(5));
    expect(trocou.confirmada).toBeUndefined();
  });

  it("na fila, o preço é o de agora e a unidade não fica bloqueada", () => {
    const caro = emp({ tabela: tabela({ versao: "V4", unidades: tabela().unidades.map((u) => ({ ...u, precos: u.precos.map((b) => b.map((v) => v * 2)) })) }) });
    const espera = comValores(reserva({ filaEm: AGORA }), undefined, emp(), AGORA);
    expect(espera.bloqueioEm).toBeUndefined();
    expect(espera.valores[0]).toBe(200000);
    expect(comValores(espera, espera, caro, horas(9)).valores[0]).toBe(400000);
    // chegou a vez: guarda o preço de agora e bloqueia por 24 h
    const vez = bloquear(espera, caro, horas(10));
    expect(vez).toMatchObject({ versao: "V4", bloqueioEm: horas(10) });
    expect(vez.valores[0]).toBe(400000);
    expect(vez.filaEm).toBeUndefined();
    // renovar o bloqueio de quem já reservou mantém o preço dele
    const antiga = { ...comValores(reserva(), undefined, emp(), AGORA), confirmada: igor };
    const renovada = bloquear(antiga, caro, horas(30));
    expect(renovada).toMatchObject({ versao: "V3", bloqueioEm: horas(30) });
    expect(renovada.valores[0]).toBe(200000);
    expect(renovada.confirmada).toBeUndefined();
  });

  it("encerrar guarda o motivo e solta a unidade; reabrir volta para onde estava", () => {
    const r = comValores(reserva(), undefined, emp(), AGORA);
    const fim = encerrar(r, "Cliente desistiu", igor);
    expect(fim.encerrada).toEqual({ em: AGORA, por: "Igor", motivo: "Cliente desistiu" });
    expect([ocupa(r), ocupa(fim), ocupa({ ...r, filaEm: AGORA }), ocupa(undefined)]).toEqual(["101", null, null, null]);
    expect(reabrir(fim, emp(), horas(3))).toMatchObject({ bloqueioEm: horas(3) });
    expect(ocupa(reabrir(fim, emp(), horas(3)))).toBe("101");
    const daFila = reabrir(encerrar({ ...r, filaEm: AGORA }, "Outro motivo", igor), emp(), horas(3));
    expect(daFila.filaEm).toBe(AGORA);
    expect(daFila.encerrada).toBeUndefined();
    // encerrada e na fila não entram na conta do topo
    expect(resumoDasReservas([r, fim, { ...r, filaEm: AGORA }])).toEqual({ total: 1, vgv: 200000, comVaga: 0 });
  });

  it("a fila é por ordem de chegada, por unidade, e chama o 1º quando a unidade fica livre", () => {
    const dona = reserva({ id: "d", cliente: "Dona" });
    const b = reserva({ id: "b", filaEm: horas(2) });
    const a = reserva({ id: "a", filaEm: horas(1) });
    const outraUnidade = reserva({ id: "o", unidade: "102", filaEm: AGORA });
    const saiu = encerrar(reserva({ id: "s", filaEm: AGORA }), "Outro motivo", igor);
    const todas = [dona, b, a, outraUnidade, saiu, reserva({ id: "x", empreendimento: "e2", filaEm: AGORA })];
    expect(filaDa("e1", "101", todas).map((r) => r.id)).toEqual(["a", "b"]);
    expect(filaDa("e1", "101", [{ ...a, id: "z" }, a]).map((r) => r.id)).toEqual(["a", "z"]);
    expect(donaDa(a, todas)?.id).toBe("d");
    expect(donaDa(dona, todas)).toBeUndefined();
    expect(donaDa(outraUnidade, todas)).toBeUndefined();

    const ids = (e: Empreendimento, rs: ReservaLancamento[], vivo: Parameters<typeof vezDaFila>[2] = null, quando = horas(3)) =>
      vezDaFila(e, rs, vivo, quando).map((x) => [x.reserva.id, x.livre]);
    // sem o site: a 101 é da dona; a 102 está livre
    expect(ids(emp(), todas)).toEqual([["o", true]]);
    expect(ids(emp({ situacaoManual: { "102": "reservada" } }), todas)).toEqual([]);
    // a fila de outro lançamento e quem saiu da fila não são chamados
    expect(ids(emp(), [reserva({ id: "x", empreendimento: "e2", filaEm: AGORA }), saiu])).toEqual([]);
    const solta = [encerrar(dona, "Cliente desistiu", { em: horas(2), por: "Igor" }), a, b];
    expect(ids(emp(), solta)).toEqual([["a", true]]);
    // com o site: vale a leitura; sem ela, a unidade que a Sarto soltou nas últimas 48 h
    const site = emp({ fonteSituacao: "https://incorporadora.example.com/s" });
    const lido = (s: "livre" | "reservada" = "livre") => ({ unidades: { "101": s }, vagasOcupadas: [], em: "x" });
    expect(ids(site, solta, lido())).toEqual([["a", true]]);
    expect(ids(site, solta, lido("reservada"))).toEqual([]);
    expect(ids(site, solta)).toEqual([["a", false]]);
    expect(ids(site, solta, null, horas(50))).toEqual([]);
    expect(ids(site, [a, b])).toEqual([]);
    expect(ids(site, [a, saiu])).toEqual([]);
    expect(ids(site, [a, { ...solta[0], unidade: "102" }])).toEqual([]);
  });

  it("diz o que falta do cliente e monta o pedido", () => {
    const completa = reserva({
      email: "maria@exemplo.com",
      profissao: "Professora",
      conta: "Pix maria@exemplo.com",
      docs: Object.fromEntries(DOCS_RESERVA.map((d) => [d.id, anexo])),
    });
    expect(faltaDoCliente(completa)).toEqual([]);
    expect(faltaDoCliente(reserva({ telefone: "", profissao: " ", conta: " ", docs: { comprovante: anexo, identidade: anexo, estado_civil: anexo } }))).toEqual([
      "Comprovante de residência de até 90 dias",
      "Telefone",
      "E-mail",
      "Profissão",
      "Conta ou Pix para devolução",
    ]);
    // o comprovante só se pede depois que a incorporadora confirma
    expect(faltaDoCliente({ ...completa, docs: undefined })).not.toContain("Comprovante do pagamento da reserva");
    expect(faltaDoCliente({ ...completa, docs: undefined, confirmada: igor })[0]).toBe("Comprovante do pagamento da reserva");
    expect(pedidoAoCliente({ ...completa, conta: "" }, { nome: "Torre Teste" })).toBe(
      "Olá, Maria! Para seguir com a reserva da unidade 101 (Torre Teste), preciso de:\n• Conta ou Pix para devolução",
    );
    expect(anexosDas([completa, reserva()])).toEqual([completa.docs]);
    // os avulsos e o contrato saem junto na exclusão, mas nunca são cobrados do cliente
    const comTudo = { ...completa, docs: { ...completa.docs, [OUTROS_DOCS.id]: anexo, contrato: anexo } };
    expect(faltaDoCliente(comTudo)).toEqual([]);
    expect(anexosDas([comTudo])).toEqual([comTudo.docs]);
    expect(faltaDoCliente(completa).join()).not.toContain(OUTROS_DOCS.nome);
  });

  it("avisa o prazo do registro 30 dias antes e depois que passa", () => {
    expect(avisoDoRegistro({}, "2026-12-10")).toBeNull();
    expect(avisoDoRegistro({ registroAte: "2027-01-10" }, "2026-12-10")).toBeNull();
    expect(avisoDoRegistro({ registroAte: "2027-01-09" }, "2026-12-10")).toEqual({ texto: "Prazo do registro da incorporação vence em 30 dias", grave: false });
    expect(avisoDoRegistro({ registroAte: "2026-12-10" }, "2026-12-10")).toEqual({ texto: "Prazo do registro da incorporação vence hoje", grave: false });
    expect(avisoDoRegistro({ registroAte: "2026-12-08" }, "2026-12-10")).toEqual({ texto: "Prazo do registro da incorporação venceu há 2 dias", grave: true });
    expect(avisoDoRegistro({ registroAte: "2026-12-08", registradoEm: "2026-12-01" }, "2026-12-10")).toBeNull();
  });

  it("põe na tela Início o que espera o comercial", () => {
    const e = emp({ registroAte: "2026-12-20" });
    const feita = comValores(reserva(), undefined, e, AGORA);
    const textos = (rs: ReservaLancamento[], quando: string, es = [e]) => pendenciasDasReservas(es, rs, quando, "2026-12-10").map((p) => [p.id, p.texto, p.grave]);
    const registro = ["rege1", "Prazo do registro da incorporação vence em 10 dias", false];
    expect(textos([feita], horas(1))).toEqual([["resr1", "Confirmar a unidade 101 com a incorporadora", false], registro]);
    expect(textos([feita], horas(25))).toEqual([["resr1", "Bloqueio vencido: unidade 101, Maria Exemplo", true], registro]);
    const confirmada = { ...feita, confirmada: igor };
    expect(textos([confirmada], horas(48))).toEqual([registro]);
    expect(textos([confirmada], horas(49))).toEqual([["resr1", "Reserva sem comprovante: unidade 101, Maria Exemplo", true], registro]);
    expect(textos([{ ...confirmada, docs: { comprovante: anexo } }], horas(49))).toEqual([registro]);
    // sem reserva ativa, o prazo do registro não chama ninguém; a fila de uma unidade livre chama
    expect(textos([{ ...feita, filaEm: AGORA }], horas(1))).toEqual([["filr1", "Unidade 101 livre: chamar Maria Exemplo", true]]);
    const site = emp({ fonteSituacao: "https://incorporadora.example.com/s" });
    const solta = encerrar(reserva({ id: "d" }), "Cliente desistiu", igor);
    expect(textos([{ ...feita, filaEm: AGORA }, solta], horas(1), [site])).toEqual([["filr1", "Unidade 101 solta pela Sarto: chamar Maria Exemplo", true]]);
    expect(textos([{ ...feita, empreendimento: "e2" }, encerrar(feita, "Outro motivo", igor)], horas(1))).toEqual([]);
    const detalhes = pendenciasDasReservas([e], [feita, reserva({ id: "r2", unidade: "102", confirmada: igor })], horas(1), "2026-12-10").map((p) => p.detalhe);
    expect(detalhes.at(-1)).toBe("Torre Teste: 2 clientes para avisar");
    expect(pendenciasDasReservas([e], [feita], horas(1), "2026-12-10").at(-1)?.detalhe).toBe("Torre Teste: 1 cliente para avisar");
  });

  it("a promessa assinada vira venda, e sair dela pede outra confirmação", () => {
    const paga = reserva({ confirmada: igor, docs: { comprovante: anexo } });
    const vendida = { ...paga, promessaEm: "2026-12-10" };
    expect(situacaoReserva(vendida, AGORA)).toBe("promessa");
    // sem a confirmação da incorporadora, a data sozinha não vale
    expect(situacaoReserva({ ...vendida, confirmada: undefined }, AGORA)).not.toBe("promessa");
    expect(situacaoReserva(encerrar(vendida, "Outro motivo", igor), AGORA)).toBe("encerrada");
    expect(bloquear(vendida, emp(), AGORA).promessaEm).toBeUndefined();
    expect(comValores({ ...vendida, unidade: "102" }, vendida, emp(), AGORA).promessaEm).toBeUndefined();
    expect(comValores({ ...vendida, obs: "x" }, vendida, emp(), AGORA).promessaEm).toBe("2026-12-10");
  });

  it("com a comissão no financeiro, não troca a unidade nem põe ou tira a vaga", () => {
    const antes = comValores(reserva({ confirmada: igor, promessaEm: "2026-12-10", comissaoEm: AGORA }), undefined, emp(), AGORA);
    const lancada = { ...antes, confirmada: igor, promessaEm: "2026-12-10" };
    expect(faltaNaReserva({ ...lancada, obs: "x" }, emp(), [lancada])).toBeNull();
    expect(faltaNaReserva({ ...lancada, unidade: "102" }, emp(), [lancada])).toMatch(/comissão desta reserva já está no financeiro/);
    expect(faltaNaReserva({ ...lancada, vaga: lancada.vaga ? "" : "7" }, emp(), [lancada])).toMatch(/comissão desta reserva/);
    const semComissao = { ...lancada, comissaoEm: undefined };
    expect(faltaNaReserva({ ...semComissao, unidade: "102" }, emp(), [semComissao])).toBeNull();
  });

  describe("condição com desconto", () => {
    const DESCONTOS = { vista: 10, parcelas: 6, vezes: 10, semCorrecao: true, fluxo: 3, parte: 40 };
    const e = emp({ descontos: DESCONTOS });
    const com = (x: Partial<ReservaLancamento> = {}, antes?: ReservaLancamento, onde = e) => comValores(reserva({ opcao: "À vista", ...x }), antes, onde, AGORA);

    it("entra na lista depois das opções da tabela", () => {
      expect(opcoesDaReserva(e)).toEqual(["Opção 1", "Opção 2", "À vista", "Em 10 parcelas", "Fluxo de 40% à vista"]);
      expect(opcoesDaReserva(emp())).toEqual(["Opção 1", "Opção 2"]);
    });
    it("a reserva guarda o desconto do dia: o preço cai, a tabela fica como está", () => {
      const r = com();
      expect(r.desconto).toEqual({ nome: "À vista", tipo: "vista", pct: 10 });
      expect(r.valores[0]).toBe(200000);
      expect(valorDeTabela(r)).toBe(200000);
      expect(valorFinal(r)).toBe(180000);
      expect(valorFinal(com({ vaga: "7" }))).toBe(207000);
      expect(faltaNaReserva(r, e, [])).toBeNull();
      // o VGV soma o que o cliente paga
      expect(resumoDasReservas([r]).vgv).toBe(180000);
    });
    it("o desconto não vem de fora: opção comum fica sem, e um inventado é trocado pelo do cadastro", () => {
      expect(com({ opcao: "Opção 1" }).desconto).toBeUndefined();
      expect(com({ desconto: { nome: "À vista", tipo: "vista", pct: 50 } }).desconto?.pct).toBe(10);
      expect(com({ opcao: "Opção 1", desconto: { nome: "À vista", tipo: "vista", pct: 50 } }).desconto).toBeUndefined();
      expect(com({}, undefined, emp()).desconto).toBeUndefined();
      expect(faltaNaReserva(com({}, undefined, emp()), emp(), [])).toMatch(/"À vista" não está na tabela atual/);
    });
    it("quem já reservou mantém a condição, mesmo que ela mude ou saia do cadastro", () => {
      const antes = com();
      for (const novo of [emp({ descontos: { vista: 5 } }), emp()]) {
        const depois = com({ obs: "liguei" }, antes, novo);
        expect(valorFinal(depois)).toBe(180000);
        expect(faltaNaReserva(depois, novo, [antes])).toBeNull();
      }
    });
    it("com a comissão no financeiro, trocar para outro preço é barrado", () => {
      const lancada = { ...com(), confirmada: igor, promessaEm: "2026-12-10", comissaoEm: AGORA };
      expect(faltaNaReserva(lancada, e, [lancada])).toBeNull();
      expect(faltaNaReserva(com({ ...lancada, opcao: "Opção 1" }, lancada), e, [lancada])).toMatch(/antes de trocar a unidade, a vaga ou o desconto/);
    });
  });

  it("sem o site, a promessa marca a unidade como vendida, e desfazer volta atrás", () => {
    const e = emp({ situacaoManual: { "101": "reservada", "102": "vendida" } });
    const vendida = manualAposReserva(e, "101", "101", { nova: true });
    expect(vendida.situacaoManual).toEqual({ "101": "vendida", "102": "vendida" });
    expect(manualAposReserva(vendida, "101", "101", { nova: true, antes: true })).toBe(vendida);
    expect(manualAposReserva(vendida, "101", "101", { antes: true }).situacaoManual).toEqual({ "101": "reservada", "102": "vendida" });
    // encerrada depois da promessa: a unidade volta a aparecer livre
    expect(manualAposReserva(vendida, null, "101", { antes: true }).situacaoManual).toEqual({ "102": "vendida" });
    // o que alguém marcou como indisponível fica como está
    const fora = emp({ situacaoManual: { "101": "indisponivel" } });
    expect(manualAposReserva(fora, "101", "101", { nova: true })).toBe(fora);
  });

  it("depois do registro, a promessa tem 7 dias úteis", () => {
    const r = reserva({ confirmada: { em: "2026-12-01T12:00:00.000Z", por: "Igor" } });
    expect(promessaAte(r, {})).toBeNull();
    expect(promessaAte(r, { registradoEm: "2026-12-04" })).toBe("2026-12-15");
    expect(promessaAte({ ...r, promessaEm: "2026-12-05" }, { registradoEm: "2026-12-04" })).toBeNull();
    expect(promessaAte({ ...r, confirmada: undefined }, { registradoEm: "2026-12-04" })).toBeNull();
    // reservou depois do registro: conta da confirmação, no dia de Brasília
    expect(promessaAte({ confirmada: { em: "2026-12-12T01:00:00.000Z", por: "Igor" } }, { registradoEm: "2026-12-04" })).toBe("2026-12-22");
  });

  it("chama para assinar a promessa e para lançar a comissão", () => {
    const e = emp({ registradoEm: "2026-12-01" });
    const paga = comValores(reserva({ docs: { comprovante: anexo } }), undefined, e, AGORA);
    const r = { ...paga, confirmada: { em: "2026-12-01T12:00:00.000Z", por: "Igor" } };
    const ver = (x: ReservaLancamento, dia: string) => pendenciasDasReservas([e], [x], AGORA, dia).map((p) => [p.id, p.texto, p.detalhe, p.grave]);
    expect(ver(r, "2026-12-08")).toEqual([["pror1", "Promessa sem assinatura: unidade 101, Maria Exemplo", "Torre Teste: prazo vence em 2 dias", false]]);
    expect(ver(r, "2026-12-11")).toEqual([["pror1", "Promessa sem assinatura: unidade 101, Maria Exemplo", "Torre Teste: prazo venceu ontem", true]]);
    const vendida = { ...r, promessaEm: "2026-12-09" };
    expect(ver(vendida, "2026-12-11")).toEqual([["comr1", "Lançar a comissão da unidade 101", "Torre Teste: promessa assinada em 09/12/2026", false]]);
    expect(ver({ ...vendida, comissaoEm: AGORA }, "2026-12-11")).toEqual([]);
  });
});
