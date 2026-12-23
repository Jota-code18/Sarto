import { pedirBoleto } from "@/componentes/ligacoes";
import { boletoAberto } from "@/lib/boletos";
import { brComp, type Dia, hoje } from "@/lib/datas";
import { partesDoRepasse } from "@/lib/donos";
import { brl } from "@/lib/formato";
import { calcularRepasse, idDoRepasse } from "@/lib/locacao";
import { acao, useSarto } from "@/lib/store";
import type { Cobranca, Contrato, Repasse } from "@/lib/tipos";

/** O que se faz com faturas e repasses, igual na tela de cobranças, na gaveta da fatura e nas aprovações. */
const contrato = (id: string): Contrato | undefined => useSarto.getState().dados.contratos.find((k) => k.id === id);

/**
 * O boleto aberto sai de circulação antes de a fatura mudar de estado, para ninguém pagar duas vezes.
 * "pago": o banco disse que ele já foi pago, e a baixa já entrou.
 */
async function tirarBoleto(c: Cobranca, motivo: string): Promise<"livre" | "pago" | { erro: string }> {
  const b = boletoAberto(useSarto.getState().dados.boletos, c.id);
  if (!b) return "livre";
  const r = await pedirBoleto("baixar", b.id, motivo);
  if (r.boleto?.situacao === "pago") return "pago";
  return r.boleto?.situacao === "baixado" ? "livre" : { erro: r.erro ?? "Não consegui dar baixa no boleto" };
}

export interface Pagamento {
  pagoEm: Dia;
  valorPago: number;
  descontos: number;
  motivo: string;
}
/** Dá baixa e calcula o repasse. O mesmo mês nunca ganha dois repasses: o id dele é o do contrato com o mês. */
export async function darBaixa(c: Cobranca, p: Pagamento): Promise<"feita" | "banco"> {
  const boleto = await tirarBoleto(c, "pago por outro meio");
  if (boleto === "pago") return "banco";
  const { salvar, registrar, avisar } = acao();
  const { dados, regras } = useSarto.getState();
  const k = contrato(c.contratoId);
  const paga = { ...c, pagoEm: p.pagoEm, valorPago: p.valorPago };
  salvar("cobrancas", paga);
  if (k && !dados.repasses.some((r) => r.contratoId === k.id && r.comp === c.comp)) {
    const conta = dados.contasInquilino.find((x) => x.contratoId === k.id && x.comp === c.comp);
    salvar("repasses", calcularRepasse(paga, k, regras, p.descontos, p.motivo, idDoRepasse(k.id, c.comp), conta));
  }
  registrar("Locação", `deu baixa em ${brl(p.valorPago)} de ${k?.inquilino.nome ?? ""}`);
  if (typeof boleto === "object") avisar(`Baixa feita, mas o boleto segue aberto no Sicoob: ${boleto.erro}`, "erro");
  return "feita";
}

/** Cancela a fatura. Com boleto aberto que o banco não deixou baixar, ela não é cancelada: ainda poderia ser paga. */
export async function cancelarFatura(c: Cobranca, motivo: string): Promise<boolean> {
  const { mudar, registrar, avisar, feito } = acao();
  const boleto = await tirarBoleto(c, "fatura cancelada");
  if (boleto === "pago") {
    avisar("O boleto já tinha sido pago: a baixa entrou e a fatura não foi cancelada.", "erro");
    return false;
  }
  if (typeof boleto === "object") {
    avisar(`A fatura não foi cancelada, porque o boleto dela segue aberto: ${boleto.erro}`, "erro");
    return false;
  }
  mudar("cobrancas", c.id, { cancelada: { ...feito(), motivo } });
  registrar("Locação", `cancelou a fatura de ${brComp(c.comp)} de ${contrato(c.contratoId)?.inquilino.nome ?? ""}${motivo ? `: ${motivo}` : ""}`);
  return true;
}
export function reativarFatura(c: Cobranca) {
  const { salvar, registrar } = acao();
  const { cancelada: _, ...resto } = c;
  salvar("cobrancas", resto);
  registrar("Locação", `reativou a fatura de ${brComp(c.comp)} de ${contrato(c.contratoId)?.inquilino.nome ?? ""}`);
}

export function aprovarRepasse(r: Repasse) {
  const { mudar, registrar, feito } = acao();
  mudar("repasses", r.id, { status: "aprovado", aprovado: feito() });
  registrar("Locação", `aprovou repasse de ${brl(r.liquido)} (${contrato(r.contratoId)?.imovel ?? ""})`);
}
export function programarRepasse(r: Repasse, para: Dia) {
  const { mudar, registrar, feito } = acao();
  mudar("repasses", r.id, { programado: { ...feito(), para } });
  registrar("Locação", `programou repasse de ${brl(r.liquido)} (${contrato(r.contratoId)?.imovel ?? ""})`);
}
/** Marca pago e guarda quem recebeu, em qual chave e quanto: mudar o Pix depois não muda o que já foi feito */
export function pagarRepasse(r: Repasse) {
  const { mudar, registrar } = acao();
  const k = contrato(r.contratoId);
  mudar("repasses", r.id, { status: "pago", pagoEm: hoje(), ...(k && r.liquido > 0 ? { partes: partesDoRepasse(r, k) } : {}) });
  registrar("Locação", `marcou pago o repasse de ${brl(r.liquido)} (${k?.imovel ?? ""})`);
}
