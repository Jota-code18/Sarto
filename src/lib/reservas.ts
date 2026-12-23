import { br, brHora, type Dia, diasEntre, hojeNoBrasil, maisDiasUteis, prazo } from "./datas";
import { comDesconto, condicoesComDesconto } from "./descontos";
import { marcarSituacao, type SituacaoAoVivo, situacaoDa } from "./espelho";
import { cpfValido, novoId, soDigitos } from "./formato";
import type { Anexos, Empreendimento, Feito, ReservaLancamento, SituacaoUnidade, TabelaVendas } from "./tipos";

/** Reservas que a Sarto faz num lançamento, como na planilha: cliente, unidade, vaga, opção e os valores da tabela */

export const novaReserva = (empreendimento: string, criadoEm: Dia, unidade = ""): ReservaLancamento => ({
  id: novoId(),
  empreendimento,
  unidade,
  cliente: "",
  cpf: "",
  telefone: "",
  email: "",
  vaga: "",
  opcao: "",
  obs: "",
  criadoEm,
  versao: "",
  bloco: "",
  colunas: [],
  valores: [],
});

/** Vaga 02 e vaga 2 são a mesma */
const vagaNorm = (v: string) => {
  const t = v.trim().toUpperCase();
  return /^\d+$/.test(t) ? String(Number(t)) : t;
};
export const mesmaVaga = (a: string, b: string) => !!a.trim() && vagaNorm(a) === vagaNorm(b);

/** As condições de pagamento da tabela, como "Opção 1": o que vem antes do " · " no nome das colunas */
export function opcoesDaTabela(t: TabelaVendas | undefined): string[] {
  const nomes = (t?.blocos ?? []).flatMap((b) => b.colunas.map((c) => c.split(" · ")[0]?.trim() ?? "").filter((n, i) => n && b.colunas[i].includes(" · ")));
  return [...new Set(nomes)];
}

/** Tudo o que dá para escolher na reserva: as opções da tabela e as condições com desconto. A reserva feita não perde a sua */
export const opcoesDaReserva = (e: Pick<Empreendimento, "tabela" | "descontos">, r?: Pick<ReservaLancamento, "opcao" | "desconto">): string[] => [
  ...new Set([...opcoesDaTabela(e.tabela), ...condicoesComDesconto(e.descontos).map((d) => d.nome), ...(r?.desconto && r.desconto.nome === r.opcao ? [r.opcao] : [])]),
];

/** O bloco de preço da reserva: com nº de vaga, o bloco com vaga; sem, o sem vaga */
export function blocoDa(t: TabelaVendas, vaga: string): number {
  const comVaga = !!vaga.trim();
  const i = t.blocos.findIndex((b) => b.vaga === comVaga);
  if (i >= 0) return i;
  // tabela de um bloco só, sem dizer se é com vaga: vale para a reserva sem vaga
  return comVaga ? -1 : 0;
}

/** Os valores da unidade na tabela de agora, do bloco certo; null se a unidade ou o bloco não existem */
export function valoresDaTabela(e: Empreendimento, unidade: string, vaga: string): Pick<ReservaLancamento, "versao" | "bloco" | "colunas" | "valores"> | null {
  const t = e.tabela;
  const u = t?.unidades.find((x) => x.n === unidade.trim());
  if (!t || !u) return null;
  const i = blocoDa(t, vaga);
  const b = t.blocos[i];
  if (!b) return null;
  return { versao: t.versao, bloco: b.nome, colunas: [...b.colunas], valores: [...(u.precos[i] ?? [])] };
}

/** A unidade que a reserva ocupa; quem está na fila ou já saiu não ocupa nenhuma */
export const ocupa = (r: ReservaLancamento | undefined): string | null => (r && !r.encerrada && !r.filaEm ? r.unidade : null);

/** Por quanto tempo a unidade fica bloqueada para o cliente enquanto a incorporadora não confirma */
const BLOQUEIO_HORAS = 24;
/** Depois de confirmada, em quanto tempo o comprovante do pagamento precisa chegar */
const PAGAMENTO_HORAS = 48;
const HORA = 3_600_000;
const mais = (iso: string, horas: number) => new Date(new Date(iso).getTime() + horas * HORA).toISOString();

/** Quando o bloqueio vence. Reserva sem a hora guardada conta desde o começo do dia em que foi feita */
export const bloqueadaAte = (r: Pick<ReservaLancamento, "bloqueioEm" | "criadoEm">) => mais(r.bloqueioEm ?? `${r.criadoEm}T00:00:00`, BLOQUEIO_HORAS);

/** Quando o comprovante já devia ter chegado */
export const comprovanteAte = (confirmadaEm: string) => mais(confirmadaEm, PAGAMENTO_HORAS);

export type SituacaoReserva = "fila" | "bloqueada" | "vencida" | "confirmada" | "paga" | "promessa" | "encerrada";
export const SITUACAO_RESERVA: Record<SituacaoReserva, string> = {
  fila: "Na fila",
  bloqueada: "Bloqueada",
  vencida: "Bloqueio vencido",
  confirmada: "Confirmada",
  paga: "Paga",
  promessa: "Promessa assinada",
  encerrada: "Encerrada",
};

/** A situação sai do que já está gravado: confirmação, comprovante, promessa, fila e hora do bloqueio */
export function situacaoReserva(r: ReservaLancamento, agora: string): SituacaoReserva {
  if (r.encerrada) return "encerrada";
  if (r.filaEm) return "fila";
  if (r.confirmada && r.promessaEm) return "promessa";
  if (r.confirmada) return r.docs?.comprovante ? "paga" : "confirmada";
  return agora < bloqueadaAte(r) ? "bloqueada" : "vencida";
}

/** O que a incorporadora pede do cliente, e o comprovante que marca a reserva como paga */
export const DOCS_RESERVA = [
  { id: "comprovante", nome: "Comprovante do pagamento da reserva" },
  { id: "identidade", nome: "Documento com foto e CPF" },
  { id: "estado_civil", nome: "Certidão de nascimento ou casamento atualizada" },
  { id: "residencia", nome: "Comprovante de residência de até 90 dias" },
] as const;
/** O que mais a incorporadora pedir, como os documentos do cônjuge: aceita vários arquivos e nunca conta como falta */
export const OUTROS_DOCS = { id: "outros", nome: "Outros documentos" } as const;

/** O que ainda falta do cliente para a incorporadora fazer o contrato; o pagamento só depois de confirmada */
export function faltaDoCliente(r: ReservaLancamento): string[] {
  return [
    ...DOCS_RESERVA.filter((x) => !r.docs?.[x.id] && (x.id !== "comprovante" || r.confirmada)).map((x) => x.nome),
    ...(r.telefone ? [] : ["Telefone"]),
    ...(r.email ? [] : ["E-mail"]),
    ...(r.profissao?.trim() ? [] : ["Profissão"]),
    ...(r.conta?.trim() ? [] : ["Conta ou Pix para devolução"]),
  ];
}

/** Mensagem pronta para pedir ao cliente o que falta */
export function pedidoAoCliente(r: ReservaLancamento, e: Pick<Empreendimento, "nome">): string {
  const nome = r.cliente.trim().split(" ")[0];
  return [`Olá, ${nome}! Para seguir com a reserva da unidade ${r.unidade} (${e.nome}), preciso de:`, ...faltaDoCliente(r).map((x) => `• ${x}`)].join("\n");
}

/**
 * Prepara a reserva para gravar. Reserva nova, ou que mudou de unidade ou de vaga, pega os valores da tabela
 * de agora; a que já existia mantém os valores do dia em que foi feita. Na fila o preço ainda não está
 * guardado: vale o da tabela de agora. Unidade nova pede outra confirmação: o bloqueio de 24 h recomeça.
 * O desconto segue a mesma regra e é guardado quando a opção é escolhida.
 */
export function comValores(r: ReservaLancamento, antes: ReservaLancamento | undefined, e: Empreendimento, agora: string): ReservaLancamento {
  const limpa: ReservaLancamento = {
    ...r,
    unidade: r.unidade.trim(),
    cliente: r.cliente.trim().replace(/\s+/g, " "),
    cpf: soDigitos(r.cpf),
    telefone: soDigitos(r.telefone),
    email: r.email.trim().toLowerCase(),
    vaga: r.vaga.trim(),
    obs: r.obs.trim(),
  };
  if (!limpa.filaEm && antes?.unidade !== limpa.unidade) {
    limpa.bloqueioEm = agora;
    limpa.confirmada = undefined;
    limpa.promessaEm = undefined;
  }
  const mudou = !antes || !!limpa.filaEm || antes.unidade !== limpa.unidade || !!antes.vaga !== !!limpa.vaga;
  limpa.desconto = !mudou && antes.opcao === limpa.opcao ? antes.desconto : condicoesComDesconto(e.descontos).find((d) => d.nome === limpa.opcao);
  if (!mudou) return { ...limpa, versao: antes.versao, bloco: antes.bloco, colunas: antes.colunas, valores: antes.valores };
  return { ...limpa, ...(valoresDaTabela(e, limpa.unidade, limpa.vaga) ?? { versao: "", bloco: "", colunas: [], valores: [] }) };
}

/** Bloqueia a unidade por mais 24 h: renovação, volta de uma reserva encerrada ou a vez de quem estava na fila */
export function bloquear(r: ReservaLancamento, e: Empreendimento, agora: string): ReservaLancamento {
  const livre: ReservaLancamento = { ...r, bloqueioEm: agora, confirmada: undefined, promessaEm: undefined, filaEm: undefined, encerrada: undefined };
  // só quem sai da fila pega o preço de agora; quem já tinha reservado mantém o seu
  return r.filaEm ? comValores(livre, undefined, e, agora) : livre;
}

/** Desfaz o encerramento: quem estava na fila volta para ela, e quem tinha a unidade bloqueia de novo */
export const reabrir = (r: ReservaLancamento, e: Empreendimento, agora: string): ReservaLancamento => (r.filaEm ? { ...r, encerrada: undefined } : bloquear(r, e, agora));

export const MOTIVOS_FIM = ["Cliente desistiu", "Sem pagamento", "A incorporadora não confirmou", "Trocou de unidade", "Outro motivo"] as const;
export const encerrar = (r: ReservaLancamento, motivo: string, feito: Feito): ReservaLancamento => ({ ...r, encerrada: { ...feito, motivo } });

const daqui = (r: ReservaLancamento, todas: readonly ReservaLancamento[]) => todas.filter((x) => x.empreendimento === r.empreendimento && x.id !== r.id);

/** Outra reserva da Sarto que ocupa a mesma unidade */
export const donaDa = (r: ReservaLancamento, todas: readonly ReservaLancamento[]) => daqui(r, todas).find((x) => ocupa(x) === r.unidade.trim());

/** Quem espera a unidade, na ordem de chegada */
export function filaDa(empreendimento: string, unidade: string, todas: readonly ReservaLancamento[]): ReservaLancamento[] {
  return todas
    .filter((x) => x.empreendimento === empreendimento && x.unidade === unidade && x.filaEm && !x.encerrada)
    .sort((a, b) => (a.filaEm ?? "").localeCompare(b.filaEm ?? "") || a.id.localeCompare(b.id));
}

/** Sem a leitura do site, por quanto tempo a unidade que a Sarto soltou segue como aviso para a fila */
const SOLTA_HORAS = 48;

/**
 * Os primeiros da fila que já podem ser chamados: a Sarto não ocupa mais a unidade e ela aparece livre. Onde a
 * leitura do site não chega (a tela Início), vale a unidade que a própria Sarto soltou há pouco.
 */
export function vezDaFila(e: Empreendimento, todas: readonly ReservaLancamento[], aoVivo: SituacaoAoVivo | null, agora: string): { reserva: ReservaLancamento; livre: boolean }[] {
  const daqui = todas.filter((x) => x.empreendimento === e.id);
  return [...new Set(daqui.filter((x) => x.filaEm && !x.encerrada).map((x) => x.unidade))].flatMap((n) => {
    if (daqui.some((x) => ocupa(x) === n)) return [];
    const [reserva] = filaDa(e.id, n, daqui);
    const s = situacaoDa(e, n, aoVivo);
    const solta = s === "sem-leitura" && daqui.some((x) => x.unidade === n && x.encerrada && !x.filaEm && agora < mais(x.encerrada.em, SOLTA_HORAS));
    return s === "livre" || solta ? [{ reserva, livre: s === "livre" }] : [];
  });
}

/** O que impede de gravar a reserva */
export function faltaNaReserva(r: ReservaLancamento, e: Empreendimento, todas: readonly ReservaLancamento[]): string | null {
  if (!r.cliente.trim()) return "Preencha o nome do cliente.";
  if (!cpfValido(r.cpf)) return "Confira o CPF do cliente.";
  const tel = soDigitos(r.telefone);
  if (tel && (tel.length < 10 || tel.length > 11)) return "O telefone precisa ter DDD e o número, como (62) 99999-0000.";
  if (r.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email.trim())) return "Confira o e-mail do cliente.";
  if (!e.tabela) return "Monte a tabela ou suba a planilha antes de reservar.";
  const n = r.unidade.trim();
  if (!n) return "Diga qual é a unidade.";
  if (!e.tabela.unidades.some((u) => u.n === n)) return `A unidade ${n} não está na tabela.`;
  // encerrada não disputa unidade nem vaga: só guarda o histórico
  const outras = r.encerrada ? [] : daqui(r, todas).filter((x) => !x.encerrada);
  const repetida = outras.find((x) => x.unidade === n && x.cpf === soDigitos(r.cpf));
  if (repetida) return `${repetida.cliente} já ${repetida.filaEm ? "está na fila" : "tem reserva"} da unidade ${n}.`;
  const dona = donaDa(r, outras);
  if (dona && !r.filaEm) return `A unidade ${n} já tem reserva da Sarto, de ${dona.cliente}.`;
  if (r.vaga.trim()) {
    if (blocoDa(e.tabela, r.vaga) < 0) return "A tabela não tem preço com vaga: deixe a vaga em branco.";
    const v = vagaNorm(r.vaga);
    if (e.totalVagas && /^\d+$/.test(v) && (Number(v) < 1 || Number(v) > e.totalVagas)) return `As vagas vão de 1 a ${e.totalVagas}.`;
    // na fila, a vaga é só a preferência: quem ocupa a unidade pode ter a mesma
    const outra = r.filaEm ? undefined : outras.find((x) => ocupa(x) && mesmaVaga(x.vaga, r.vaga));
    if (outra) return `A vaga ${r.vaga.trim()} já está na reserva da unidade ${outra.unidade}.`;
  }
  const guardada = todas.find((x) => x.id === r.id);
  if (guardada?.comissaoEm && (guardada.unidade !== n || !guardada.vaga !== !r.vaga.trim() || valorFinal(guardada) !== valorFinal(r)))
    return "A comissão desta reserva já está no financeiro com o preço de antes. Cancele a comissão antes de trocar a unidade, a vaga ou o desconto.";
  if (r.opcao && !opcoesDaReserva(e, r).includes(r.opcao)) return `A condição "${r.opcao}" não está na tabela atual. Escolha outra opção.`;
  return null;
}

/** O que vale conferir, mas não impede: a unidade ou a vaga já aparecem tomadas, ou o site não mostra a reserva */
export function avisosDaReserva(r: ReservaLancamento, e: Empreendimento, aoVivo: SituacaoAoVivo | null): string[] {
  const avisos: string[] = [];
  if (r.encerrada) return avisos;
  const n = r.unidade.trim();
  if (n && e.tabela?.unidades.some((u) => u.n === n)) {
    const s = situacaoDa(e, n, aoVivo);
    if (s === "vendida" || s === "indisponivel") avisos.push(`A unidade ${n} aparece como ${s === "vendida" ? "vendida" : "indisponível"}. Confirme com a incorporadora.`);
    if (s === "livre" && e.fonteSituacao && r.confirmada && !r.filaEm) avisos.push(`A unidade ${n} aparece livre no site, mas a reserva está confirmada. Avise a incorporadora.`);
  }
  if (r.vaga.trim() && aoVivo?.vagasOcupadas.some((v) => mesmaVaga(v, r.vaga)))
    avisos.push(`A vaga ${r.vaga.trim()} aparece ocupada no site. Se não é desta reserva, confirme com a incorporadora.`);
  return avisos;
}

/** As reservas de um lançamento na ordem em que foram feitas, com o nº de cada uma, como na planilha */
export function reservasDo(e: Pick<Empreendimento, "id">, todas: readonly ReservaLancamento[]): (ReservaLancamento & { numero: number })[] {
  return todas
    .filter((r) => r.empreendimento === e.id)
    .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm) || a.id.localeCompare(b.id))
    .map((r, i) => ({ ...r, numero: i + 1 }));
}

/** O preço de tabela guardado na reserva, sem desconto */
export const valorDeTabela = (r: Pick<ReservaLancamento, "colunas" | "valores">) => {
  const i = r.colunas.findIndex((c) => /^valor final/i.test(c.trim()));
  return r.valores[Math.max(i, 0)] ?? 0;
};
/** O que o cliente paga pela unidade: o preço de tabela, menos o desconto da condição escolhida */
export const valorFinal = (r: Pick<ReservaLancamento, "colunas" | "valores" | "desconto">) => comDesconto(valorDeTabela(r), r.desconto?.pct);

/** O topo da planilha: quantas reservas, o VGV (soma dos valores finais) e quantas com vaga. Fila e encerradas não contam */
export function resumoDasReservas(todas: readonly ReservaLancamento[]) {
  const rs = todas.filter((r) => ocupa(r) !== null);
  return { total: rs.length, vgv: rs.reduce((s, r) => s + valorFinal(r), 0), comVaga: rs.filter((r) => r.vaga.trim()).length };
}

/** As colunas da opção escolhida: o valor final, a entrada única e as da própria opção */
export function colunaDaOpcao(coluna: string, opcao: string): boolean {
  const c = coluna.trim();
  if (!opcao) return false;
  return c.startsWith(`${opcao} · `) || /^valor final/i.test(c) || /^entrada\b/i.test(c);
}

/**
 * Sem a situação do site, quem marca as unidades é o painel: a unidade que a Sarto reservou aparece reservada,
 * e a que ela soltou (troca de unidade ou reserva excluída) volta a aparecer livre. Com a promessa assinada, a
 * unidade aparece vendida. Com o site, nada muda aqui.
 */
export function manualAposReserva(e: Empreendimento, nova: string | null, antiga: string | null, promessa: { nova?: boolean; antes?: boolean } = {}): Empreendimento {
  if (e.fonteSituacao) return e;
  const daSarto: SituacaoUnidade = promessa.antes ? "vendida" : "reservada";
  let x = e;
  if (antiga && antiga !== nova && situacaoDa(x, antiga, null) === daSarto) x = marcarSituacao(x, antiga, "livre");
  if (!nova) return x;
  const s = situacaoDa(x, nova, null);
  const alvo: SituacaoUnidade = promessa.nova ? "vendida" : "reservada";
  // o que outra pessoa marcou à mão fica como está
  if (s !== alvo && (s === "livre" || (nova === antiga && s === daSarto))) x = marcarSituacao(x, nova, alvo);
  return x;
}

/** Os anexos de várias reservas, para saírem junto quando o cadastro é excluído */
export const anexosDas = (rs: readonly ReservaLancamento[]): Anexos[] => rs.flatMap((r) => (r.docs ? [r.docs] : []));

/** Avisos do prazo começam quando faltam estes dias */
const REGISTRO_DIAS = 30;

/** O prazo do registro da incorporação, quando está perto ou já passou */
export function avisoDoRegistro(e: Pick<Empreendimento, "registroAte" | "registradoEm">, hoje: Dia): { texto: string; grave: boolean } | null {
  if (!e.registroAte || e.registradoEm) return null;
  const faltam = diasEntre(hoje, e.registroAte);
  if (faltam > REGISTRO_DIAS) return null;
  return { texto: `Prazo do registro da incorporação ${faltam < 0 ? "venceu" : "vence"} ${prazo(e.registroAte, hoje)}`, grave: faltam < 0 };
}

/** Depois do registro, em quantos dias úteis o cliente assina a promessa de compra e venda */
const PROMESSA_DIAS_UTEIS = 7;

/** Até quando assinar a promessa; null enquanto não há registro ou quando já foi assinada */
export function promessaAte(r: Pick<ReservaLancamento, "confirmada" | "promessaEm">, e: Pick<Empreendimento, "registradoEm">): Dia | null {
  if (!e.registradoEm || !r.confirmada || r.promessaEm) return null;
  // quem reservou depois do registro conta da própria reserva
  const [, desde] = [e.registradoEm, hojeNoBrasil(new Date(r.confirmada.em))].sort();
  return maisDiasUteis(desde, PROMESSA_DIAS_UTEIS);
}

export interface PendenciaReserva {
  id: string;
  /** a reserva a abrir; o prazo do registro é do lançamento inteiro */
  reserva?: string;
  texto: string;
  detalhe: string;
  grave: boolean;
}

/** O que espera o comercial nos lançamentos: bloqueio, pagamento, fila, prazo do registro, promessa e comissão */
export function pendenciasDasReservas(es: readonly Empreendimento[], todas: readonly ReservaLancamento[], agora: string, hoje: Dia): PendenciaReserva[] {
  return es.flatMap((e) => {
    const daqui = todas.filter((r) => r.empreendimento === e.id);
    const ativas = daqui.filter((r) => ocupa(r) !== null);
    const p: PendenciaReserva[] = [];
    for (const r of ativas) {
      const s = situacaoReserva(r, agora);
      const base = { id: `res${r.id}`, reserva: r.id };
      if (s === "vencida") p.push({ ...base, texto: `Bloqueio vencido: unidade ${r.unidade}, ${r.cliente}`, detalhe: `${e.nome}: confirme, renove ou encerre`, grave: true });
      if (s === "bloqueada")
        p.push({ ...base, texto: `Confirmar a unidade ${r.unidade} com a incorporadora`, detalhe: `${e.nome}: bloqueada até ${brHora(bloqueadaAte(r))}`, grave: false });
      if (s === "confirmada" && r.confirmada && agora > comprovanteAte(r.confirmada.em))
        p.push({ ...base, texto: `Reserva sem comprovante: unidade ${r.unidade}, ${r.cliente}`, detalhe: `${e.nome}: confirmada em ${brHora(r.confirmada.em)}`, grave: true });
      const ate = promessaAte(r, e);
      if (ate)
        p.push({
          id: `pro${r.id}`,
          reserva: r.id,
          texto: `Promessa sem assinatura: unidade ${r.unidade}, ${r.cliente}`,
          detalhe: `${e.nome}: prazo ${ate < hoje ? "venceu" : "vence"} ${prazo(ate, hoje)}`,
          grave: ate < hoje,
        });
      if (s === "promessa" && !r.comissaoEm)
        p.push({
          id: `com${r.id}`,
          reserva: r.id,
          texto: `Lançar a comissão da unidade ${r.unidade}`,
          detalhe: `${e.nome}: promessa assinada em ${br(r.promessaEm)}`,
          grave: false,
        });
    }
    for (const { reserva: r, livre } of vezDaFila(e, daqui, null, agora))
      p.push({
        id: `fil${r.id}`,
        reserva: r.id,
        texto: `Unidade ${r.unidade} ${livre ? "livre" : "solta pela Sarto"}: chamar ${r.cliente}`,
        detalhe: `${e.nome}: 1º da fila`,
        grave: true,
      });
    const registro = ativas.length ? avisoDoRegistro(e, hoje) : null;
    if (registro)
      p.push({
        id: `reg${e.id}`,
        texto: registro.texto,
        detalhe: `${e.nome}: ${ativas.length} ${ativas.length === 1 ? "cliente para avisar" : "clientes para avisar"}`,
        grave: registro.grave,
      });
    return p;
  });
}
