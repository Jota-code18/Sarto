import { semAcento } from "./formato";

function partirCsv(linha: string, sep: string) {
  const out: string[] = [];
  let cur = "";
  let asp = false;
  for (const c of linha) {
    if (c === '"') asp = !asp;
    else if (c === sep && !asp) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Planilha genérica: devolve objetos com o cabeçalho sem acento */
export function lerCsv(t: string): Record<string, string>[] {
  const linhas = t
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = [";", "\t", ","].sort((a, b) => linhas[0].split(b).length - linhas[0].split(a).length)[0];
  const cab = partirCsv(linhas[0], sep).map((c) =>
    semAcento(c)
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, ""),
  );
  return linhas.slice(1).map((l) => {
    const p = partirCsv(l, sep);
    return Object.fromEntries(cab.map((c, i) => [c, p[i] ?? ""]));
  });
}

/**
 * Primeira categoria de uma linha do banco, com os nomes do financeiro; a pessoa troca se precisar.
 * O extrato por OFX saiu do painel: isto fica para as linhas que vierem quando o banco for ligado por API.
 */
const REGRAS: [RegExp, string][] = [
  [/repasse/, "Repasse a proprietário"],
  [/salario|folha|pro.?labore/, "RH e folha"],
  [/comiss/, "Comissões"],
  [/asaas/, "Tarifas Asaas"],
  [/aluguel/, "Aluguel"],
  [/energia|equatorial|enel/, "Energia"],
  [/saneago|agua/, "Água"],
  [/internet|telefon|vivo|claro|\btim\b/, "Contas fixas"],
  [/jetimob|canal pro|zap|olx|62 ?imoveis|clicksign|jotform|clickup|software|google|anthropic/, "Ferramentas"],
  [/meta|facebook|instagram|anuncio|marketing/, "Marketing"],
  [/tarifa|iof|juros|manutencao de conta/, "Tarifas bancárias"],
  [/darf|\bdas\b|\biss\b|imposto|simples/, "Impostos"],
];
export const categorizar = (d: string) => REGRAS.find(([re]) => re.test(semAcento(d)))?.[1] ?? "Outros";
