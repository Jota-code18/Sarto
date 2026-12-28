import { atraso, ETAPAS_CONTRATO, etapasDoCard } from "./contratacao";
import { br, type Dia, diasEntre } from "./datas";
import { PERMISSOES } from "./permissao";
import type { Checklist, ContratacaoLocacao, Documento, EtapaCombinada, Perfil } from "./tipos";

/**
 * Quem cuida de cada etapa do funil de contrato e até quando. A equipe escolhe um ou mais
 * responsáveis e o prazo; sem escolha, valem os de sempre: o jurídico na análise e na confecção, a
 * locação no resto. O lembrete sai do que está gravado: prazo passado, 24h do jurídico ou card parado.
 */

/** Só responde por uma etapa quem abre o funil: para os outros o lembrete não levaria a lugar nenhum */
export const PERFIS_DO_FUNIL: Perfil[] = ["socios", ...PERMISSOES.contratacoes];
const DO_JURIDICO = ["analise", "confeccao"];

type Card = Pick<ContratacaoLocacao, "etapas">;
export const escolhidosDa = (c: Card, etapa: string) => (c.etapas?.[etapa]?.responsaveis ?? []).filter((p) => PERFIS_DO_FUNIL.includes(p));
export function responsaveisDa(c: Card, etapa: string): Perfil[] {
  const escolhidos = escolhidosDa(c, etapa);
  return escolhidos.length ? escolhidos : [DO_JURIDICO.includes(etapa) ? "juridico" : "locacao"];
}

/** Guarda responsáveis e prazo da etapa; sem nenhum dos dois, a etapa volta ao padrão */
export function combinarEtapa(c: Card, etapa: string, x: EtapaCombinada): Record<string, EtapaCombinada> | undefined {
  const { [etapa]: _antes, ...resto } = c.etapas ?? {};
  const responsaveis = PERFIS_DO_FUNIL.filter((p) => x.responsaveis?.includes(p));
  const nova: EtapaCombinada = { ...(responsaveis.length ? { responsaveis } : {}), ...(x.prazo ? { prazo: x.prazo } : {}) };
  const n = Object.keys(nova).length ? { ...resto, [etapa]: nova } : resto;
  return Object.keys(n).length ? n : undefined;
}

/** O dia da última coisa feita no card: mudança de coluna, item marcado, parecer ou documento anexado */
export function ultimoMovimento(c: Pick<ContratacaoLocacao, "entrouEm" | "criadoEm" | "checklist" | "pareceres" | "driveEm" | "id">, docs: Documento[]): Dia {
  const datas = [
    c.criadoEm,
    c.entrouEm,
    c.driveEm?.em,
    ...Object.values(c.checklist).map((f) => f?.em),
    ...(c.pareceres ?? []).map((p) => p.em),
    ...docs.filter((d) => d.contratacaoId === c.id).map((d) => d.arquivo.em),
  ];
  return datas.reduce<string>((a, b) => (b && b > a ? b : a), "").slice(0, 10);
}

export interface AvisoEtapa {
  tipo: "prazo" | "horas" | "parado";
  etapa: string;
  /** curto, para o card do quadro */
  selo: string;
  /** a frase do lembrete, sem o imóvel */
  texto: string;
  /** já passou; o que vence hoje ou está parado é aviso */
  grave: boolean;
  responsaveis: Perfil[];
}

/** A coluna de cancelados é criada pela equipe, com o nome que ela quiser: vale o que está escrito ("Cancelados", "Contrato Cancelado") */
const DE_CANCELADOS = /cancelad/i;

/** O que está atrasado ou parado neste card, do mais grave ao mais leve. Contrato cancelado não anda mais: não tem lembrete. */
export function avisosDoCard(
  c: ContratacaoLocacao,
  check: Checklist,
  o: { horas: number; diasParado: number; hoje: Dia; agora?: number; docs: Documento[]; nomeColuna?: string },
): AvisoEtapa[] {
  const etapas = etapasDoCard(c);
  const daColuna = ETAPAS_CONTRATO.find((e) => e.id === c.coluna);
  const nome = o.nomeColuna || daColuna?.nome || "Contrato";
  if (DE_CANCELADOS.test(nome)) return [];
  const avisos: AvisoEtapa[] = [];
  for (const e of etapas) {
    const prazo = c.etapas?.[e.id]?.prazo;
    if (!prazo || prazo > o.hoje || e.itens.every((i) => check[i.id])) continue;
    const venceHoje = prazo === o.hoje;
    avisos.push({
      tipo: "prazo",
      etapa: e.id,
      selo: venceHoje ? "Prazo hoje" : `Prazo venceu em ${br(prazo).slice(0, 5)}`,
      texto: venceHoje ? `${e.nome}: prazo hoje` : `${e.nome}: prazo venceu em ${br(prazo)}`,
      grave: !venceHoje,
      responsaveis: responsaveisDa(c, e.id),
    });
  }
  const prazoDaColuna = c.etapas?.[c.coluna]?.prazo;
  // o prazo combinado na etapa vale mais que as 24h de sempre
  if (!prazoDaColuna && atraso(c, o.horas, o.agora) !== null)
    avisos.push({
      tipo: "horas",
      etapa: c.coluna,
      selo: `Passou ${o.horas}h`,
      texto: `${nome} passou de ${o.horas}h`,
      grave: true,
      responsaveis: responsaveisDa(c, c.coluna),
    });
  // com atraso na coluna ou prazo ainda por vencer, dizer que está parado só repete
  const parado = diasEntre(ultimoMovimento(c, o.docs) || o.hoje, o.hoje);
  if (o.diasParado > 0 && parado >= o.diasParado && !prazoDaColuna && !avisos.length)
    avisos.push({
      tipo: "parado",
      etapa: c.coluna,
      selo: `Parado há ${parado} dias`,
      texto: `Parado há ${parado} dias em ${nome.charAt(0).toLowerCase()}${nome.slice(1)}`,
      grave: false,
      responsaveis: responsaveisDa(c, c.coluna),
    });
  return avisos.sort((a, b) => Number(b.grave) - Number(a.grave));
}
