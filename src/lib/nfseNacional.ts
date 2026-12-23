import { createHash, createSign } from "node:crypto";
import https from "node:https";
import { gunzipSync, gzipSync } from "node:zlib";
import forge from "node-forge";
import { type Ambiente, type DadosNota, dpsAssinada, infDps, lerResposta, signedInfo } from "./nfse";

/**
 * Fala com a Sefin Nacional da NFS-e: assina a DPS com o certificado A1 da Sarto e envia por TLS
 * mútuo. Só servidor: o certificado e a senha ficam nas variáveis da Vercel.
 */
const ENDERECOS: Record<Ambiente, { sefin: string; adn: string }> = {
  producao: { sefin: "https://sefin.nfse.gov.br/SefinNacional", adn: "https://adn.nfse.gov.br" },
  teste: { sefin: "https://sefin.producaorestrita.nfse.gov.br/SefinNacional", adn: "https://adn.producaorestrita.nfse.gov.br" },
};

/** Produção só quando a variável diz; até lá, toda nota vai para a produção restrita, que não vale */
export const ambienteNfse = (): Ambiente => (process.env.NFSE_AMBIENTE === "producao" ? "producao" : "teste");
export const nfseLigada = () => !!(process.env.CERTIFICADOPFX_SARTO && process.env.SENHA_CERTIFICADO_SARTO);

export class RecusaNfse extends Error {}

interface Certificado {
  chave: string;
  cert: string;
  certB64: string;
  cnpj: string;
  validoAte: Date;
}
let guardado: Certificado | null = null;

/** Lê o .pfx (em base64 na variável) uma vez por instância */
export function certificado(): Certificado {
  if (guardado) return guardado;
  const b64 = (process.env.CERTIFICADOPFX_SARTO ?? "").replace(/^data:[^,]*,/, "").replace(/\s/g, "");
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(b64)), process.env.SENHA_CERTIFICADO_SARTO ?? "");
  } catch {
    throw new RecusaNfse("Não consegui abrir o certificado. Confira na Vercel o arquivo (em base64) e a senha.");
  }
  const chaves = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert).filter((c): c is forge.pki.Certificate => !!c);
  const chave = chaves[0]?.key;
  // o certificado da Sarto é o que não assina outros (o resto é a cadeia da AC)
  const cert = certs.find((c) => !certs.some((o) => o !== c && o.issuer.hash === c.subject.hash)) ?? certs[0];
  if (!chave || !cert) throw new RecusaNfse("O certificado não tem a chave privada. Exporte o .pfx de novo com a chave.");
  const cn = String(cert.subject.getField("CN")?.value ?? "");
  const cnpj = /(\d{14})\s*$/.exec(cn)?.[1] ?? /\d{14}/.exec(cn)?.[0] ?? "";
  if (!cnpj) throw new RecusaNfse("Não achei o CNPJ no certificado. Ele precisa ser um e-CNPJ A1.");
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  guardado = {
    chave: forge.pki.privateKeyToPem(chave),
    cert: forge.pki.certificateToPem(cert),
    certB64: forge.util.encode64(der),
    cnpj,
    validoAte: cert.validity.notAfter,
  };
  return guardado;
}

/** Assina o infDPS (XMLDSig enveloped, C14N, RSA-SHA256) e devolve a DPS pronta para enviar */
export function assinarDps(d: DadosNota, c: Pick<Certificado, "chave" | "certB64">): { id: string; xml: string } {
  const inf = infDps(d);
  const resumo = createHash("sha256").update(inf.canonico, "utf8").digest("base64");
  const si = signedInfo(inf.id, resumo);
  const assinatura = createSign("RSA-SHA256").update(si, "utf8").sign(c.chave, "base64");
  return { id: inf.id, xml: dpsAssinada(inf, si, assinatura, c.certB64) };
}

interface Resposta {
  status: number;
  corpo: Buffer;
}

const pedir = (url: string, metodo: "GET" | "POST", corpo?: string) =>
  pedirComCertificado(url, metodo, { Accept: "application/json", ...(corpo ? { "Content-Type": "application/json" } : {}) }, corpo);

/** Pedido por TLS mútuo com o e-CNPJ da Sarto: a Sefin e o Sicoob só atendem assim */
export async function pedirComCertificado(url: string, metodo: "GET" | "POST", headers: Record<string, string>, corpo?: string): Promise<Resposta> {
  const c = certificado();
  const u = new URL(url);
  return new Promise((ok, falha) => {
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: metodo,
        key: c.chave,
        cert: c.cert,
        timeout: 30_000,
        headers: { ...headers, ...(corpo ? { "Content-Length": Buffer.byteLength(corpo) } : {}) },
      },
      (res) => {
        const partes: Buffer[] = [];
        res.on("data", (p: Buffer) => partes.push(p));
        res.on("end", () => ok({ status: res.statusCode ?? 0, corpo: Buffer.concat(partes) }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("tempo esgotado")));
    req.on("error", falha);
    if (corpo) req.write(corpo);
    req.end();
  });
}

const base = (a: Ambiente) => process.env.NFSE_BASE ?? ENDERECOS[a].sefin;
const json = (r: Resposta) => {
  try {
    return JSON.parse(r.corpo.toString("utf8"));
  } catch {
    return {};
  }
};

/** Envia a DPS. Devolve a chave da nota e o XML dela, ou as mensagens da recusa */
export async function enviarDps(xml: string, a: Ambiente): Promise<{ chave: string; xml?: string } | { erros: string[] }> {
  const r = await pedir(`${base(a)}/nfse`, "POST", JSON.stringify({ dpsXmlGZipB64: gzipSync(Buffer.from(xml, "utf8")).toString("base64") }));
  if (r.status >= 500) throw new RecusaNfse("A Sefin Nacional está fora do ar. Tente de novo em alguns minutos.");
  const lido = lerResposta(json(r));
  if ("erros" in lido) return lido;
  return { chave: lido.chave, ...(lido.xmlB64 ? { xml: gunzipSync(Buffer.from(lido.xmlB64, "base64")).toString("utf8") } : {}) };
}

/** A DPS já virou nota? Pergunta pela identificação, para um reenvio nunca gerar duas notas */
export async function chaveDaDps(id: string, a: Ambiente): Promise<string | null> {
  const r = await pedir(`${base(a)}/dps/${id}`, "GET");
  if (r.status !== 200) return null;
  const o = json(r) as { chaveAcesso?: unknown };
  return typeof o.chaveAcesso === "string" && /^\d{50}$/.test(o.chaveAcesso) ? o.chaveAcesso : null;
}

/** O PDF da nota (DANFSe), gerado pelo Ambiente de Dados Nacional */
export async function baixarDanfse(chave: string, a: Ambiente): Promise<Uint8Array> {
  const r = await pedir(`${process.env.NFSE_BASE ?? ENDERECOS[a].adn}/danfse/${chave}`, "GET");
  if (r.status !== 200) throw new RecusaNfse("A Sefin Nacional não entregou o PDF da nota agora.");
  return new Uint8Array(r.corpo);
}
