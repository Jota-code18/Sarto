import { describe, expect, it } from "vitest";
import type { ComissaoLancada } from "./fin/comissao";
import { prazosDaSemana, resultadoDoLancamento } from "./resultadoLancamento";
import type { Empreendimento, ReservaLancamento } from "./tipos";

// empreendimento, pessoas e valores inventados
const AGORA = "2026-12-10T15:00:00.000Z";
const HOJE = "2026-12-10";
const e: Empreendimento = { id: "e1", nome: "Torre Teste", incorporadora: "Construtora Teste", obs: "", criadoEm: "2026-12-01" };
const r = (id: string, x: Partial<ReservaLancamento> = {}): ReservaLancamento => ({
  id,
  empreendimento: "e1",
  unidade: id.slice(1),
  cliente: `Cliente ${id}`,
  cpf: "",
  telefone: "",
  email: "",
  vaga: "",
  opcao: "",
  obs: "",
  criadoEm: "2026-12-10",
  versao: "",
  bloco: "",
  colunas: ["Valor final"],
  valores: [200000],
  bloqueioEm: "2026-12-10T12:00:00.000Z",
  ...x,
});
const feito = { em: "2026-12-09T12:00:00.000Z", por: "Igor" };
const parcela = (x: Partial<ComissaoLancada> = {}): ComissaoLancada => ({
  vencimento: "2026-12-15",
  valor: 500000,
  recebida: false,
  repasses: [
    { papel: "corretor", nome: "Ana", valor: 300000, pago: false },
    { papel: "gestor", nome: "Igor", valor: 50000, pago: false },
  ],
  ...x,
});
const corretores = [
  { id: "c1", nome: "Ana" },
  { id: "c2", nome: "Beto" },
];
const reservas = [
  r("r1", { corretorId: "c1" }),
  r("r2", { corretorId: "c1", confirmada: feito, promessaEm: "2026-12-09" }),
  r("r3", { corretorId: "c2", valores: [600000], confirmada: feito }),
  r("r4", { filaEm: AGORA, corretorId: "c2" }),
  r("r5", { encerrada: { ...feito, motivo: "Cliente desistiu" }, corretorId: "c2" }),
  r("r6"),
  r("r7", { empreendimento: "outro", corretorId: "c1" }),
];

describe("resultado do lançamento", () => {
  const lancadas = { r2: [parcela({ recebida: true }), parcela({ vencimento: "2027-01-15" })] };
  // calculado dentro de cada teste: fora dele, a mutação não sabe quem confere
  const ver = () => resultadoDoLancamento(e, reservas, corretores, lancadas, AGORA);
  it("conta só as reservas ativas deste lançamento, por situação", () => {
    const x = ver();
    expect(x.etapas).toEqual([
      { situacao: "bloqueada", reservas: 2, vgv: 400000 },
      { situacao: "confirmada", reservas: 1, vgv: 600000 },
      { situacao: "promessa", reservas: 1, vgv: 200000 },
    ]);
    expect(x.vgv).toBe(1200000);
  });
  it("a comissão prevista é das que ainda não foram lançadas; as outras vêm do financeiro", () => {
    const x = ver();
    expect(x.comissao).toEqual({ prevista: 5000000, aReceber: 500000, recebida: 500000 });
    expect(x.sarto).toEqual({ prevista: 1500000, aReceber: 150000, recebida: 150000 });
  });
  it("por corretor, a parte dele e o que entrou e ainda não foi pago", () => {
    expect(ver().corretores).toEqual([
      { id: "c2", nome: "Beto", reservas: 1, vgv: 600000, prevista: 1800000, aReceber: 0, recebida: 0, aPagar: 0 },
      { id: "c1", nome: "Ana", reservas: 2, vgv: 400000, prevista: 600000, aReceber: 300000, recebida: 300000, aPagar: 300000 },
      { id: "", nome: "Sem corretor na ficha", reservas: 1, vgv: 200000, prevista: 600000, aReceber: 0, recebida: 0, aPagar: 0 },
    ]);
    const paga = { r2: [parcela({ recebida: true, repasses: [{ papel: "corretor", nome: "Ana", valor: 300000, pago: true }] })] };
    expect(resultadoDoLancamento(e, reservas, corretores, paga, AGORA).corretores.find((c) => c.id === "c1")).toMatchObject({ recebida: 300000, aPagar: 0 });
  });
  it("a comissão de uma venda encerrada continua contando, sem voltar para o VGV", () => {
    const y = resultadoDoLancamento(e, [reservas[4]], corretores, { r5: [parcela({ recebida: true })] }, AGORA);
    expect(y.vgv).toBe(0);
    expect(y.comissao).toEqual({ prevista: 0, aReceber: 0, recebida: 500000 });
    expect(y.corretores).toEqual([expect.objectContaining({ id: "c2", reservas: 0, vgv: 0, recebida: 300000 })]);
  });
});

describe("prazos da semana", () => {
  const emp: Empreendimento = { ...e, registroAte: "2026-12-16", registradoEm: undefined };
  it("bloqueio, comprovante, comissão e registro, do mais antigo ao mais novo", () => {
    const lancadas = { r2: [parcela({ vencimento: "2026-12-01" }), parcela({ vencimento: "2026-12-17" }), parcela({ vencimento: "2026-12-18" }), parcela({ recebida: true })] };
    expect(prazosDaSemana(emp, reservas, lancadas, AGORA, HOJE).map((p) => [p.dia, p.texto, p.reserva])).toEqual([
      ["2026-12-01", "Comissão a receber: unidade 2", "r2"],
      ["2026-12-11", "Comprovante do pagamento: unidade 3, Cliente r3", "r3"],
      ["2026-12-11", "Fim do bloqueio: unidade 1, Cliente r1", "r1"],
      ["2026-12-11", "Fim do bloqueio: unidade 6, Cliente r6", "r6"],
      ["2026-12-16", "Registro da incorporação", undefined],
      ["2026-12-17", "Comissão a receber: unidade 2", "r2"],
    ]);
  });
  it("depois do registro, a assinatura da promessa entra no lugar do prazo dele", () => {
    const p = prazosDaSemana(
      { ...emp, registradoEm: "2026-12-04" },
      [reservas[1], { ...reservas[2], docs: { comprovante: { chave: "a", nome: "x.pdf", em: AGORA, por: "Igor" } } } as ReservaLancamento],
      {},
      AGORA,
      HOJE,
    );
    expect(p.map((x) => x.texto)).toEqual([]);
    const semPagamento = prazosDaSemana({ ...emp, registradoEm: "2026-12-04" }, [reservas[2]], {}, AGORA, "2026-12-15");
    expect(semPagamento.map((x) => [x.dia, x.texto])).toEqual([
      ["2026-12-11", "Comprovante do pagamento: unidade 3, Cliente r3"],
      ["2026-12-18", "Assinatura da promessa: unidade 3, Cliente r3"],
    ]);
  });
  it("sem reserva ativa, o prazo do registro não interessa", () => {
    expect(prazosDaSemana(emp, [], {}, AGORA, HOJE)).toEqual([]);
    // fila, encerrada e de outro lançamento não contam como ativas
    expect(prazosDaSemana(emp, [reservas[3], reservas[4], reservas[6]], {}, AGORA, HOJE)).toEqual([]);
  });
  it("cada prazo tem o próprio id, e o bloqueio vencido continua na lista", () => {
    const lancadas = { r2: [parcela(), parcela({ vencimento: "2026-12-16" })] };
    const ids = [
      ...prazosDaSemana({ ...emp, registradoEm: "2026-12-04" }, reservas, lancadas, "2026-12-12T15:00:00.000Z", "2026-12-12"),
      ...prazosDaSemana(emp, [reservas[0]], {}, AGORA, HOJE).slice(-1),
    ].map((p) => p.id);
    expect(ids).toEqual(["pagr3", "blor1", "blor6", "comr20", "comr21", "pror3", "registro"]);
  });
});
