import { type Dia, diasEntre, hoje, lerData, maisDias } from "./datas";
import { arred, lerValor, soDigitos } from "./formato";
import type { ContaTipo } from "./tipos";

/**
 * Linha digitável e código de barras (padrão FEBRABAN). O boleto de banco tem 47 números e traz valor
 * e vencimento; a conta de água, luz e imposto tem 48, começa com 8 e só traz o valor. Os dígitos
 * verificadores são conferidos: um número trocado vira aviso, nunca um valor errado.
 */
export interface LinhaLida {
  linha: string;
  valor?: number;
  vencimento?: Dia;
  /** que conta é, quando a linha diz: imposto da prefeitura, água ou energia */
  conta?: ContaTipo;
}
export type Leitura = { ok: true; lida: LinhaLida } | { ok: false; erro: string };

const mod10 = (t: string) => {
  let soma = 0;
  for (let i = t.length - 1, peso = 2; i >= 0; i--, peso = 3 - peso) {
    const p = Number(t[i]) * peso;
    soma += p > 9 ? p - 9 : p;
  }
  return (10 - (soma % 10)) % 10;
};
const restoMod11 = (t: string) => {
  let soma = 0;
  for (let i = t.length - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(t[i]) * peso;
  return soma % 11;
};
/** Boleto de banco: resto 0, 1 ou 10 dá dígito 1 */
const dvBanco = (t: string) => {
  const d = 11 - restoMod11(t);
  return d > 9 ? 1 : d;
};
/** Conta de consumo e imposto: resto 0 ou 1 dá dígito 0 */
const dvConsumo = (t: string) => {
  const r = restoMod11(t);
  return r < 2 ? 0 : 11 - r;
};

/** Os 4 números do vencimento contam dias; chegaram a 9999 em 21/02/2025 e recomeçaram do 1000 */
const BASE_ANTIGA: Dia = "1997-10-07";
const BASE_NOVA: Dia = "2022-05-29";
function vencimentoDoFator(fator: number, ref: Dia): Dia | undefined {
  if (fator < 1000) return undefined;
  const antiga = maisDias(BASE_ANTIGA, fator);
  const nova = maisDias(BASE_NOVA, fator);
  return Math.abs(diasEntre(nova, ref)) <= Math.abs(diasEntre(antiga, ref)) ? nova : antiga;
}

const TROCADO = "Tem número trocado ou faltando nesta linha. Confira com o boleto.";

/** Do código de barras (44) para a linha digitável */
const linhaDoBanco = (b: string) => {
  const c1 = b.slice(0, 4) + b.slice(19, 24);
  const c2 = b.slice(24, 34);
  const c3 = b.slice(34, 44);
  return `${c1}${mod10(c1)}${c2}${mod10(c2)}${c3}${mod10(c3)}${b[4]}${b.slice(5, 19)}`;
};

function doBanco(linha: string, ref: Dia): Leitura {
  const campos: [string, string][] = [
    [linha.slice(0, 9), linha[9]],
    [linha.slice(10, 20), linha[20]],
    [linha.slice(21, 31), linha[31]],
  ];
  if (campos.some(([c, dv]) => mod10(c) !== Number(dv))) return { ok: false, erro: TROCADO };
  const semDv = linha.slice(0, 4) + linha.slice(33) + linha.slice(4, 9) + linha.slice(10, 20) + linha.slice(21, 31);
  if (dvBanco(semDv) !== Number(linha[32])) return { ok: false, erro: TROCADO };
  const valor = arred(Number(linha.slice(37)) / 100);
  const vencimento = vencimentoDoFator(Number(linha.slice(33, 37)), ref);
  return { ok: true, lida: { linha, ...(valor ? { valor } : {}), ...(vencimento ? { vencimento } : {}) } };
}

const SEGMENTO: Record<string, ContaTipo> = { "1": "iptu", "2": "agua", "3": "energia" };

function doConsumo(linha: string): Leitura {
  const blocos = [0, 12, 24, 36].map((i) => linha.slice(i, i + 12));
  const barra = blocos.map((b) => b.slice(0, 11)).join("");
  const dv = "67".includes(barra[2]) ? mod10 : "89".includes(barra[2]) ? dvConsumo : null;
  if (!dv || blocos.some((b) => dv(b.slice(0, 11)) !== Number(b[11])) || dv(barra.slice(0, 3) + barra.slice(4)) !== Number(barra[3])) return { ok: false, erro: TROCADO };
  // 6 e 8: valor em reais; 7 e 9: quantidade de moeda, que não é o valor a pagar
  const valor = "68".includes(barra[2]) ? arred(Number(barra.slice(4, 15)) / 100) : 0;
  const conta = SEGMENTO[barra[1]];
  return { ok: true, lida: { linha, ...(valor ? { valor } : {}), ...(conta ? { conta } : {}) } };
}

/** Lê o que foi colado: linha com pontos e espaços ou os 44 números do código de barras */
export function lerLinha(texto: string, ref: Dia = hoje()): Leitura {
  const n = soDigitos(texto);
  // conta de consumo e imposto sempre começam com 8
  if (n.length === 48) return n[0] === "8" ? doConsumo(n) : { ok: false, erro: TROCADO };
  if (n.length === 47) return doBanco(n, ref);
  if (n.length === 44) {
    if (n[0] !== "8") return doBanco(linhaDoBanco(n), ref);
    const dv = "67".includes(n[2]) ? mod10 : dvConsumo;
    return doConsumo([0, 11, 22, 33].map((i) => n.slice(i, i + 11) + dv(n.slice(i, i + 11))).join(""));
  }
  return { ok: false, erro: `A linha digitável tem 47 ou 48 números; aqui há ${n.length}.` };
}

/** Do jeito que vem impressa, para conferir com o papel */
export function formatarLinha(linha: string) {
  const n = soDigitos(linha);
  if (n.length === 48) return [0, 12, 24, 36].map((i) => `${n.slice(i, i + 11)}-${n[i + 11]}`).join(" ");
  if (n.length === 47) return `${n.slice(0, 5)}.${n.slice(5, 10)} ${n.slice(10, 15)}.${n.slice(15, 21)} ${n.slice(21, 26)}.${n.slice(26, 32)} ${n[32]} ${n.slice(33)}`;
  return linha;
}

/** Acha a linha digitável no meio do texto de um PDF: só vale a que passa nos dígitos verificadores */
function acharLinha(texto: string, ref: Dia): LinhaLida | undefined {
  // cada trecho de números, pontos, traços e espaços; a linha pode começar em qualquer grupo dele
  for (const [trecho] of texto.matchAll(/\d[\d.\-\s]{42,}\d/g)) {
    const grupos = trecho.split(/\s+/).map(soDigitos).filter(Boolean);
    for (let i = 0; i < grupos.length; i++) {
      let n = "";
      for (let j = i; j < grupos.length && n.length < 48; j++) {
        n += grupos[j];
        if (n.length !== 47 && n.length !== 48) continue;
        const l = lerLinha(n, ref);
        if (l.ok) return l.lida;
      }
    }
  }
  return undefined;
}

/** O que dá para tirar do PDF da conta, para a pessoa conferir antes de salvar */
export function lerConta(texto: string, ref: Dia = hoje()): Partial<LinhaLida> {
  const l = acharLinha(texto, ref);
  const dia = /venc(?:imento|\.|to)?[^\d]{0,60}(\d{2}\/\d{2}\/\d{4})/i.exec(texto)?.[1];
  const total = /total\s+(?:a\s+pagar|da\s+(?:fatura|conta))[^\d]{0,40}(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(texto)?.[1];
  const vencimento = l?.vencimento ?? (dia ? (lerData(dia) ?? undefined) : undefined);
  const valor = l?.valor ?? (total ? lerValor(total) : undefined);
  return { ...l, ...(vencimento ? { vencimento } : {}), ...(valor ? { valor } : {}) };
}
