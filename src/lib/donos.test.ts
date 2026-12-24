import { describe, expect, it } from "vitest";
import { linhasDimob } from "./dimob";
import {
  coproprietariosDe,
  dividir,
  donosDe,
  faltaNosDonos,
  faltaNosOcupantes,
  mudouDepoisDeAprovar,
  mudouDestino,
  partesDoRepasse,
  textoCoproprietarios,
  textoOcupantes,
} from "./donos";
import { arred } from "./formato";
import { donosFiscais, irDaTabela, irDoMes, irrfSugerido, podeReter, reducaoDoMes } from "./irrf";
import type { Cobranca, ContaPagamento, Contrato, Coproprietario, Repasse } from "./tipos";

const CPF = "52998224725";
const CNPJ = "11222333000181";
const ana = { nome: "Ana Teste", doc: CPF, tel: "", email: "ana@exemplo.com", pix: "ana@pix" };
const co = (p: Partial<Coproprietario> = {}): Coproprietario => ({ id: "c1", nome: "Beto Teste", doc: "", tel: "", email: "", ...p }) as Coproprietario;
const k = (cs: Coproprietario[] = [], mais: object = {}) => ({ proprietario: ana, coproprietarios: cs, ...mais });

describe("quem recebe o repasse", () => {
  it("o principal fica com o resto, e o coproprietário sem chave recebe pela dele", () => {
    expect(donosDe(k())).toEqual([{ id: "principal", nome: "Ana Teste", doc: CPF, pix: "ana@pix", parte: 100 }]);
    expect(donosDe(k([co({ parte: 40 }), co({ id: "c2", nome: "Caio", parte: 25, pix: "caio@pix" })])).map((d) => [d.id, d.parte, d.pix])).toEqual([
      ["principal", 35, "ana@pix"],
      ["c1", 40, "ana@pix"],
      ["c2", 25, "caio@pix"],
    ]);
    // sem parte, só assina; com 100% em outra pessoa, o principal não recebe
    expect(donosDe(k([co()])).map((d) => d.parte)).toEqual([100]);
    expect(donosDe(k([co({ parte: 100 })])).map((d) => d.id)).toEqual(["c1"]);
  });
  it("dividir nunca cria nem perde centavo", () => {
    expect(dividir(100, [33.33, 33.33, 33.34])).toEqual([33.33, 33.33, 33.34]);
    expect(dividir(0.05, [50, 50])).toEqual([0.02, 0.03]);
    for (const v of [0.01, 0.1, 999.99, 1234.57, 2701.13])
      for (const p of [
        [50, 50],
        [33.33, 33.33, 33.34],
        [70, 20, 10],
        [99, 1],
      ])
        expect(Math.round(dividir(v, p).reduce((a, b) => a + b, 0) * 100)).toBe(Math.round(v * 100));
    expect(dividir(10, [])).toEqual([]);
    expect(dividir(10, [0, 0])).toEqual([0, 0]);
  });
  it("repasse a pagar usa a chave de agora; o pago mostra a que foi usada", () => {
    const r = { status: "aprovado", liquido: 1000, partes: [{ id: "principal", nome: "Ana Teste", pix: "antiga@pix", valor: 1000 }] } as Repasse;
    expect(partesDoRepasse(r, k()).map((p) => p.pix)).toEqual(["ana@pix"]);
    expect(partesDoRepasse({ ...r, status: "pago" }, k()).map((p) => p.pix)).toEqual(["antiga@pix"]);
    expect(partesDoRepasse(r, k([co({ parte: 30 })])).map((p) => p.valor)).toEqual([700, 300]);
  });
  it("mudar chave, parte ou quem recebe conta como mudança de destino; preencher a primeira chave, não", () => {
    const antes = k([co({ parte: 30 })]);
    expect(mudouDestino(antes, k([co({ parte: 30 })]))).toBe(false);
    expect(mudouDestino(antes, { ...antes, proprietario: { ...ana, pix: "ANA@pix" } })).toBe(false);
    expect(mudouDestino(antes, { ...antes, proprietario: { ...ana, pix: "outra@pix" } })).toBe(true);
    expect(mudouDestino(antes, { ...antes, proprietario: { ...ana, pix: "" } })).toBe(true);
    expect(mudouDestino(antes, k([co({ parte: 31 })]))).toBe(true);
    expect(mudouDestino(antes, k([co({ parte: 30, pix: "beto@pix" })]))).toBe(true);
    expect(mudouDestino(antes, k())).toBe(true);
    expect(mudouDestino({ proprietario: { ...ana, pix: "" } }, k())).toBe(false);
    expect(mudouDestino(undefined, k())).toBe(false);
  });
  it("a conta no banco conta no destino tanto quanto a chave", () => {
    const conta = (p: Partial<ContaPagamento> = {}): ContaPagamento => ({
      id: "b1",
      tipo: "corrente",
      banco: "756",
      agencia: "1234",
      agenciaDv: "5",
      conta: "98765",
      contaDv: "4",
      pixTipo: "",
      pix: "",
      ...p,
    });
    const com = (...contas: ContaPagamento[]) => ({ proprietario: { ...ana, pix: undefined, contas } });
    const antes = com(conta());
    expect(donosDe(antes)).toMatchObject([{ pix: "", conta: "756 - Sicoob, agência 1234-5, conta corrente 98765-4" }]);
    // observação, conta reserva e a mesma conta escrita de outro jeito não mudam nada
    expect(mudouDestino(antes, com(conta({ obs: "conta nova" }), conta({ id: "b2", conta: "1" })))).toBe(false);
    expect(mudouDestino(antes, com(conta({ conta: "98765-4", contaDv: "" })))).toBe(false);
    // tudo o que leva o dinheiro para outro lugar, sim
    for (const p of [
      { banco: "001" },
      { agencia: "4321" },
      { conta: "98766" },
      { contaDv: "0" },
      { tipo: "poupanca" as const },
      { inativa: true },
      { pixTipo: "email" as const, pix: "x@exemplo.com" },
    ])
      expect(mudouDestino(antes, com(conta(p))), JSON.stringify(p)).toBe(true);
    expect(mudouDestino(antes, com(conta({ id: "b2", conta: "1" }), conta()))).toBe(true);
    expect(mudouDestino(antes, com())).toBe(true);
    // a primeira conta de quem não tinha nenhuma não pede senha
    expect(mudouDestino(com(), antes)).toBe(false);
    // passar a chave antiga para o cadastro novo não é mudança
    expect(mudouDestino(k(), com({ ...conta(), banco: "", agencia: "", conta: "", pixTipo: "email", pix: "ana@pix" }))).toBe(false);
    // coproprietário com conta própria recebe nela; sem conta, na do principal
    const [, beto, caio] = donosDe({ ...antes, coproprietarios: [co({ parte: 20, contas: [conta({ conta: "555", contaDv: "" })] }), co({ id: "c2", nome: "Caio", parte: 20 })] });
    expect(beto.conta).toContain("555");
    expect(caio.conta).toContain("98765-4");
    expect(partesDoRepasse({ status: "aprovado", liquido: 1000 } as Repasse, antes)).toEqual([
      { id: "principal", nome: "Ana Teste", pix: "", conta: "756 - Sicoob, agência 1234-5, conta corrente 98765-4", valor: 1000 },
    ]);
  });
  it("destino mudado depois da aprovação pede aprovação de novo", () => {
    const r = { status: "aprovado", aprovado: { em: "2026-12-10T10:00:00.000Z", por: "V" } } as Repasse;
    expect(mudouDepoisDeAprovar(r, { pixMudou: { em: "2026-12-11T10:00:00.000Z" } })).toBe(true);
    expect(mudouDepoisDeAprovar(r, { pixMudou: { em: "2026-12-09T10:00:00.000Z" } })).toBe(false);
    expect(mudouDepoisDeAprovar(r, {})).toBe(false);
    expect(mudouDepoisDeAprovar({ ...r, status: "pago" }, { pixMudou: { em: "2026-12-11T10:00:00.000Z" } })).toBe(false);
  });
  it("não deixa salvar nome vazio nem partes acima de 100%", () => {
    expect(faltaNosDonos([])).toEqual([]);
    expect(faltaNosDonos([co({ nome: " " })])).toEqual(["nome do coproprietário"]);
    expect(faltaNosDonos([co({ parte: 60 }), co({ id: "c2", parte: 41 })])).toEqual(["as partes dos coproprietários passam de 100%"]);
    expect(faltaNosDonos([co({ parte: 60 }), co({ id: "c2", parte: 40 })])).toEqual([]);
    expect(faltaNosDonos([co({ soRecebe: true })])).toEqual(["a parte de quem só recebe"]);
    expect(faltaNosOcupantes([{ id: "o1", nome: "", doc: "" }])).toEqual(["nome do ocupante"]);
    expect(faltaNosOcupantes()).toEqual([]);
  });
  it("quem só recebe não assina o contrato", () => {
    const cs = [co({ parte: 50, doc: CPF }), co({ id: "c2", nome: "Só Recebe", soRecebe: true, parte: 10 })];
    expect(coproprietariosDe(k(cs)).map((c) => c.id)).toEqual(["c1"]);
    expect(textoCoproprietarios(k(cs))).toBe("Beto Teste, CPF 529.982.247-25 (50%)");
    expect(
      textoOcupantes({
        ocupantes: [
          { id: "o", nome: "Lia Teste", doc: "", vinculo: "filha" },
          { id: "p", nome: " ", doc: "" },
        ],
      }),
    ).toBe("Lia Teste (filha)");
  });
});

describe("imposto de renda retido pelo inquilino empresa", () => {
  const empresa = { nome: "Empresa Teste", doc: CNPJ, tel: "", email: "" };
  it("segue a tabela mensal", () => {
    expect(irDaTabela(2000)).toBe(0);
    expect(irDaTabela(2428.8)).toBe(0);
    expect(irDaTabela(2500)).toBe(5.34);
    expect(irDaTabela(3000)).toBe(55.84);
    expect(irDaTabela(4500)).toBe(337.01);
    expect(irDaTabela(5000)).toBe(466.27);
  });
  it("a redução é inteira até 5.000, cai até 7.350 e some acima disso", () => {
    expect(reducaoDoMes(3000)).toBe(312.89);
    expect(reducaoDoMes(5000)).toBe(312.89);
    expect(reducaoDoMes(6000)).toBe(179.75);
    expect(reducaoDoMes(7350)).toBe(0);
    // a fórmula daria negativo e aumentaria o imposto
    expect(reducaoDoMes(7400)).toBe(0);
    expect(reducaoDoMes(20000)).toBe(0);
  });
  it("exemplos do contador: 24,12 pelas deduções e zero pelo desconto simplificado", () => {
    // aluguel de 5.000 com taxa de 500
    expect(arred(irDaTabela(4500) - reducaoDoMes(5000))).toBe(24.12);
    expect(arred(irDaTabela(4392.8) - reducaoDoMes(5000))).toBe(0);
    expect(irDoMes(5000, 500)).toBe(0);
  });
  it("fica com a dedução que dá menos imposto, sem somar as duas", () => {
    // sem dedução, 607,20 fixos: 876,79 da tabela menos 33,29 da redução
    expect(irDoMes(7100, 0)).toBe(843.5);
    expect(irDoMes(7100, 607.2)).toBe(843.5);
    expect(irDoMes(7100, 710)).toBe(815.23);
    // acima de 7.350 não há redução
    expect(irDoMes(10000, 1000)).toBe(1566.27);
  });
  it("até R$ 10 não retém, e a redução nunca deixa imposto negativo", () => {
    // R$ 7,16 fica com o dono; R$ 10,74 já se retém
    expect(irDoMes(5020, 0)).toBe(0);
    expect(irDoMes(5030, 0)).toBe(10.74);
    expect(irDoMes(2000, 0)).toBe(0);
    expect(irDoMes(300, 500)).toBe(0);
  });
  it("só empresa que aluga de pessoa física retém, e cada dono pela parte dele", () => {
    const de = (p: object) => ({ inquilino: empresa, proprietario: ana, ...p }) as Contrato;
    expect(podeReter(de({ inquilino: { ...empresa, doc: CPF } }))).toBe(false);
    expect(podeReter(de({ proprietario: { ...ana, doc: CNPJ } }))).toBe(false);
    expect(irrfSugerido(de({}), 6000, 1000)).toBe(286.52);
    expect(irrfSugerido(de({ inquilino: { ...empresa, doc: CPF } }), 6000, 1000)).toBe(0);
    // dois donos pela metade: cada um com 6.000 e a redução dele
    expect(irrfSugerido(de({ coproprietarios: [co({ parte: 50, doc: CPF })] }), 12000, 2000)).toBe(573.04);
    // a metade da empresa não retém
    expect(irrfSugerido(de({ coproprietarios: [co({ parte: 50, doc: CNPJ })] }), 12000, 2000)).toBe(286.52);
    expect(irrfSugerido(de({}), 300, 500)).toBe(0);
  });
  it("quem só recebe não declara: a parte dele volta para o principal", () => {
    expect(donosFiscais(k([co({ soRecebe: true, parte: 30 }), co({ id: "c2", parte: 20 })]) as Contrato).map((d) => [d.id, d.parte])).toEqual([
      ["principal", 80],
      ["c2", 20],
    ]);
    expect(donosFiscais(k([co({ soRecebe: true, parte: 100 })]) as Contrato).map((d) => [d.id, d.parte])).toEqual([["principal", 100]]);
  });
  it("a DIMOB sai com uma linha por dono, sem sobrar centavo", () => {
    const contrato = {
      id: "a1",
      codigo: "L1",
      imovel: "Ap 1",
      endereco: "Rua de teste, 1",
      cep: "75000000",
      cidade: "Anápolis",
      uf: "GO",
      proprietario: ana,
      inquilino: { ...empresa, doc: CPF },
      coproprietarios: [co({ parte: 33.33, doc: CPF })],
    } as Contrato;
    const c = {
      id: "f",
      contratoId: "a1",
      comp: "2026-03",
      vencimento: "2026-03-10",
      aluguel: 1000,
      encargos: 0,
      extra: 0,
      extraMotivo: "",
      avisos: [],
      pagoEm: "2026-03-10",
    } as Cobranca;
    const r = { contratoId: "a1", comp: "2026-03", bruto: 1000, taxa: 100, irrf: 50, lancamentosDimob: -10.01 } as Repasse;
    const l = linhasDimob([contrato], [c], [r], "2026");
    expect(l.map((x) => x.dono.nome)).toEqual(["Ana Teste", "Beto Teste"]);
    expect(l[1].total).toEqual({ aluguel: 329.96, comissao: 33.33, imposto: 16.67 });
    expect(l[0].total.aluguel + l[1].total.aluguel).toBeCloseTo(989.99, 2);
    expect(l[0].total.comissao + l[1].total.comissao).toBeCloseTo(100, 2);
    // sem a parte preenchida, o aluguel inteiro sai no nome do principal: a tela avisa
    expect(linhasDimob([{ ...contrato, coproprietarios: [co({ doc: CPF })] }], [c], [r], "2026")[0].pendencias).toContain("a parte (%) de Beto Teste");
  });
});
