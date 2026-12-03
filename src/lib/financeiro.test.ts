import { describe, expect, it } from "vitest";
import {
  aplicarPar,
  categoriaDaVenda,
  categoriasSugeridas,
  centroDe,
  competenciaDe,
  conferirExtrato,
  ehTransitoria,
  grupoDe,
  nomeConta,
  pagoPorPessoa,
  parcelar,
  podeQuitar,
  proximoVencimento,
  quitar,
  repeteDe,
  resumoContas,
  situacaoConta,
  totalDaBaixa,
} from "./financeiro";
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

  it("parcela em N meses com os centavos na última", () => {
    const ps = parcelar(conta({ id: "g", valor: 1000, vencimento: "2026-01-31", competencia: "2026-01" }), 3);
    expect(ps.map((p) => [p.valor, p.vencimento, p.competencia, p.parcela?.n, p.parcela?.de, p.parcela?.grupo, p.repete])).toEqual([
      [333.33, "2026-01-31", "2026-01", 1, 3, "g", "parcelada"],
      [333.33, "2026-02-28", "2026-02", 2, 3, "g", "parcelada"],
      [333.34, "2026-03-31", "2026-03", 3, 3, "g", "parcelada"],
    ]);
    expect(ps[0].id).toBe("g");
    expect(new Set(ps.map((p) => p.id)).size).toBe(3);
    expect(parcelar(conta(), 0)).toHaveLength(1);
    expect(parcelar(conta(), 500)).toHaveLength(120);
    expect(parcelar(conta({ valor: 10 }), 2)[1].competencia).toBeUndefined();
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
  });
});
