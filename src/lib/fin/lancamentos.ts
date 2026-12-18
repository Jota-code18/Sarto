import { maisComp } from "../datas";
import { somar } from "./dinheiro";
import { saldoLido } from "./plano";
import type { Area, Conta, Evento, Partida, Titulo } from "./tipos";

/**
 * Regras de lançamento: cada acontecimento vira um evento cujas partidas somam zero. O que sai de
 * uma conta entra em outra. Positivo é débito (dinheiro e despesa crescem), negativo é crédito.
 * Rodam no servidor; o banco confere de novo o equilíbrio e o mês fechado (migração 0018).
 */

export class LancamentoInvalido extends Error {}

const CONTA_ACRESCIMO_PAGO = "multas-juros-pagos";
const CONTA_ACRESCIMO_RECEBIDO = "juros-multas-recebidos";
const CONTA_DESCONTO_OBTIDO = "descontos-obtidos";
const CONTA_DESCONTO_CONCEDIDO = "descontos-concedidos";
export const CONTA_SALDOS_INICIAIS = "saldos-iniciais";
export const CONTA_A_CLASSIFICAR = "a-classificar";
const PREFIXO_CLASSIFICAR = "classificar:";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-\d{2}$/;
const novoId = () => crypto.randomUUID();

/**
 * O mês em que o fato conta no resultado: o dele ou, se ele já está fechado, o primeiro mês aberto,
 * marcado "referente" ao mês original. Assim a conta de novembro paga em dezembro entra em dezembro
 * como "ref. nov" e nenhum mês fechado muda.
 */
export function mesQueConta(mes: string, fechadoAte?: string): { competencia: string; referente?: string } {
  const aberto = fechadoAte ? maisComp(fechadoAte, 1) : mes;
  return mes >= aberto ? { competencia: mes } : { competencia: aberto, referente: mes };
}

/** O que impede o evento de entrar no livro; vazio quando está tudo certo */
export function conferirEvento(e: Evento, contas: Conta[], fechadoAte?: string): string[] {
  const erros: string[] = [];
  const porId = new Map(contas.map((c) => [c.id, c]));
  if (!DIA.test(e.data)) erros.push("Data inválida");
  if (!MES.test(e.competencia)) erros.push("Mês de competência inválido");
  if (fechadoAte && e.data.slice(0, 7) <= fechadoAte) erros.push(`O caixa até ${fechadoAte} está fechado`);
  if (fechadoAte && e.competencia <= fechadoAte) erros.push(`O resultado até ${fechadoAte} está fechado`);
  if (e.partidas.length < 2) erros.push("Um lançamento precisa de pelo menos duas contas");
  for (const p of e.partidas) {
    if (!Number.isSafeInteger(p.valor) || p.valor === 0) erros.push(`Valor inválido na conta ${p.contaId}`);
    const conta = porId.get(p.contaId);
    if (!conta) erros.push(`Conta ${p.contaId} não existe`);
    else if (!conta.ativa) erros.push(`Conta ${conta.nome} está desativada`);
  }
  if (!erros.length && somar(e.partidas.map((p) => p.valor)) !== 0) erros.push("O que sai não bate com o que entra");
  return erros;
}

function pronto(e: Evento, contas: Conta[], fechadoAte?: string): Evento {
  const erros = conferirEvento(e, contas, fechadoAte);
  if (erros.length) throw new LancamentoInvalido(erros.join("; "));
  return e;
}

const inteiroPositivo = (v: number | undefined, nome: string) => {
  const x = v ?? 0;
  if (!Number.isSafeInteger(x) || x < 0) throw new LancamentoInvalido(`${nome} inválido`);
  return x;
};

export interface Baixa {
  /** banco de onde saiu ou para onde entrou (ou o cartão, numa despesa paga no cartão) */
  contaId: string;
  data: string;
  juros?: number;
  multa?: number;
  desconto?: number;
  por: string;
  chave?: string;
  id?: string;
}

/**
 * Baixa de um título: pagar tira do banco e lança cada parte na conta dela; receber faz o
 * contrário. Juros e multa vão para a conta de acréscimos, desconto para a de descontos.
 */
export function baixar(t: Titulo, b: Baixa, contas: Conta[], fechadoAte?: string): Evento {
  if (t.situacao !== "aberto") throw new LancamentoInvalido("Este título não está em aberto");
  if (t.lado === "pagar" && !t.aprovado) throw new LancamentoInvalido("Falta a aprovação antes de pagar");
  const origem = contas.find((c) => c.id === b.contaId);
  if (!origem || (origem.tipo !== "banco" && !(origem.tipo === "cartao" && t.lado === "pagar"))) throw new LancamentoInvalido("Escolha o banco (ou o cartão, numa despesa)");
  if (somar(t.partes.map((p) => p.valor)) !== t.valor) throw new LancamentoInvalido("As partes do título não somam o valor dele");
  const acrescimo = inteiroPositivo(b.juros, "Juros") + inteiroPositivo(b.multa, "Multa");
  const desconto = inteiroPositivo(b.desconto, "Desconto");
  const total = t.valor + acrescimo - desconto;
  if (total <= 0) throw new LancamentoInvalido("O desconto não pode zerar a conta");
  const s = t.lado === "pagar" ? 1 : -1;
  const partidas: Partida[] = [
    ...t.partes.map((p) => ({ contaId: p.contaId, valor: s * p.valor })),
    ...(acrescimo ? [{ contaId: t.lado === "pagar" ? CONTA_ACRESCIMO_PAGO : CONTA_ACRESCIMO_RECEBIDO, valor: s * acrescimo }] : []),
    ...(desconto ? [{ contaId: t.lado === "pagar" ? CONTA_DESCONTO_OBTIDO : CONTA_DESCONTO_CONCEDIDO, valor: -s * desconto }] : []),
    { contaId: b.contaId, valor: -s * total },
  ];
  return pronto(
    {
      id: b.id ?? novoId(),
      tipo: "baixa",
      data: b.data,
      ...mesQueConta(t.competencia, fechadoAte),
      descricao: t.descricao,
      area: t.area,
      partidas,
      tituloId: t.id,
      ...(t.vinculos?.length ? { vinculos: t.vinculos } : {}),
      ...(b.chave ? { chave: b.chave } : {}),
      por: b.por,
    },
    contas,
    fechadoAte,
  );
}

interface Base {
  data: string;
  por: string;
  descricao?: string;
  id?: string;
  chave?: string;
}

const tipoDe = (contas: Conta[], id: string) => contas.find((c) => c.id === id)?.tipo;

/** Dinheiro de um banco da Sarto para outro: não é receita nem despesa */
export function transferir(de: string, para: string, valor: number, x: Base, contas: Conta[], fechadoAte?: string): Evento {
  if (de === para) throw new LancamentoInvalido("Escolha duas contas diferentes");
  if (tipoDe(contas, de) !== "banco" || tipoDe(contas, para) !== "banco") throw new LancamentoInvalido("Transferência é entre bancos da Sarto");
  inteiroPositivo(valor, "Valor");
  return pronto(
    {
      id: x.id ?? novoId(),
      tipo: "transferencia",
      data: x.data,
      ...mesQueConta(x.data.slice(0, 7), fechadoAte),
      descricao: x.descricao ?? "Transferência entre contas",
      area: "administrativo",
      partidas: [
        { contaId: para, valor },
        { contaId: de, valor: -valor },
      ],
      ...(x.chave ? { chave: x.chave } : {}),
      por: x.por,
    },
    contas,
    fechadoAte,
  );
}

/** Compra no cartão: a despesa entra no mês da compra; a dívida do cartão cresce até a fatura ser paga */
export function compraNoCartao(cartaoId: string, contaId: string, valor: number, area: Area, x: Base, contas: Conta[], fechadoAte?: string): Evento {
  if (tipoDe(contas, cartaoId) !== "cartao") throw new LancamentoInvalido("Escolha o cartão");
  inteiroPositivo(valor, "Valor");
  return pronto(
    {
      id: x.id ?? novoId(),
      tipo: "compra_cartao",
      data: x.data,
      ...mesQueConta(x.data.slice(0, 7), fechadoAte),
      descricao: x.descricao ?? "Compra no cartão",
      area,
      partidas: [
        { contaId, valor },
        { contaId: cartaoId, valor: -valor },
      ],
      ...(x.chave ? { chave: x.chave } : {}),
      por: x.por,
    },
    contas,
    fechadoAte,
  );
}

/** O dinheiro do empréstimo entrou no banco: a dívida nasce do mesmo tamanho; não é receita */
export function entradaDeEmprestimo(bancoId: string, emprestimoId: string, valor: number, x: Base, contas: Conta[], fechadoAte?: string): Evento {
  if (tipoDe(contas, bancoId) !== "banco" || tipoDe(contas, emprestimoId) !== "emprestimo") throw new LancamentoInvalido("Escolha o banco e o empréstimo");
  inteiroPositivo(valor, "Valor");
  return pronto(
    {
      id: x.id ?? novoId(),
      tipo: "entrada_emprestimo",
      data: x.data,
      ...mesQueConta(x.data.slice(0, 7), fechadoAte),
      descricao: x.descricao ?? "Entrada do empréstimo",
      area: "administrativo",
      partidas: [
        { contaId: bancoId, valor },
        { contaId: emprestimoId, valor: -valor },
      ],
      ...(x.chave ? { chave: x.chave } : {}),
      por: x.por,
    },
    contas,
    fechadoAte,
  );
}

/**
 * Saldos de partida no dia do corte: quanto há em cada banco e quanto se deve em cada cartão ou
 * empréstimo, como a pessoa lê (dívida positiva). A diferença vai para "Saldos iniciais".
 */
export function abertura(saldos: { contaId: string; valor: number }[], x: Base, contas: Conta[]): Evento {
  const partidas: Partida[] = [];
  for (const s of saldos) {
    if (!Number.isSafeInteger(s.valor)) throw new LancamentoInvalido("Saldo inválido");
    if (s.valor === 0) continue;
    const conta = contas.find((c) => c.id === s.contaId);
    if (!conta) throw new LancamentoInvalido(`Conta ${s.contaId} não existe`);
    // o saldo lido volta a ser débito ou crédito pela natureza da conta
    partidas.push({ contaId: conta.id, valor: saldoLido(conta, s.valor) });
  }
  const resto = -somar(partidas.map((p) => p.valor));
  if (resto) partidas.push({ contaId: CONTA_SALDOS_INICIAIS, valor: resto });
  return pronto(
    {
      id: x.id ?? novoId(),
      tipo: "abertura",
      data: x.data,
      competencia: x.data.slice(0, 7),
      descricao: x.descricao ?? "Saldos de partida",
      area: "administrativo",
      partidas,
      por: x.por,
    },
    contas,
  );
}

/** Desfaz um evento sem apagar nada: as mesmas contas, com o sinal trocado, no mês aberto */
export function estornar(e: Evento, x: Base, contas: Conta[], fechadoAte?: string): Evento {
  if (e.tipo === "estorno") throw new LancamentoInvalido("Estorno não se estorna: lance de novo o que valia");
  return pronto(
    {
      id: x.id ?? novoId(),
      tipo: "estorno",
      data: x.data,
      ...mesQueConta(e.competencia, fechadoAte),
      descricao: x.descricao ?? `Estorno: ${e.descricao}`,
      area: e.area,
      partidas: e.partidas.map((p) => ({ contaId: p.contaId, valor: -p.valor })),
      ...(e.tituloId ? { tituloId: e.tituloId } : {}),
      estorna: e.id,
      por: x.por,
    },
    contas,
    fechadoAte,
  );
}

/** Quanto do evento ficou em "a classificar": positivo saiu do banco, negativo entrou; 0 quando nada */
const aClassificarEm = (e: Evento) => e.partidas.filter((p) => p.contaId === CONTA_A_CLASSIFICAR).reduce((a, p) => a + p.valor, 0);

/** O movimento que esta classificação resolve (a chave guarda o id dele) */
const movimentoDe = (e: Evento) => (e.chave?.startsWith(PREFIXO_CLASSIFICAR) ? e.chave.slice(PREFIXO_CLASSIFICAR.length).split(":")[0] : undefined);

/** A categoria serve para o movimento: saída nunca vira receita, entrada nunca vira despesa; banco, cartão e abertura não */
export function podeClassificarEm(c: Conta, valor: number): boolean {
  if (!c.ativa || c.id === CONTA_A_CLASSIFICAR || c.id === CONTA_SALDOS_INICIAIS) return false;
  if (c.tipo !== "comum" && c.tipo !== "terceiros" && c.tipo !== "emprestimo") return false;
  return valor > 0 ? c.natureza !== "receita" : c.natureza !== "despesa";
}

export interface Classificacao {
  contaId: string;
  /** o lançamento que classificou: estornar ele devolve o movimento para "a classificar" */
  eventoId: string;
}

/** Cada movimento que passou por "a classificar": a categoria em que ficou, ou null enquanto falta */
export function classificacoes(eventos: Evento[]): Map<string, Classificacao | null> {
  const estornados = new Set(eventos.flatMap((e) => (e.estorna ? [e.estorna] : [])));
  const feitas = new Map<string, Classificacao>();
  for (const e of eventos) {
    const de = movimentoDe(e);
    const conta = e.partidas.find((p) => p.contaId !== CONTA_A_CLASSIFICAR)?.contaId;
    if (de && conta && !estornados.has(e.id)) feitas.set(de, { contaId: conta, eventoId: e.id });
  }
  const r = new Map<string, Classificacao | null>();
  for (const e of eventos) if (e.tipo !== "estorno" && !movimentoDe(e) && !estornados.has(e.id) && aClassificarEm(e) !== 0) r.set(e.id, feitas.get(e.id) ?? null);
  return r;
}

/**
 * Tira um movimento do extrato de "a classificar" e põe na categoria: o banco não muda, só o que o
 * dinheiro foi. Conta no mês do movimento (ou no primeiro aberto, marcado). A chave leva o pedido,
 * então repetir o mesmo pedido não lança duas vezes, e um estorno deixa classificar de novo.
 */
export function classificar(e: Evento, para: { contaId: string; area: Area; descricao?: string }, x: Base & { pedido: string }, contas: Conta[], fechadoAte?: string): Evento {
  const valor = aClassificarEm(e);
  if (!valor || movimentoDe(e) || e.tipo === "estorno") throw new LancamentoInvalido("Este movimento não está a classificar");
  const c = contas.find((k) => k.id === para.contaId);
  if (!c || !podeClassificarEm(c, valor)) throw new LancamentoInvalido(valor > 0 ? "Escolha uma categoria de saída" : "Escolha uma categoria de entrada");
  const aberto = !fechadoAte || e.data.slice(0, 7) > fechadoAte;
  return pronto(
    {
      id: x.id ?? novoId(),
      tipo: "ajuste",
      data: aberto ? e.data : x.data,
      ...mesQueConta(e.referente ?? e.competencia, fechadoAte),
      descricao: para.descricao ?? e.descricao,
      area: para.area,
      partidas: [
        { contaId: c.id, valor },
        { contaId: CONTA_A_CLASSIFICAR, valor: -valor },
      ],
      chave: `${PREFIXO_CLASSIFICAR}${e.id}:${x.pedido}`,
      por: x.por,
    },
    contas,
    fechadoAte,
  );
}
