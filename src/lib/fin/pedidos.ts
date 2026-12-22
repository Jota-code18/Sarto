import { maisDias } from "../datas";
import { MAX_VEZES } from "./comissao";
import { ehFrequencia } from "../recorrencia";
import type { Frequencia } from "../tipos";
import { AREAS, type Area } from "./tipos";

/**
 * O que a tela do mês pede à rota /api/financeiro. Cada ação aceita só os campos dela, com tipo e
 * tamanho conferidos; o resto é descartado. Valor chega em centavos, número inteiro.
 * Quem pode o quê e as regras de lançamento ficam na rota e em lancamentos.ts.
 */

const TETO = 1_000_000_000_00; // R$ 1 bilhão em centavos: acima disso é erro de digitação
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const RESERVA = /^[A-Za-z0-9_-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_CLASSIFICAR = 100;

type Pedido =
  | {
      acao: "conta";
      lado: "pagar" | "receber";
      descricao: string;
      area: Area;
      contaId: string;
      valor: number;
      vencimento: string;
      competencia: string;
      quem?: string;
      documento?: string;
      obs?: string;
    }
  | { acao: "aprovar" | "cancelar"; id: string }
  | { acao: "pagar"; id: string; contaId: string; data: string; juros: number; multa: number; desconto: number; pedido: string }
  | { acao: "estornar"; eventoId: string }
  | { acao: "comissao"; reservaId: string; vezes: number; primeiro: string }
  | { acao: "cancelarComissao"; reservaId: string }
  | { acao: "classificar"; eventos: string[]; contaId: string; area: Area; descricao?: string; pedido: string }
  | { acao: "transferir"; de: string; para: string; valor: number; data: string; pedido: string; descricao?: string }
  | {
      acao: "compromisso";
      lado: "pagar" | "receber";
      descricao: string;
      area: Area;
      contaId: string;
      bancoId?: string;
      valor: number;
      freq: Frequencia;
      inicio: string;
      vezes?: number;
      principal?: number;
      quem?: string;
    };

type Lido = Pedido | { erro: string };

const objeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);
const opcional = (v: unknown, max: number) => (v === undefined || v === null || v === "" ? undefined : texto(v, max));
const centavos = (v: unknown, zero = false) => (Number.isSafeInteger(v) && (v as number) <= TETO && (zero ? (v as number) >= 0 : (v as number) > 0) ? (v as number) : null);
const area = (v: unknown) => (AREAS.some((a) => a.id === v) ? (v as Area) : null);
const lado = (v: unknown) => (v === "pagar" || v === "receber" ? v : null);
const id = (v: unknown) => (typeof v === "string" && ID.test(v) ? v : null);
const dia = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && maisDias(v, 0) === v ? v : null);

export function lerPedido(x: unknown): Lido {
  if (!objeto(x)) return { erro: "Pedido inválido" };
  switch (x.acao) {
    case "conta": {
      const l = lado(x.lado);
      const descricao = texto(x.descricao, 200);
      const a = area(x.area);
      const contaId = id(x.contaId);
      const valor = centavos(x.valor);
      const vencimento = dia(x.vencimento);
      const competencia = x.competencia === undefined ? vencimento?.slice(0, 7) : typeof x.competencia === "string" && MES.test(x.competencia) ? x.competencia : null;
      const quem = opcional(x.quem, 120);
      const documento = opcional(x.documento, 60);
      const obs = opcional(x.obs, 2000);
      if (!l || !a) return { erro: "Pedido inválido" };
      if (!descricao) return { erro: "Escreva o que é a conta" };
      if (!contaId) return { erro: "Escolha a categoria" };
      if (!valor) return { erro: "Valor inválido" };
      if (!vencimento) return { erro: "Vencimento inválido" };
      if (!competencia) return { erro: "Mês de referência inválido" };
      if (quem === null || documento === null || obs === null) return { erro: "Algum campo passou do tamanho" };
      return {
        acao: "conta",
        lado: l,
        descricao,
        area: a,
        contaId,
        valor,
        vencimento,
        competencia,
        ...(quem ? { quem } : {}),
        ...(documento ? { documento } : {}),
        ...(obs ? { obs } : {}),
      };
    }
    case "aprovar":
    case "cancelar": {
      const t = id(x.id);
      return t ? { acao: x.acao, id: t } : { erro: "Pedido inválido" };
    }
    case "pagar": {
      const t = id(x.id);
      const contaId = id(x.contaId);
      const data = dia(x.data);
      const juros = x.juros === undefined ? 0 : centavos(x.juros, true);
      const multa = x.multa === undefined ? 0 : centavos(x.multa, true);
      const desconto = x.desconto === undefined ? 0 : centavos(x.desconto, true);
      const pedido = typeof x.pedido === "string" && UUID.test(x.pedido) ? x.pedido : null;
      if (!t || !pedido) return { erro: "Pedido inválido" };
      if (!contaId) return { erro: "Escolha o banco" };
      if (!data) return { erro: "Data inválida" };
      if (juros === null || multa === null || desconto === null) return { erro: "Juros, multa ou desconto inválido" };
      return { acao: "pagar", id: t, contaId, data, juros, multa, desconto, pedido };
    }
    case "transferir": {
      const de = id(x.de);
      const para = id(x.para);
      const valor = centavos(x.valor);
      const data = dia(x.data);
      const descricao = opcional(x.descricao, 200);
      const pedido = typeof x.pedido === "string" && UUID.test(x.pedido) ? x.pedido : null;
      if (!pedido) return { erro: "Pedido inválido" };
      if (!de || !para) return { erro: "Escolha os dois bancos" };
      if (de === para) return { erro: "Escolha dois bancos diferentes" };
      if (!valor) return { erro: "Valor inválido" };
      if (!data) return { erro: "Data inválida" };
      if (descricao === null) return { erro: "Descrição comprida demais" };
      return { acao: "transferir", de, para, valor, data, pedido, ...(descricao ? { descricao } : {}) };
    }
    case "classificar": {
      // vários de uma vez: os movimentos iguais do extrato (a mesma tarifa, o mesmo Pix) vão juntos
      const eventos = Array.isArray(x.eventos) ? x.eventos.filter((v): v is string => typeof v === "string" && UUID.test(v)) : [];
      const contaId = id(x.contaId);
      const a = area(x.area);
      const descricao = opcional(x.descricao, 200);
      const pedido = typeof x.pedido === "string" && UUID.test(x.pedido) ? x.pedido : null;
      if (!pedido || !a || !Array.isArray(x.eventos) || !eventos.length || eventos.length !== x.eventos.length || eventos.length > MAX_CLASSIFICAR)
        return { erro: "Pedido inválido" };
      if (!contaId) return { erro: "Escolha a categoria" };
      if (descricao === null) return { erro: "Descrição comprida demais" };
      return { acao: "classificar", eventos: [...new Set(eventos)], contaId, area: a, pedido, ...(descricao ? { descricao } : {}) };
    }
    case "estornar":
      return typeof x.eventoId === "string" && UUID.test(x.eventoId) ? { acao: "estornar", eventoId: x.eventoId } : { erro: "Pedido inválido" };
    case "comissao": {
      // valor, percentuais e nomes saem do banco: o navegador só diz qual é a reserva, em quantas vezes e desde quando
      const vezes = Number.isInteger(x.vezes) && (x.vezes as number) >= 1 && (x.vezes as number) <= MAX_VEZES ? (x.vezes as number) : null;
      const primeiro = dia(x.primeiro);
      if (typeof x.reservaId !== "string" || !RESERVA.test(x.reservaId)) return { erro: "Pedido inválido" };
      if (!vezes) return { erro: `Número de parcelas entre 1 e ${MAX_VEZES}` };
      if (!primeiro) return { erro: "Data do primeiro recebimento inválida" };
      return { acao: "comissao", reservaId: x.reservaId, vezes, primeiro };
    }
    case "cancelarComissao":
      return typeof x.reservaId === "string" && RESERVA.test(x.reservaId) ? { acao: "cancelarComissao", reservaId: x.reservaId } : { erro: "Pedido inválido" };
    case "compromisso": {
      const l = lado(x.lado);
      const descricao = texto(x.descricao, 200);
      const a = area(x.area);
      const contaId = id(x.contaId);
      const bancoId = x.bancoId === undefined || x.bancoId === "" ? undefined : id(x.bancoId);
      const valor = centavos(x.valor);
      const inicio = dia(x.inicio);
      const vezes =
        x.vezes === undefined || x.vezes === null ? undefined : Number.isInteger(x.vezes) && (x.vezes as number) >= 1 && (x.vezes as number) <= 120 ? (x.vezes as number) : null;
      const principal = x.principal === undefined || x.principal === null ? undefined : centavos(x.principal);
      const quem = opcional(x.quem, 120);
      if (!l || !a || bancoId === null) return { erro: "Pedido inválido" };
      if (!descricao) return { erro: "Escreva o que é a conta" };
      if (!contaId) return { erro: "Escolha a categoria" };
      if (!valor) return { erro: "Valor inválido" };
      if (!ehFrequencia(x.freq)) return { erro: "Escolha de quanto em quanto tempo" };
      if (!inicio) return { erro: "Primeiro vencimento inválido" };
      if (vezes === null) return { erro: "Número de vezes entre 1 e 120" };
      if (principal === null) return { erro: "Valor que entrou inválido" };
      if (principal !== undefined && vezes === undefined) return { erro: "Empréstimo precisa do número de parcelas" };
      if (quem === null) return { erro: "Nome comprido demais" };
      return {
        acao: "compromisso",
        lado: l,
        descricao,
        area: a,
        contaId,
        ...(bancoId ? { bancoId } : {}),
        valor,
        freq: x.freq,
        inicio,
        ...(vezes ? { vezes } : {}),
        ...(principal ? { principal } : {}),
        ...(quem ? { quem } : {}),
      };
    }
    default:
      return { erro: "Pedido inválido" };
  }
}
