import { createHash } from "node:crypto";
import type { ConsultaSicoob, ContaSicoob } from "./boletos";
import { nfseLigada, pedirComCertificado, RecusaNfse } from "./nfseNacional";

/**
 * API de Cobrança Bancária V3 do Sicoob. Só servidor. Em produção o banco exige o e-CNPJ A1 da Sarto na
 * conexão: é o mesmo certificado da nota fiscal, já na Vercel. No ambiente de teste do banco não há
 * certificado e o token é o fixo que o portal mostra. Desligado enquanto as variáveis não existirem.
 */
const TOKEN = "https://auth.sicoob.com.br/auth/realms/cooperado/protocol/openid-connect/token";
const PRODUCAO = "https://api.sicoob.com.br/cobranca-bancaria/v3";
const TESTE = "https://sandbox.sicoob.com.br/sicoob/sandbox/cobranca-bancaria/v3";
const ESCOPOS = "boletos_inclusao boletos_consulta boletos_alteracao";
const MODALIDADE = 1;

/** Boleto de verdade só quando a variável diz */
export const ambienteSicoob = () => (process.env.SICOOB_AMBIENTE === "producao" ? ("producao" as const) : ("teste" as const));
export const contaSicoob = (): ContaSicoob => ({
  numeroCliente: Number(process.env.SICOOB_NUMERO_CLIENTE) || 0,
  conta: Number((process.env.SICOOB_CONTA ?? "").replace(/\D/g, "")) || 0,
});
export function sicoobLigado(): boolean {
  const c = contaSicoob();
  if (!process.env.SICOOB_CLIENT_ID || !c.numeroCliente || !c.conta) return false;
  return ambienteSicoob() === "producao" ? nfseLigada() : !!process.env.SICOOB_TOKEN_TESTE;
}

export class RecusaSicoob extends Error {}

interface Resposta {
  status: number;
  corpo: string;
}
async function pedir(url: string, metodo: "GET" | "POST", headers: Record<string, string>, corpo?: string): Promise<Resposta> {
  try {
    if (ambienteSicoob() === "producao") {
      const r = await pedirComCertificado(url, metodo, headers, corpo);
      return { status: r.status, corpo: r.corpo.toString("utf8") };
    }
    const r = await fetch(url, { method: metodo, headers, body: corpo, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    return { status: r.status, corpo: await r.text() };
  } catch (e) {
    throw new RecusaSicoob(e instanceof RecusaNfse ? e.message : "O Sicoob não respondeu");
  }
}

// o token do banco dura poucos minutos: guarda por instância até perto de vencer
let guardado: { token: string; ate: number } | null = null;
async function token(): Promise<string> {
  if (ambienteSicoob() === "teste") return process.env.SICOOB_TOKEN_TESTE ?? "";
  if (guardado && guardado.ate > Date.now()) return guardado.token;
  const corpo = new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.SICOOB_CLIENT_ID ?? "", scope: ESCOPOS }).toString();
  const r = await pedir(TOKEN, "POST", { "Content-Type": "application/x-www-form-urlencoded" }, corpo);
  const j = json(r) as { access_token?: unknown; expires_in?: unknown };
  if (r.status !== 200 || typeof j.access_token !== "string")
    throw new RecusaSicoob("O Sicoob recusou a entrada. Confira o Client ID, os escopos de boleto e o certificado do aplicativo.");
  guardado = { token: j.access_token, ate: Date.now() + (Math.max(60, Number(j.expires_in) || 300) - 30) * 1000 };
  return guardado.token;
}

function json(r: Resposta): Record<string, unknown> {
  try {
    const j = JSON.parse(r.corpo);
    return j && typeof j === "object" ? j : {};
  } catch {
    return {};
  }
}

async function chamar(metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<Resposta> {
  const base = process.env.SICOOB_BASE ?? (ambienteSicoob() === "producao" ? PRODUCAO : TESTE);
  const r = await pedir(
    `${base}${caminho}`,
    metodo,
    { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${await token()}`, client_id: process.env.SICOOB_CLIENT_ID ?? "" },
    corpo === undefined ? undefined : JSON.stringify(corpo),
  );
  if (r.status === 401 || r.status === 403) {
    guardado = null;
    throw new RecusaSicoob("O Sicoob recusou a entrada. Confira o aplicativo e o certificado no portal do banco.");
  }
  if (r.status >= 500) throw new RecusaSicoob("O Sicoob está fora do ar. Tente de novo em alguns minutos.");
  return r;
}
const mensagens = (r: Resposta): string[] => {
  const m = json(r).mensagens;
  const l = Array.isArray(m) ? m.flatMap((x) => (typeof x?.mensagem === "string" ? [x.mensagem.slice(0, 200)] : [])) : [];
  return l.length ? l : [`resposta ${r.status}`];
};

const texto = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
export interface BoletoNoBanco {
  nossoNumero: string;
  linha: string;
  pix: string;
}
const lerBoleto = (o: Record<string, unknown>): BoletoNoBanco | null => {
  const nossoNumero = texto(o.nossoNumero);
  return /^\d{1,20}$/.test(nossoNumero) ? { nossoNumero, linha: texto(o.linhaDigitavel), pix: texto(o.qrCode) } : null;
};

/** Número do boleto no sistema da Sarto: até 18 caracteres, sempre o mesmo para o mesmo registro */
export const seuNumero = (boletoId: string) => createHash("sha256").update(boletoId).digest("hex").slice(0, 18);

export async function incluirBoleto(corpo: unknown): Promise<BoletoNoBanco | { erros: string[] }> {
  const r = await chamar("POST", "/boletos", corpo);
  if (r.status !== 200 && r.status !== 201) return { erros: mensagens(r) };
  const b = lerBoleto((json(r).resultado ?? {}) as Record<string, unknown>);
  // aceitou, mas sem número: não dá para dizer que falhou
  if (!b) throw new RecusaSicoob("O Sicoob aceitou o pedido e não devolveu o número do boleto");
  return b;
}

const daConta = () => `numeroCliente=${contaSicoob().numeroCliente}&codigoModalidade=${MODALIDADE}`;
export async function consultarBoleto(nossoNumero: string): Promise<(ConsultaSicoob & BoletoNoBanco) | null> {
  const r = await chamar("GET", `/boletos?${daConta()}&nossoNumero=${encodeURIComponent(nossoNumero)}`);
  if (r.status !== 200) return null;
  const o = (json(r).resultado ?? {}) as Record<string, unknown>;
  const b = lerBoleto(o);
  return b ? { ...b, ...(o as ConsultaSicoob) } : null;
}

/**
 * Depois de um envio sem resposta: o boleto entrou? Procura pelo nosso número entre os do pagador. Se nem isso
 * o banco responde, para: melhor não emitir do que cobrar duas vezes.
 */
export async function procurarBoleto(doc: string, numero: string): Promise<BoletoNoBanco | null> {
  const r = await chamar("GET", `/pagadores/${encodeURIComponent(doc)}/boletos?numeroCliente=${contaSicoob().numeroCliente}`);
  if (r.status === 204) return null;
  if (r.status !== 200) throw new RecusaSicoob("Não consegui conferir no Sicoob se o boleto anterior entrou");
  const l = json(r).resultado;
  const achado = (Array.isArray(l) ? l : []).find((x) => texto(x?.seuNumero) === numero);
  return achado ? lerBoleto(achado) : null;
}

/** Tira o boleto de circulação: ninguém paga mais por ele */
export async function baixarBoleto(nossoNumero: string): Promise<{ ok: true } | { erros: string[] }> {
  const r = await chamar("POST", `/boletos/${encodeURIComponent(nossoNumero)}/baixar`, { numeroCliente: contaSicoob().numeroCliente, codigoModalidade: MODALIDADE });
  return r.status === 204 || r.status === 200 ? { ok: true } : { erros: mensagens(r) };
}

/** O PDF, gerado pelo banco na hora */
export async function pdfDoBoleto(nossoNumero: string): Promise<Uint8Array | null> {
  const r = await chamar("GET", `/boletos/segunda-via?${daConta()}&nossoNumero=${encodeURIComponent(nossoNumero)}&gerarPdf=true`);
  const b64 = texto((json(r).resultado as Record<string, unknown> | undefined)?.pdfBoleto);
  if (r.status !== 200 || !b64) return null;
  const pdf = Buffer.from(b64, "base64");
  return pdf.subarray(0, 5).toString("latin1") === "%PDF-" ? new Uint8Array(pdf) : null;
}
