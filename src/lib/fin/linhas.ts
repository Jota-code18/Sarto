import type { Dia } from "../datas";
import type { Frequencia } from "../tipos";
import type { Area, Compromisso, Conta, Evento, Natureza, TipoConta, Titulo } from "./tipos";

/**
 * As linhas das tabelas fin_* (migração 0018) como o resto do código usa. O banco guarda o mês como
 * o primeiro dia (2026-12-01) e as colunas em snake_case; aqui o mês volta a ser 2026-12.
 */

export interface LinhaConta {
  id: string;
  nome: string;
  natureza: Natureza;
  grupo: string;
  tipo: TipoConta;
  pai: string | null;
  codigo_contabil: string | null;
  ativa: boolean;
}

export interface LinhaTitulo {
  id: string;
  lado: "pagar" | "receber";
  descricao: string;
  area: Area;
  quem_id: string | null;
  quem_nome: string | null;
  valor: number;
  vencimento: Dia;
  competencia: Dia;
  situacao: "aberto" | "quitado" | "cancelado";
  compromisso_id: string | null;
  vez: number | null;
  aprovado_em: string | null;
  aprovado_por: string | null;
  documento: string | null;
  obs: string | null;
  origem_tipo: string | null;
  origem_id: string | null;
  fin_titulo_partes?: { conta_id: string; valor: number }[];
}

export interface LinhaEvento {
  id: string;
  tipo: Evento["tipo"];
  data: Dia;
  competencia: Dia;
  referente: Dia | null;
  descricao: string;
  area: Area;
  titulo_id: string | null;
  estorna: string | null;
  chave: string | null;
  por: string;
  fin_partidas?: { conta_id: string; valor: number }[];
}

export interface LinhaCompromisso {
  id: string;
  lado: "pagar" | "receber";
  descricao: string;
  area: Area;
  quem_id: string | null;
  quem_nome: string | null;
  conta_id: string;
  banco_id: string | null;
  valor: number;
  freq: Frequencia;
  inicio: Dia;
  dia: number | null;
  vezes: number | null;
  principal: number | null;
  aprovado_em: string | null;
  aprovado_por: string | null;
  encerrado_em: Dia | null;
}

const mes = (d: Dia) => d.slice(0, 7);
/** bigint chega como número ou texto, conforme o tamanho */
const inteiro = (v: number | string) => Number(v);
const quem = (id: string | null, nome: string | null) => (nome ? { quem: { ...(id ? { id } : {}), nome } } : {});
const feito = (em: string | null, por: string | null) => (em ? { aprovado: { em, por: por ?? "" } } : {});

export const conta = (l: LinhaConta): Conta => ({
  id: l.id,
  nome: l.nome,
  natureza: l.natureza,
  grupo: l.grupo,
  tipo: l.tipo,
  ativa: l.ativa,
  ...(l.pai ? { pai: l.pai } : {}),
  ...(l.codigo_contabil ? { codigoContabil: l.codigo_contabil } : {}),
});

export const titulo = (l: LinhaTitulo): Titulo => ({
  id: l.id,
  lado: l.lado,
  descricao: l.descricao,
  area: l.area,
  ...quem(l.quem_id, l.quem_nome),
  valor: inteiro(l.valor),
  partes: (l.fin_titulo_partes ?? []).map((p) => ({ contaId: p.conta_id, valor: inteiro(p.valor) })),
  vencimento: l.vencimento,
  competencia: mes(l.competencia),
  situacao: l.situacao,
  ...(l.compromisso_id ? { compromissoId: l.compromisso_id } : {}),
  ...(l.vez ? { vez: l.vez } : {}),
  ...feito(l.aprovado_em, l.aprovado_por),
  ...(l.documento ? { documento: l.documento } : {}),
  ...(l.obs ? { obs: l.obs } : {}),
  ...(l.origem_tipo && l.origem_id ? { origem: { tipo: l.origem_tipo, id: l.origem_id } } : {}),
});

export const evento = (l: LinhaEvento): Evento => ({
  id: l.id,
  tipo: l.tipo,
  data: l.data,
  competencia: mes(l.competencia),
  ...(l.referente ? { referente: mes(l.referente) } : {}),
  descricao: l.descricao,
  area: l.area,
  partidas: (l.fin_partidas ?? []).map((p) => ({ contaId: p.conta_id, valor: inteiro(p.valor) })),
  ...(l.titulo_id ? { tituloId: l.titulo_id } : {}),
  ...(l.estorna ? { estorna: l.estorna } : {}),
  ...(l.chave ? { chave: l.chave } : {}),
  por: l.por,
});

export const compromisso = (l: LinhaCompromisso): Compromisso => ({
  id: l.id,
  lado: l.lado,
  descricao: l.descricao,
  area: l.area,
  ...quem(l.quem_id, l.quem_nome),
  contaId: l.conta_id,
  ...(l.banco_id ? { bancoId: l.banco_id } : {}),
  valor: inteiro(l.valor),
  freq: l.freq,
  inicio: l.inicio,
  ...(l.dia ? { dia: l.dia } : {}),
  ...(l.vezes ? { vezes: l.vezes } : {}),
  ...(l.principal ? { principal: inteiro(l.principal) } : {}),
  ...feito(l.aprovado_em, l.aprovado_por),
  ...(l.encerrado_em ? { encerradoEm: l.encerrado_em } : {}),
});

/** O compromisso como a tabela recebe */
export const linhaCompromisso = (c: Compromisso, por: string) => ({
  id: c.id,
  lado: c.lado,
  descricao: c.descricao,
  area: c.area,
  quem_id: c.quem?.id ?? null,
  quem_nome: c.quem?.nome ?? null,
  conta_id: c.contaId,
  banco_id: c.bancoId ?? null,
  valor: c.valor,
  freq: c.freq,
  inicio: c.inicio,
  dia: c.dia ?? null,
  vezes: c.vezes ?? null,
  principal: c.principal ?? null,
  aprovado_em: c.aprovado?.em ?? null,
  aprovado_por: c.aprovado?.por ?? null,
  criado_por: por,
});

/** A conta do plano padrão como a tabela recebe */
export const linhaConta = (c: Conta) => ({
  id: c.id,
  nome: c.nome,
  natureza: c.natureza,
  grupo: c.grupo,
  tipo: c.tipo,
  pai: c.pai ?? null,
  ativa: c.ativa,
});
