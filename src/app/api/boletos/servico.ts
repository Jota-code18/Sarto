import { gravar, inserirNovos, lerColecao, lerRegras, lerUm, registrarAtividades, trocarSeIgual } from "@/lib/banco";
import { boletoDesatualizado, corpoDoBoleto, lerLiquidacao, recusaDoBoleto, valoresDoBoleto } from "@/lib/boletos";
import { agora, br, hojeNoBrasil } from "@/lib/datas";
import { descontoDoDono } from "@/lib/encargos";
import { brl, idFixo, soDigitos } from "@/lib/formato";
import { calcularRepasse, idDoRepasse, totalCobranca } from "@/lib/locacao";
import { ambienteSicoob, baixarBoleto, contaSicoob, consultarBoleto, incluirBoleto, procurarBoleto, RecusaSicoob, seuNumero } from "@/lib/sicoob";
import type { Boleto, Cobranca, ContaInquilino, Contrato, Repasse } from "@/lib/tipos";

/** O caminho do boleto no servidor: emitir uma vez só, conferir no banco e dar baixa sozinho. */
export class Recusa extends Error {
  constructor(
    public status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}
/** Um envio sem resposta só pode ser refeito depois disto: o primeiro ainda pode estar no ar */
const ESPERA_MS = 2 * 60_000;

const linha = (b: Boleto) => ({ colecao: "boletos", id: b.id, dados: b as unknown as Record<string, unknown> });
const guardar = (b: Boleto, quem: string) => gravar([{ op: "salvar", ...linha(b) }], quem);
const comHistorico = (b: Boleto, texto: string): Boleto => ({ ...b, historico: [...b.historico, { em: agora(), texto }] });
const anotar = (texto: string, quem: string) => registrarAtividades([{ area: "Locação", texto }], quem, "sicoob").catch(() => undefined);

export async function emitir(cobrancaId: string, quem: string): Promise<Boleto> {
  const c = await lerUm<Cobranca>("cobrancas", cobrancaId);
  if (!c) throw new Recusa(404, "A fatura ainda não chegou ao banco. Espere um instante e tente de novo.");
  const [k, boletos] = await Promise.all([lerUm<Contrato>("contratos", c.contratoId), lerColecao<Boleto>("boletos", "cobrancaId", c.id)]);
  if (!k) throw new Recusa(404, "Não achei o contrato desta fatura");
  const naoPode = recusaDoBoleto(c, k);
  if (naoPode) throw new Recusa(400, naoPode);
  const aberto = boletos.find((b) => b.situacao === "aberto");
  if (aberto && !boletoDesatualizado(aberto, c)) return aberto;
  if (aberto) throw new Recusa(409, "Já existe um boleto em aberto com outro valor. Dê baixa nele antes de emitir outro.");

  const ref = hojeNoBrasil();
  const v = valoresDoBoleto(c, k, ref);
  const pendente = boletos.find((b) => b.situacao === "enviando");
  if (pendente && Date.now() - Date.parse(pendente.em) < ESPERA_MS) throw new Recusa(409, "O envio anterior ainda está em andamento. Tente de novo em 2 minutos.");
  let b: Boleto = {
    id: pendente?.id ?? idFixo("bol", c.id, boletos.length + 1),
    cobrancaId: c.id,
    contratoId: k.id,
    comp: c.comp,
    ambiente: ambienteSicoob(),
    situacao: "enviando",
    ...v,
    valorFatura: totalCobranca(c),
    em: agora(),
    por: quem,
    historico: pendente?.historico ?? [],
  };
  const pronto = async (r: { nossoNumero: string; linha: string; pix: string }, texto: string) => {
    b = comHistorico({ ...b, situacao: "aberto", nossoNumero: r.nossoNumero, ...(r.linha ? { linha: r.linha } : {}), ...(r.pix ? { pix: r.pix } : {}) }, texto);
    await guardar(b, quem);
    await anotar(`emitiu boleto${b.ambiente === "teste" ? " (teste)" : ""} de ${brl(b.valor)} de ${k.inquilino.nome}`, quem);
    return b;
  };
  if (pendente) {
    const achado = await procurarBoleto(soDigitos(k.inquilino.doc), seuNumero(pendente.id));
    if (achado) {
      // vale o que foi enviado da primeira vez, não a conta de agora
      b = { ...pendente };
      return pronto(achado, "O banco confirmou o envio anterior");
    }
    // dois cliques depois da espera: só quem trocar o registro primeiro manda de novo
    if (!(await trocarSeIgual("boletos", b.id, "em", pendente.em, linha(b).dados, quem))) throw new Recusa(409, "Outra pessoa está emitindo este boleto agora");
  } else if (!(await inserirNovos([linha(b)], quem)).length) throw new Recusa(409, "Outra pessoa está emitindo este boleto agora");

  // sem resposta daqui para baixo, o registro fica "enviando" e a próxima tentativa confere antes de reenviar
  const r = await incluirBoleto(corpoDoBoleto(c, k, v, seuNumero(b.id), contaSicoob(), ref));
  if ("erros" in r) {
    b = comHistorico({ ...b, situacao: "recusado", erro: r.erros.join("; ").slice(0, 400) }, "O Sicoob recusou");
    await guardar(b, quem);
    throw new Recusa(422, `O Sicoob recusou: ${b.erro}`);
  }
  return pronto(r, `Emitido por ${quem}`);
}

/** Dá baixa na fatura e calcula o repasse, com o que o banco informou. Repetir não faz nada de novo. */
async function baixarFatura(b: Boleto, pagoEm: string, valorPago: number): Promise<string | undefined> {
  const c = await lerUm<Cobranca>("cobrancas", b.cobrancaId);
  if (!c) return "A fatura deste boleto não existe mais. Confira o pagamento.";
  if (c.cancelada) return "A fatura estava cancelada quando o pagamento entrou. Confira.";
  if (c.pagoEm && !(c.pagoEm === pagoEm && c.valorPago === valorPago)) return `A fatura já tinha baixa em ${br(c.pagoEm)}. Confira se não foi paga duas vezes.`;
  const paga: Cobranca = { ...c, pagoEm, valorPago };
  if (!c.pagoEm) await gravar([{ colecao: "cobrancas", op: "salvar", id: c.id, dados: paga as unknown as Record<string, unknown> }], "Sicoob");
  const [k, regras, contas, repasses] = await Promise.all([
    lerUm<Contrato>("contratos", c.contratoId),
    lerRegras(),
    lerColecao<ContaInquilino>("contasInquilino", "contratoId", c.contratoId),
    lerColecao<Repasse>("repasses", "contratoId", c.contratoId),
  ]);
  if (!k || repasses.some((r) => r.comp === c.comp)) return undefined;
  const conta = contas.find((x) => x.comp === c.comp);
  const dono = descontoDoDono(k, conta);
  const rep = calcularRepasse(paga, k, regras, dono.valor, dono.motivo, idDoRepasse(k.id, c.comp), conta);
  await inserirNovos([{ colecao: "repasses", id: rep.id, dados: rep as unknown as Record<string, unknown> }], "Sicoob");
  await anotar(`baixa automática de ${brl(valorPago)} de ${k.inquilino.nome}, pelo Sicoob`, "Sicoob");
  return undefined;
}

/** Pergunta ao banco como está o boleto. Pago: a fatura recebe baixa e o repasse vai para aprovação. */
export async function conferir(b: Boleto, quem: string): Promise<Boleto> {
  if (b.situacao !== "aberto" || !b.nossoNumero) return b;
  if (b.ambiente !== ambienteSicoob())
    throw new RecusaSicoob(b.ambiente === "teste" ? "Este boleto é de teste: não existe no banco de verdade" : "O painel está no ambiente de teste do Sicoob");
  const r = await consultarBoleto(b.nossoNumero);
  if (!r) throw new RecusaSicoob("O Sicoob não encontrou este boleto");
  if (/^baixado$/i.test(r.situacaoBoleto?.trim() ?? "")) {
    const novo = comHistorico({ ...b, situacao: "baixado" }, "Baixado no Sicoob");
    await guardar(novo, quem);
    return novo;
  }
  const l = lerLiquidacao(r, b, hojeNoBrasil());
  if (!l) return b;
  // boleto de teste nunca mexe no dinheiro de verdade
  const erro = b.ambiente === "producao" ? await baixarFatura(b, l.pagoEm, l.valorPago) : undefined;
  const { erro: _, ...semErro } = b;
  const novo = comHistorico(
    { ...semErro, situacao: "pago", pagoEm: l.pagoEm, valorPago: l.valorPago, ...(erro ? { erro } : {}) },
    `Pago em ${br(l.pagoEm)}: ${brl(l.valorPago)}${l.calculado ? ". Valor calculado com a multa e os juros do boleto: confira no extrato" : ""}`,
  );
  // por último: se a baixa falhar no meio, o boleto segue aberto e a próxima conferência termina
  await guardar(novo, quem);
  return novo;
}

/** Tira o boleto de circulação. Antes, confere se já não foi pago. */
export async function baixar(b: Boleto, quem: string, motivo: string): Promise<Boleto> {
  const atual = await conferir(b, quem);
  if (atual.situacao !== "aberto" || !atual.nossoNumero) return atual;
  const r = await baixarBoleto(atual.nossoNumero);
  if ("erros" in r) throw new Recusa(422, `O Sicoob recusou a baixa: ${r.erros.join("; ").slice(0, 400)}`);
  const novo = comHistorico({ ...atual, situacao: "baixado" }, motivo ? `Baixado por ${quem}: ${motivo}` : `Baixado por ${quem}`);
  await guardar(novo, quem);
  await anotar(`deu baixa no boleto de ${brl(atual.valor)} sem pagamento`, quem);
  return novo;
}
