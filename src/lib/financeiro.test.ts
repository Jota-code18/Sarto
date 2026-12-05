import { describe, expect, it } from "vitest";
import {
  aDescontar,
  adiantamentosEmAberto,
  acompanharLancamento,
  aplicarPar,
  categoriaDaVenda,
  categoriasSugeridas,
  centroDe,
  centrosDe,
  comCentro,
  moverCentro,
  competenciaDe,
  conferirExtrato,
  corrigirPagamento,
  descontarAdiantamentos,
  ehTransitoria,
  excluirConta,
  excluirLancamento,
  grupoDe,
  nomeConta,
  nomeParaDescontar,
  pagoPorPessoa,
  podeQuitar,
  proximoVencimento,
  quemPelaCategoria,
  quitar,
  repeteDe,
  resumoContas,
  pagaComAtraso,
  resultadoDoMes,
  resumoPorVinculo,
  situacaoConta,
  totalDaBaixa,
} from "./financeiro";
import { brlInteiro } from "./formato";
import type { ContaPagar, Lancamento } from "./tipos";

const conta = (x: Partial<ContaPagar> = {}): ContaPagar => ({
  id: "c1",
  fornecedor: "Fornecedor",
  categoria: "Energia",
  valor: 250,
  vencimento: "2026-11-10",
  recorrente: false,
  ...x,
});
const ext = (x: Partial<Lancamento> = {}): Lancamento => ({ id: "e1", data: "2026-11-11", descricao: "PAGAMENTO", valor: -250, categoria: "Outros", origem: "extrato", ...x });
const feito = { por: "Pedro", em: "2026-11-09T10:00:00" };

describe("financeiro", () => {
  it("sugere as categorias da seção e mantém as livres já usadas", () => {
    const c = categoriasSugeridas("pagar", "geral", ["Café", "Energia", ""]);
    expect(c).toEqual(expect.arrayContaining(["Contas fixas", "RH e folha", "Ferramentas", "Café"]));
    expect(c.filter((x) => x === "Energia")).toHaveLength(1);
    expect(categoriasSugeridas("receber", "locacao")).toContain("Taxa de administração");
    expect(categoriasSugeridas("pagar", "locacao")).toContain("Tarifas Asaas");
  });

  it("conta a pagar só é paga depois de aprovada; a receber não precisa", () => {
    expect(podeQuitar(conta())).toBe(false);
    expect(podeQuitar(conta({ aprovada: feito }))).toBe(true);
    expect(podeQuitar(conta({ tipo: "receber" }))).toBe(true);
  });

  it("pagar lança a saída na seção da conta e cria a do mês seguinte sem aprovação nem anexos", () => {
    const r = quitar(
      conta({ recorrente: true, secao: "locacao", aprovada: feito, vencimento: "2026-01-31", anexos: { nota: { chave: "k", nome: "n.pdf", ...feito } }, descricao: "janeiro" }),
      "2026-01-30",
    );
    expect(r.conta.pagoEm).toBe("2026-01-30");
    expect(r.lancamento).toMatchObject({ valor: -250, secao: "locacao", contaId: "c1", origem: "manual", descricao: "Fornecedor: janeiro" });
    expect(r.proxima).toMatchObject({ vencimento: "2026-02-28", pagoEm: undefined, aprovada: undefined, anexos: undefined });
    expect(r.proxima?.id).not.toBe("c1");
    const rec = quitar(conta({ tipo: "receber", valor: -900 }), "2026-01-05");
    expect(rec.lancamento.valor).toBe(900);
    expect(rec.proxima).toBeUndefined();
  });

  it("confere com o extrato pelo valor, pela direção e por até 5 dias", () => {
    const contas = [
      conta({ id: "a", pagoEm: "2026-11-10" }),
      conta({ id: "b", pagoEm: "2026-11-10", valor: 99.9 }),
      conta({ id: "c", pagoEm: "2026-11-10", tipo: "receber", valor: 1000 }),
      conta({ id: "d", pagoEm: "2026-11-01" }),
      conta({ id: "x", pagoEm: "2026-11-10", conferidaCom: "velho" }),
      conta({ id: "l", pagoEm: "2026-11-10", secao: "locacao" }),
    ];
    const lan = [
      ext({ id: "e1", data: "2026-11-12" }),
      ext({ id: "e2", data: "2026-11-10", valor: -99.9 }),
      ext({ id: "e3", data: "2026-11-11", valor: -1000 }),
      ext({ id: "e4", data: "2026-11-20" }),
      { ...ext({ id: "m1" }), origem: "manual" as const, contaId: "a" },
    ];
    const r = conferirExtrato(contas, lan, "geral");
    expect(r.pares.map((p) => [p.conta.id, p.extrato.id, p.manual?.id])).toEqual([
      ["a", "e1", "m1"],
      ["b", "e2", undefined],
    ]);
    // recebida não casa com saída; paga há mais de 5 dias da linha não casa
    expect(r.semExtrato.map((c) => c.id)).toEqual(["d", "c"]);
    expect(r.soNoExtrato.map((l) => l.id)).toEqual(["e3", "e4"]);
    expect(r.conferidas.map((c) => c.id)).toEqual(["x"]);
    expect(conferirExtrato(contas, lan, "locacao").semExtrato.map((c) => c.id)).toEqual(["l"]);
  });

  it("a linha do extrato já ligada a uma conta não casa de novo", () => {
    const r = conferirExtrato([conta({ pagoEm: "2026-11-10" })], [ext({ contaId: "outra" })], "geral");
    expect(r.pares).toHaveLength(0);
    expect(r.soNoExtrato).toHaveLength(0);
  });

  it("aplicar o par leva a categoria da conta ao extrato e tira o lançamento manual", () => {
    const r = aplicarPar({ conta: conta({ secao: "locacao" }), extrato: ext(), manual: { ...ext({ id: "m1" }), origem: "manual" } });
    expect(r.conta.conferidaCom).toBe("e1");
    expect(r.extrato).toMatchObject({ contaId: "c1", categoria: "Energia", secao: "locacao" });
    expect(r.remover).toBe("m1");
  });

  it("excluir a conta tira o lançamento do painel e solta a linha do extrato", () => {
    const manual: Lancamento = { ...ext({ id: "m1", contaId: "c1" }), origem: "manual" };
    const banco = ext({ id: "e1", contaId: "c1", descricao: "Fornecedor: Conta de luz", banco: "PIX ENVIADO" });
    const r = excluirConta(conta(), [manual, banco, ext({ id: "e2" })]);
    expect(r.remover).toEqual(["m1"]);
    expect(r.soltar).toHaveLength(1);
    expect(r.soltar[0]).toMatchObject({ id: "e1", descricao: "PIX ENVIADO" });
    expect(r.soltar[0]).not.toHaveProperty("contaId");
    // solta, a linha volta para a conferência como "no extrato sem conta"
    expect(conferirExtrato([], r.soltar, "geral").soNoExtrato.map((l) => l.id)).toEqual(["e1"]);
  });

  it("excluir o lançamento conferido devolve a conta à conferência", () => {
    const contas = [conta({ pagoEm: "2026-11-10", conferidaCom: "e1" }), conta({ id: "c2", conferidaCom: "e9" })];
    const r = excluirLancamento({ id: "e1" }, contas);
    expect(r.map((c) => c.id)).toEqual(["c1"]);
    expect(r[0]).not.toHaveProperty("conferidaCom");
  });

  it("conferir com o extrato mantém a descrição da Sarto e guarda o texto do banco à parte", () => {
    const r = aplicarPar({ conta: conta({ descricao: "Conta de luz" }), extrato: ext({ descricao: 'Pix enviado: "Cp :123-EQUATORIAL"' }) });
    expect(r.extrato.descricao).toBe("Fornecedor: Conta de luz");
    expect(r.extrato.banco).toBe('Pix enviado: "Cp :123-EQUATORIAL"');
    // a linha já trazia o texto do banco: ele não é trocado pela descrição
    expect(aplicarPar({ conta: conta(), extrato: ext({ banco: "PIX ORIGINAL", descricao: "outra" }) }).extrato.banco).toBe("PIX ORIGINAL");
  });

  it("valor repetido no mesmo dia casa pelo nome de quem recebeu, não pela ordem", () => {
    const contas = [
      conta({ id: "ajuda", fornecedor: "Cristiane Rocha", descricao: "Ajuda de custo", valor: 100, pagoEm: "2026-12-02" }),
      conta({ id: "adiant", fornecedor: "", descricao: "Adiantamento de comissão corretor Murilo", valor: 100, pagoEm: "2026-12-02" }),
    ];
    const lan = [
      ext({ id: "pixMurillo", data: "2026-12-02", valor: -100, descricao: 'Pix enviado: "00019 109 MURILLO ARAUJO"' }),
      ext({ id: "pixCris", data: "2026-12-02", valor: -100, descricao: 'Pix enviado: "Cp :607-Cristiane Rocha Lemes Silva"' }),
    ];
    const pares = conferirExtrato(contas, lan).pares.map((p) => [p.conta.id, p.extrato.id]);
    expect(pares).toEqual([
      ["ajuda", "pixCris"],
      ["adiant", "pixMurillo"],
    ]);
  });

  it("editar a conta conferida muda a descrição no caixa, sem perder o texto do banco", () => {
    const l = { ...ext({ contaId: "c1", banco: "PIX EQUATORIAL", descricao: "Fornecedor" }) };
    const r = acompanharLancamento(conta({ descricao: "Luz de novembro", pagoEm: "2026-11-11" }), [l]);
    expect(r.lancamento).toMatchObject({ descricao: "Fornecedor: Luz de novembro", banco: "PIX EQUATORIAL" });
  });

  it("soma o que foi pago ao fornecedor pelo id ou pelo nome nas contas antigas", () => {
    const contas = [
      conta({ id: "1", pessoaId: "p1", pagoEm: "2026-10-01", valor: 100 }),
      conta({ id: "2", fornecedor: " fornecedor ", pagoEm: "2026-10-02", valor: 50 }),
      conta({ id: "3", pessoaId: "p2", pagoEm: "2026-10-03", valor: 70 }),
      conta({ id: "4", pessoaId: "p1", valor: 999 }),
      conta({ id: "5", pessoaId: "p1", pagoEm: "2025-01-01", valor: 999 }),
      conta({ id: "6", pessoaId: "p1", pagoEm: "2026-10-04", valor: 30, tipo: "receber" }),
    ];
    expect(pagoPorPessoa(contas, { id: "p1", nome: "Fornecedor" }, "2026-01-01")).toBe(150);
  });
  it("conta sem fornecedor se chama pela descrição ou categoria e vira lançamento com esse nome", () => {
    const das = conta({ fornecedor: "", descricao: "DAS de novembro", categoria: "Impostos", aprovada: feito });
    expect(nomeConta(das)).toBe("DAS de novembro");
    expect(nomeConta(conta({ fornecedor: " ", descricao: "", categoria: "Tarifas bancárias" }))).toBe("Tarifas bancárias");
    expect(quitar(das, "2026-11-12").lancamento).toMatchObject({ descricao: "DAS de novembro", valor: -250, categoria: "Impostos" });
    expect(quitar(conta({ descricao: "luz" }), "2026-11-12").lancamento.descricao).toBe("Fornecedor: luz");
  });
  it("situação: paga, esperando aprovação, atrasada ou pendente", () => {
    const ref = "2026-11-15";
    expect(situacaoConta(conta({ pagoEm: "2026-11-09" }), ref)).toBe("paga");
    expect(situacaoConta(conta(), ref)).toBe("espera");
    expect(situacaoConta(conta({ aprovada: feito }), ref)).toBe("atrasada");
    expect(situacaoConta(conta({ aprovada: feito, vencimento: "2026-11-15" }), ref)).toBe("pendente");
    // a receber não espera aprovação
    expect(situacaoConta(conta({ tipo: "receber", vencimento: "2026-11-20" }), ref)).toBe("pendente");
  });
  it("cartões do topo: vencido, próximos 7 dias e hoje, sem contar o que já foi pago", () => {
    const r = resumoContas(
      [
        conta({ id: "1", valor: 100, vencimento: "2026-11-10" }),
        conta({ id: "2", valor: 40, vencimento: "2026-11-15" }),
        conta({ id: "3", valor: 60, vencimento: "2026-11-22" }),
        conta({ id: "4", valor: 70, vencimento: "2026-11-23" }),
        conta({ id: "5", valor: 999, vencimento: "2026-11-01", pagoEm: "2026-11-01" }),
        conta({ id: "6", valor: 500, vencimento: "2026-11-05", tipo: "receber" }),
        conta({ id: "7", valor: 300, vencimento: "2026-11-18", tipo: "receber" }),
      ],
      "2026-11-15",
    );
    expect(r.pagar).toEqual({ total: 270, vencido: 100, nVencido: 1 });
    expect(r.receber).toEqual({ total: 800, vencido: 500, nVencido: 1 });
    expect(r.semana).toEqual({ entra: 300, sai: 100, ate: "2026-11-22" });
    expect(r.hoje).toEqual({ receber: 0, pagar: 40 });
  });

  it("a pagar e a receber somam só o mês escolhido: a conta fixa dos meses seguintes fica nos meses dela", () => {
    const contas = [
      conta({ id: "nov", valor: 100, vencimento: "2026-11-20" }),
      conta({ id: "dez", valor: 100, vencimento: "2026-12-20" }),
      conta({ id: "jan", valor: 100, vencimento: "2027-01-20" }),
      // de outubro, atrasada: fora do total de novembro, mas no vencido
      conta({ id: "out", valor: 30, vencimento: "2026-10-20" }),
      // vence em novembro, mas é de outubro (mês de referência)
      conta({ id: "ref", valor: 7, vencimento: "2026-11-05", competencia: "2026-10" }),
      conta({ id: "rec", valor: 50, vencimento: "2026-12-01", tipo: "receber" }),
    ];
    const nov = resumoContas(contas, "2026-11-15");
    expect(nov.pagar).toEqual({ total: 100, vencido: 37, nVencido: 2 });
    expect(nov.receber.total).toBe(0);
    const dez = resumoContas(contas, "2026-11-15", "2026-12");
    expect([dez.pagar.total, dez.receber.total, dez.pagar.vencido]).toEqual([100, 50, 37]);
    expect(resumoContas(contas, "2026-11-15", "2026-10").pagar.total).toBe(37);
  });

  it("plano de contas: vendas por tipo, intermediação separada do 1º aluguel e transitórias por seção", () => {
    const loc = categoriasSugeridas("receber", "locacao");
    expect(loc).toEqual(expect.arrayContaining(["Intermediação", "1º aluguel e intermediação", "Taxa de vistoria"]));
    expect(categoriasSugeridas("receber", "vendas")).toEqual(expect.arrayContaining([categoriaDaVenda("Lote"), categoriaDaVenda("Com permuta")]));
    expect(categoriaDaVenda()).toBe("Comissão de venda: imóvel usado");
    expect(ehTransitoria("Água", "pagar", "locacao")).toBe(true);
    expect(ehTransitoria("Água", "pagar", "geral")).toBe(false);
    expect(ehTransitoria("Aluguel", "pagar", "locacao")).toBe(true);
    expect(ehTransitoria("Aluguel", "pagar", "geral")).toBe(false);
    expect(ehTransitoria("Sinal a repassar", "receber", "vendas")).toBe(true);
    expect(grupoDe("Energia", "pagar", "geral")).toBe("Despesas fixas");
    expect(grupoDe("Energia", "pagar", "vendas")).toBe("Despesas fixas");
    expect(grupoDe("Café", "pagar", "geral")).toBe("Outras despesas");
    expect(grupoDe("Bônus", "receber", "geral")).toBe("Outras receitas");
  });

  it("centro de custo, competência e repetição têm padrão pela seção e pelo vencimento", () => {
    expect(centroDe({ secao: "vendas" })).toBe("Comercial");
    expect(centroDe({ secao: "locacao" })).toBe("Locação");
    expect(centroDe({})).toBe("Administrativo");
    expect(centroDe({ secao: "vendas", centroCusto: "Administrativo" })).toBe("Administrativo");
    expect(competenciaDe({ vencimento: "2026-02-05" })).toBe("2026-02");
    expect(competenciaDe({ vencimento: "2026-02-05", competencia: "2026-01" })).toBe("2026-01");
    expect(repeteDe({ recorrente: true })).toBe("mensal");
    expect(repeteDe({ recorrente: false })).toBe("unica");
    expect(repeteDe({ recorrente: true, repete: "anual" })).toBe("anual");
  });

  it("baixa soma juros e multa e tira o desconto, sem valor negativo", () => {
    expect(totalDaBaixa(100, 1.1, 2.2, 0.3)).toBe(103);
    expect(totalDaBaixa(-100)).toBe(100);
    expect(totalDaBaixa(100, -5, Number.NaN, 0)).toBe(100);
    expect(totalDaBaixa(100, 0, 0, 500)).toBe(0);
  });

  it("próximo vencimento: semanal, mensal no fim do mês, anual; única e parcelada param", () => {
    expect(proximoVencimento("2026-01-31", "semanal")).toBe("2026-02-07");
    expect(proximoVencimento("2026-01-31", "mensal")).toBe("2026-02-28");
    expect(proximoVencimento("2024-02-29", "anual")).toBe("2025-02-28");
    expect(proximoVencimento("2026-01-31", "unica")).toBeNull();
    expect(proximoVencimento("2026-01-31", "parcelada")).toBeNull();
  });

  it("quitar com juros, multa e desconto lança o total na conta bancária escolhida", () => {
    const r = quitar(conta({ aprovada: feito, secao: "vendas", contaBancaria: "Inter" }), "2026-11-12", feito, {
      juros: 2.5,
      multa: 5,
      desconto: 1,
      conta: "Sicoob",
      forma: "Cheque",
    });
    expect(r.conta).toMatchObject({ pagoEm: "2026-11-12", contaBancaria: "Sicoob", forma: "Cheque", baixa: { juros: 2.5, multa: 5, desconto: 1, total: 256.5 } });
    expect(r.lancamento).toMatchObject({ valor: -256.5, conta: "Sicoob", centroCusto: "Comercial", secao: "vendas" });
    const sem = quitar(conta({ tipo: "receber" }), "2026-11-12");
    expect(sem.conta.baixa).toBeUndefined();
    expect(sem.lancamento.conta).toBeUndefined();
    const anual = quitar(conta({ repete: "anual", competencia: "2026-10", baixa: { juros: 1, multa: 0, desconto: 0, total: 251 } }), "2026-11-12");
    expect(anual.proxima).toMatchObject({ vencimento: "2027-11-10", competencia: "2027-10", baixa: undefined });
    expect(quitar(conta({ repete: "parcelada", recorrente: true }), "2026-11-12").proxima).toBeUndefined();
    // conta de série já tem as próximas criadas: pagar não cria outra
    expect(quitar(conta({ repete: "mensal", serie: { id: "s", n: 1, freq: "mensal" } }), "2026-11-12").proxima).toBeUndefined();
  });

  it("conta estimada paga com o valor de verdade: o caixa usa o real e ela deixa de ser estimada", () => {
    const agua = conta({ valor: 150, estimado: true, aprovada: feito, serie: { id: "s", n: 2, freq: "mensal", variavel: true } });
    const r = quitar(agua, "2026-12-10", feito, { valor: 173.4 });
    expect(r.conta.valor).toBe(173.4);
    expect(r.conta.estimado).toBeUndefined();
    expect(r.lancamento.valor).toBe(-173.4);
    // sem valor novo, o estimado vira o real
    const sem = quitar(agua, "2026-12-10", feito).conta;
    expect([sem.valor, sem.estimado]).toEqual([150, undefined]);
    expect(quitar(agua, "2026-12-10", feito, { valor: 0 }).conta.valor).toBe(150);
  });

  it("o centro de custo decide a seção, e mudar a seção do centro leva o que é dele", () => {
    const centros = centrosDe([]);
    expect(centros.map((c) => c.nome)).toEqual(["Administrativo", "Comercial", "Locação"]);
    expect(comCentro(conta({ centroCusto: "Locação", secao: "geral" }), centros)).toMatchObject({ secao: "locacao", centroCusto: "Locação" });
    // sem centro, vale o da seção; centro fora do cadastro fica com a seção que tinha
    expect(comCentro(conta({ secao: "vendas" }), centros)).toMatchObject({ centroCusto: "Comercial", secao: "vendas" });
    expect(comCentro(conta({ centroCusto: "Obra", secao: "vendas" }), centros)).toMatchObject({ centroCusto: "Obra", secao: "vendas" });
    const meus = [{ id: "m", nome: "Marketing", secao: "vendas" as const }];
    expect(comCentro(conta({ centroCusto: "Marketing" }), centrosDe(meus)).secao).toBe("vendas");
    const xs = [
      conta({ id: "a", centroCusto: "Marketing", secao: "vendas" }),
      conta({ id: "b", centroCusto: "Comercial", secao: "vendas" }),
      conta({ id: "c", centroCusto: "Marketing", secao: "geral" }),
    ];
    expect(moverCentro(xs, "Marketing", "geral").map((x) => [x.id, x.secao])).toEqual([["a", "geral"]]);
  });

  it("conta de novembro paga em dezembro: o caixa fica em dezembro e a competência em novembro", () => {
    const agua = conta({ id: "agua", categoria: "Água", vencimento: "2026-11-20", aprovada: feito });
    const r = quitar(agua, "2026-12-03", feito);
    expect(r.conta.pagoEm).toBe("2026-12-03");
    expect(r.lancamento.data).toBe("2026-12-03");
    expect(competenciaDe(r.conta)).toBe("2026-11");
    // corrigir a data do pagamento leva o lançamento do caixa junto; vencimento e competência ficam
    const manual = { ...r.lancamento, id: "m1" };
    const c = corrigirPagamento(r.conta, [ext(), { ...manual, id: "m0", contaId: "outra" }, manual], "2026-12-05");
    expect(c?.conta).toMatchObject({ pagoEm: "2026-12-05", vencimento: "2026-11-20" });
    expect(c?.lancamento).toMatchObject({ id: "m1", data: "2026-12-05", valor: -250 });
    // sem lançamento manual, só a conta muda
    expect(corrigirPagamento(r.conta, [ext({ contaId: "agua" })], "2026-12-05")).toEqual({ conta: { ...r.conta, pagoEm: "2026-12-05" } });
    // não muda: conta aberta, conferida no extrato, mesma data ou data inválida
    expect(corrigirPagamento(agua, [], "2026-12-05")).toBeNull();
    expect(corrigirPagamento({ ...r.conta, conferidaCom: "e1" }, [manual], "2026-12-05")).toBeNull();
    expect(corrigirPagamento(r.conta, [manual], "2026-12-03")).toBeNull();
    expect(corrigirPagamento(r.conta, [manual], "")).toBeNull();
    expect(corrigirPagamento(r.conta, [manual], "2026-12")).toBeNull();
    expect(corrigirPagamento(r.conta, [manual], "x2026-12-05")).toBeNull();
    expect(corrigirPagamento(r.conta, [manual], "2026-12-05x")).toBeNull();
  });

  it("conferência sem seção olha a Sarto inteira", () => {
    const contas = [conta({ id: "g", pagoEm: "2026-11-10" }), conta({ id: "l", secao: "locacao", pagoEm: "2026-11-10", valor: 100 })];
    const lan = [ext({ id: "e1" }), ext({ id: "e2", secao: "locacao", valor: -100 })];
    expect(conferirExtrato(contas, lan).pares.map((p) => p.conta.id)).toEqual(["g", "l"]);
    expect(conferirExtrato(contas, lan, "geral").pares.map((p) => p.conta.id)).toEqual(["g"]);
  });

  it("adiantamento ao corretor é lembrado e descontado inteiro, do mais antigo, até o valor", () => {
    const ad = (id: string, valor: number, pagoEm: string, x: Partial<ContaPagar> = {}) => conta({ id, valor, pagoEm, adiantamento: true, corretorId: "k1", ...x });
    const contas = [
      ad("a2", 300, "2026-10-10"),
      ad("a1", 200, "2026-09-10"),
      ad("a3", 900, "2026-11-01"),
      ad("aberto", 50, ""),
      ad("descontado", 70, "2026-08-01", { descontadoEm: "x" }),
      ad("outro", 80, "2026-08-01", { corretorId: "k2" }),
      ad("recebe", 80, "2026-08-01", { tipo: "receber" }),
      conta({ id: "normal", corretorId: "k1", pagoEm: "2026-08-01" }),
      conta({ id: "sem", adiantamento: true, pagoEm: "2026-08-01" }),
    ];
    const abertos = adiantamentosEmAberto(contas, "k1");
    expect(abertos.map((c) => c.id)).toEqual(["a1", "a2", "a3"]);
    expect(adiantamentosEmAberto(contas, undefined)).toEqual([]);
    const comissao = conta({ id: "com", valor: 600, corretorId: "k1" });
    const r = descontarAdiantamentos(comissao, abertos);
    // 200 + 300 cabem em 600; os 900 ficam para depois
    expect(r.desconto).toBe(500);
    expect(r.marcados.map((c) => [c.id, c.descontadoEm])).toEqual([
      ["a1", "com"],
      ["a2", "com"],
    ]);
    expect(descontarAdiantamentos(conta({ valor: 100 }), abertos)).toEqual({ desconto: 0, marcados: [] });
    // um adiantamento não desconta outro, nem a si mesmo
    expect(descontarAdiantamentos({ ...abertos[0], descontadoEm: undefined }, abertos).desconto).toBe(0);
    expect(descontarAdiantamentos(conta({ id: "a1", valor: 1000 }), abertos).marcados.map((c) => c.id)).toEqual(["a2"]);
    // vale o que saiu de fato, com juros
    expect(descontarAdiantamentos(conta({ valor: 210 }), [ad("j", 200, "2026-09-01", { baixa: { juros: 10, multa: 0, desconto: 0, total: 210 } })]).desconto).toBe(210);
    expect(descontarAdiantamentos(conta({ valor: 100 }), [ad("zero", 0, "2026-09-01")])).toEqual({ desconto: 0, marcados: [] });
  });

  it("resume o que entrou, saiu e está em aberto por corretor e por venda", () => {
    const contas = [
      conta({ id: "1", corretorId: "k", valor: 100 }),
      conta({ id: "2", corretorId: "k", valor: 40.1, tipo: "receber" }),
      conta({ id: "3", corretorId: "k", valor: 30, pagoEm: "2026-11-01", baixa: { juros: 5, multa: 0, desconto: 0, total: 35 } }),
      conta({ id: "4", corretorId: "k", valor: 20.2, tipo: "receber", pagoEm: "2026-11-01" }),
      conta({ id: "5", corretorId: "k", valor: 15, pagoEm: "2026-11-01", adiantamento: true }),
      conta({ id: "6", corretorId: "k", valor: 10, pagoEm: "2026-11-01", adiantamento: true, descontadoEm: "x" }),
      conta({ id: "7", corretorId: "z", valor: 1000 }),
      conta({ id: "8", vendaId: "v", valor: 5 }),
    ];
    const r = resumoPorVinculo(contas, "corretorId");
    expect(r.map((v) => v.id)).toEqual(["z", "k"]);
    expect(r[1]).toEqual({ id: "k", receberAberto: 40.1, pagarAberto: 100, recebido: 20.2, pago: 60, adiantado: 15, aDescontar: 0, contas: 6 });
    expect(resumoPorVinculo(contas, "vendaId")).toEqual([{ id: "v", receberAberto: 0, pagarAberto: 5, recebido: 0, pago: 0, adiantado: 0, aDescontar: 0, contas: 1 }]);
    expect(resumoPorVinculo(contas, "contratoId")).toEqual([]);
  });

  it("valor nunca é abreviado", () => {
    expect(brlInteiro(1234567.89)).toMatch(/^R\$\s1\.234\.568$/);
    expect(brlInteiro(15000)).toMatch(/^R\$\s15\.000$/);
  });
});

describe("conta paga editada depois (issue #97)", () => {
  it("o lançamento do caixa acompanha valor, categoria, seção e conta", () => {
    const r = quitar(conta({ id: "k1", aprovada: feito }), "2026-12-02", feito);
    const manual = { ...r.lancamento, id: "m1" };
    const editada = { ...r.conta, valor: 300, categoria: "Comissões", secao: "vendas" as const, contaBancaria: "Sicoob", corretorId: "cor1" };
    const a = acompanharLancamento(editada, [ext(), manual]);
    expect(a.lancamento).toMatchObject({ id: "m1", valor: -300, categoria: "Comissões", secao: "vendas", centroCusto: "Comercial", conta: "Sicoob", data: "2026-12-02" });
    // de despesa para receita, o sinal vira
    expect(acompanharLancamento({ ...editada, tipo: "receber" }, [manual]).lancamento?.valor).toBe(300);
  });

  it("a baixa com juros recalcula o total; a linha do extrato só ganha a classificação", () => {
    const r = quitar(conta({ id: "k2", aprovada: feito }), "2026-12-02", feito, { juros: 10 });
    const a = acompanharLancamento({ ...r.conta, valor: 400 }, [{ ...r.lancamento, id: "m2" }]);
    expect(a.conta.baixa?.total).toBe(410);
    expect(a.lancamento?.valor).toBe(-410);
    const linha = ext({ id: "e9", contaId: "k2", valor: -260 });
    const b = acompanharLancamento({ ...r.conta, categoria: "Manutenção" }, [linha]);
    expect(b.lancamento).toMatchObject({ id: "e9", valor: -260, data: "2026-11-11", categoria: "Manutenção" });
  });

  it("nada muda: conta aberta ou lançamento igual", () => {
    expect(acompanharLancamento(conta(), [ext({ contaId: "c1" })]).lancamento).toBeUndefined();
    const r = quitar(conta({ id: "k3", aprovada: feito }), "2026-12-02", feito);
    expect(acompanharLancamento(r.conta, [r.lancamento]).lancamento).toBeUndefined();
  });

  it("quem recebe, pela categoria: comissão é corretor, reembolso é da equipe, repasse é do proprietário", () => {
    expect(quemPelaCategoria("Comissão Corretor", "pagar")).toBe("corretor");
    expect(quemPelaCategoria("Adiantamento de comissão", "pagar")).toBe("corretor");
    expect(quemPelaCategoria("Reembolsos", "pagar")).toBe("interno");
    expect(quemPelaCategoria("RH e folha", "pagar")).toBe("interno");
    expect(quemPelaCategoria("Repasse de Aluguel ao Proprietário", "pagar")).toBe("proprietario");
    expect(quemPelaCategoria("Manutenção", "pagar")).toBe("fornecedor");
    expect(quemPelaCategoria("Comissão de venda", "receber")).toBeUndefined();
  });
});

describe("pago pela Sarto, a descontar de alguém (issue #98)", () => {
  const matricula = conta({ id: "mat", categoria: "Cartório", valor: 120, contratoId: "k1", descontar: { de: "proprietario", nome: "Dona do imóvel" }, pagoEm: "2026-12-01" });
  it("fica na lista até ser marcado como descontado; receita não entra", () => {
    const feitoJa = { ...matricula, id: "m2", descontar: { de: "proprietario" as const, nome: "Dona", feito } };
    const receita = conta({ id: "r1", tipo: "receber", descontar: { de: "comprador", nome: "X" } });
    expect(aDescontar([feitoJa, matricula, receita, conta()]).map((c) => c.id)).toEqual(["mat"]);
  });
  it("o contrato e a venda dizem de quem descontar", () => {
    const k = { proprietario: { nome: "Dona", doc: "", tel: "", email: "", pix: "" }, inquilino: { nome: "Inquilino", doc: "", tel: "", email: "" } } as never;
    const v = { comprador: { nome: "Comprador" }, vendedor: { nome: "Vendedor" } } as never;
    expect(nomeParaDescontar("proprietario", k)).toBe("Dona");
    expect(nomeParaDescontar("inquilino", k)).toBe("Inquilino");
    expect(nomeParaDescontar("comprador", undefined, v)).toBe("Comprador");
    expect(nomeParaDescontar("proprietario", undefined, v)).toBe("Vendedor");
    expect(nomeParaDescontar("comprador")).toBe("");
  });
  it("o resumo por contrato soma o que falta descontar", () => {
    const [l] = resumoPorVinculo([matricula, { ...matricula, id: "m3", descontar: { de: "proprietario", nome: "Dona", feito } }], "contratoId");
    expect(l).toMatchObject({ id: "k1", pago: 240, aDescontar: 120 });
  });
});

describe("conta de um mês paga no outro (competência × caixa)", () => {
  const base = { id: "c1", fornecedor: "", recorrente: false, categoria: "Portais", valor: 300, secao: "geral" as const };
  it("paga depois do vencimento fica marcada com atraso", () => {
    expect(pagaComAtraso({ vencimento: "2026-11-26", pagoEm: "2026-12-02" })).toBe(true);
    expect(pagaComAtraso({ vencimento: "2026-11-26", pagoEm: "2026-11-26" })).toBe(false);
    expect(pagaComAtraso({ vencimento: "2026-11-26" })).toBe(false);
  });
  it("o resultado do mês conta a conta no mês dela, paga ou não", () => {
    const contas = [
      { ...base, vencimento: "2026-11-26", pagoEm: "2026-12-02" },
      { ...base, id: "c2", vencimento: "2026-11-10" },
      { ...base, id: "c3", tipo: "receber" as const, categoria: "Comissão de venda", valor: 1000, vencimento: "2026-11-05", pagoEm: "2026-11-05" },
      { ...base, id: "c4", vencimento: "2026-12-10" },
    ];
    const nov = resultadoDoMes(contas, "2026-11");
    expect(nov.contas.map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
    expect(nov.despesas).toBe(600);
    expect(nov.receitas).toBe(1000);
    expect(nov.resultado).toBe(400);
    expect(nov.emAberto).toBe(1);
    expect(resultadoDoMes(contas, "2026-12").contas.map((c) => c.id)).toEqual(["c4"]);
  });
});
