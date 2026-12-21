import { marcarSituacao, type SituacaoAoVivo, situacaoDa } from "./espelho";
import { cpfValido, novoId, soDigitos } from "./formato";
import type { Dia } from "./datas";
import type { Empreendimento, ReservaLancamento, TabelaVendas } from "./tipos";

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

/**
 * Prepara a reserva para gravar. Reserva nova, ou que mudou de unidade ou de vaga, pega os valores da tabela
 * de agora; a que já existia mantém os valores do dia em que foi feita.
 */
export function comValores(r: ReservaLancamento, antes: ReservaLancamento | undefined, e: Empreendimento): ReservaLancamento {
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
  const mudou = !antes || antes.unidade !== limpa.unidade || !!antes.vaga !== !!limpa.vaga;
  if (!mudou) return { ...limpa, versao: antes.versao, bloco: antes.bloco, colunas: antes.colunas, valores: antes.valores };
  return { ...limpa, ...(valoresDaTabela(e, limpa.unidade, limpa.vaga) ?? { versao: "", bloco: "", colunas: [], valores: [] }) };
}

const daqui = (r: ReservaLancamento, todas: readonly ReservaLancamento[]) => todas.filter((x) => x.empreendimento === r.empreendimento && x.id !== r.id);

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
  const outras = daqui(r, todas);
  const mesma = outras.find((x) => x.unidade === n);
  if (mesma) return `A unidade ${n} já tem reserva da Sarto, de ${mesma.cliente}.`;
  if (r.vaga.trim()) {
    if (blocoDa(e.tabela, r.vaga) < 0) return "A tabela não tem preço com vaga: deixe a vaga em branco.";
    const v = vagaNorm(r.vaga);
    if (e.totalVagas && /^\d+$/.test(v) && (Number(v) < 1 || Number(v) > e.totalVagas)) return `As vagas vão de 1 a ${e.totalVagas}.`;
    const outra = outras.find((x) => mesmaVaga(x.vaga, r.vaga));
    if (outra) return `A vaga ${r.vaga.trim()} já está na reserva da unidade ${outra.unidade}.`;
  }
  const ops = opcoesDaTabela(e.tabela);
  if (r.opcao && !ops.includes(r.opcao)) return `A ${r.opcao} não está na tabela atual. Escolha outra opção.`;
  return null;
}

/** O que vale conferir, mas não impede: a unidade ou a vaga já aparecem tomadas */
export function avisosDaReserva(r: ReservaLancamento, e: Empreendimento, aoVivo: SituacaoAoVivo | null): string[] {
  const avisos: string[] = [];
  const n = r.unidade.trim();
  if (n && e.tabela?.unidades.some((u) => u.n === n)) {
    const s = situacaoDa(e, n, aoVivo);
    if (s === "vendida" || s === "indisponivel") avisos.push(`A unidade ${n} aparece como ${s === "vendida" ? "vendida" : "indisponível"}. Confirme com a incorporadora.`);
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

/** O valor final guardado na reserva */
export const valorFinal = (r: Pick<ReservaLancamento, "colunas" | "valores">) => {
  const i = r.colunas.findIndex((c) => /^valor final/i.test(c.trim()));
  return r.valores[Math.max(i, 0)] ?? 0;
};

/** O topo da planilha: quantas reservas, o VGV (soma dos valores finais) e quantas com vaga */
export function resumoDasReservas(rs: readonly ReservaLancamento[]) {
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
 * e a que ela soltou (troca de unidade ou reserva excluída) volta a aparecer livre. Com o site, nada muda aqui.
 */
export function manualAposReserva(e: Empreendimento, nova: string | null, antiga: string | null): Empreendimento {
  if (e.fonteSituacao) return e;
  let x = e;
  if (antiga && antiga !== nova && situacaoDa(x, antiga, null) === "reservada") x = marcarSituacao(x, antiga, "livre");
  if (nova && situacaoDa(x, nova, null) === "livre") x = marcarSituacao(x, nova, "reservada");
  return x;
}
