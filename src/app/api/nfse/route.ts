import { bancoLigado, guardarArquivo, gravar, lerRegistros, registrarAtividades } from "@/lib/banco";
import { agora } from "@/lib/datas";
import { brl } from "@/lib/formato";
import { type DadosNota, faltaConfigurar, idDps, notaDaConta, proximoNumero, type RegimeNfse } from "@/lib/nfse";
import { ambienteNfse, assinarDps, baixarDanfse, certificado, chaveDaDps, enviarDps, nfseLigada, RecusaNfse } from "@/lib/nfseNacional";
import { mesmaOrigem } from "@/lib/protecao";
import { REGRAS } from "@/lib/regras";
import type { ContaPagar, NotaFiscal, PessoaSarto, Regras } from "@/lib/tipos";
import { naoEntrou, pode, quemPede, semPermissao } from "../quem";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const recusa = (status: number, erro: string) => Response.json({ erro }, { status });
const idNota = (contaId: string) => `nf-${contaId}`.slice(0, 60);

async function ler<T>(colecao: string, id: string): Promise<T | null> {
  const [r] = await lerRegistros(`&colecao=eq.${colecao}&id=eq.${encodeURIComponent(id)}`);
  return (r?.dados as T) ?? null;
}
const lerRegras = async (): Promise<Regras> => ({ ...REGRAS, ...((await ler<Partial<Regras>>("config", "regras")) ?? {}) });
const guardar = (n: NotaFiscal, quem: string) => gravar([{ colecao: "notasFiscais", op: "salvar", id: n.id, dados: n as unknown as Record<string, unknown> }], quem);

/** Data e hora de Brasília, um minuto atrás: a Sefin recusa emissão "no futuro" por diferença de relógio */
function emissao(): string {
  const d = new Date(Date.now() - 60_000 - 3 * 3600_000);
  return `${d.toISOString().slice(0, 19)}-03:00`;
}

/** A tela pergunta se dá para emitir: certificado na Vercel, ambiente e o que falta nas Configurações */
export async function GET(req: Request) {
  const p = await quemPede();
  if (!p) return naoEntrou();
  if (!pode(p, "notasFiscais", false)) return semPermissao();
  const contaId = new URL(req.url).searchParams.get("danfse") ?? "";
  if (!contaId) {
    const falta = bancoLigado() ? faltaConfigurar(await lerRegras()) : [];
    return Response.json({ ligada: nfseLigada() && bancoLigado(), ambiente: ambienteNfse(), falta });
  }
  if (!ID.test(contaId) || !bancoLigado() || !nfseLigada()) return recusa(400, "Pedido inválido");
  const nota = await ler<NotaFiscal>("notasFiscais", idNota(contaId));
  if (!nota?.chave || nota.situacao !== "autorizada") return recusa(404, "Nota não encontrada");
  try {
    const pdf = await baixarDanfse(nota.chave, nota.ambiente);
    return new Response(pdf as unknown as BodyInit, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="nota-${nota.numero}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return recusa(502, e instanceof RecusaNfse ? e.message : "Não consegui baixar o PDF da nota");
  }
}

/**
 * Emite a nota de uma receita. O valor e quem paga vêm da conta gravada no banco, não do navegador.
 * Antes de enviar, a nota fica "enviando" com o número reservado; num reenvio o servidor pergunta à
 * Sefin se aquela DPS já virou nota, então uma receita nunca gera duas notas.
 */
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(403, "Pedido recusado");
  if (!bancoLigado() || !nfseLigada()) return recusa(503, "Nota fiscal ainda não configurada");
  const texto = await req.text();
  if (texto.length > 4096) return recusa(413, "Pedido grande demais");
  let corpo: Record<string, unknown>;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return recusa(400, "Pedido inválido");
  }
  const quem = await quemPede();
  if (!quem) return naoEntrou();
  if (!pode(quem, "contasPagar", true) || !pode(quem, "notasFiscais", false)) return semPermissao();
  const nome = quem.login ? quem.eu.nome : typeof corpo.quem === "string" && corpo.quem.trim() ? corpo.quem.trim().slice(0, 120) : "Painel";
  const contaId = typeof corpo.contaId === "string" ? corpo.contaId : "";
  // ISS retido é escolha de quem emite; sem ela, vale o padrão (empresa retém). A alíquota vem das Configurações.
  if (corpo.issRetido !== undefined && typeof corpo.issRetido !== "boolean") return recusa(400, "Pedido inválido");
  const issRetido = corpo.issRetido as boolean | undefined;
  if (!ID.test(contaId)) return recusa(400, "Pedido inválido");

  let conta: ContaPagar | null;
  let regras: Regras;
  let antes: NotaFiscal | null;
  let todas: NotaFiscal[];
  let pessoa: PessoaSarto | undefined;
  try {
    [conta, regras, antes] = await Promise.all([ler<ContaPagar>("contasPagar", contaId), lerRegras(), ler<NotaFiscal>("notasFiscais", idNota(contaId))]);
    if (!conta) return recusa(404, "Receita não encontrada. Salve a receita antes de emitir.");
    if (antes?.situacao === "autorizada") return Response.json({ ok: true, nota: antes });
    todas = (await lerRegistros("&colecao=eq.notasFiscais")).map((r) => r.dados as NotaFiscal);
    pessoa = conta.pessoaId && ID.test(conta.pessoaId) ? ((await ler<PessoaSarto>("pessoas", conta.pessoaId)) ?? undefined) : undefined;
  } catch {
    return recusa(502, "Não consegui ler a receita no banco");
  }
  const n = notaDaConta(conta, pessoa, regras, issRetido);
  if ("erro" in n) return recusa(400, n.erro);

  let cert: ReturnType<typeof certificado>;
  try {
    cert = certificado();
  } catch (e) {
    return recusa(502, e instanceof RecusaNfse ? e.message : "Não consegui abrir o certificado");
  }
  if (cert.validoAte.getTime() < Date.now()) return recusa(400, "O certificado digital venceu. Ponha o novo na Vercel.");

  const ambiente = ambienteNfse();
  // reenvio no mesmo ambiente usa o mesmo número: se a primeira tentativa chegou, a Sefin já tem a nota
  const numero = antes && antes.ambiente === ambiente ? antes.numero : proximoNumero(todas, ambiente);
  const dados: DadosNota = {
    ambiente,
    cnpj: cert.cnpj,
    inscricaoMunicipal: regras.nfseInscricaoMunicipal ?? "",
    regime: regras.nfseRegime as RegimeNfse,
    numero,
    emissao: emissao(),
    ...n,
  };
  const nota: NotaFiscal = {
    id: idNota(contaId),
    contaId,
    ambiente,
    numero,
    idDps: idDps(cert.cnpj, numero),
    situacao: "enviando",
    valor: n.valor,
    tomador: n.tomador.nome,
    issRetido: n.issRetido,
    ...(n.aliquota ? { aliquota: n.aliquota } : {}),
    em: agora(),
    por: nome,
  };

  try {
    const ja = antes ? await chaveDaDps(nota.idDps, ambiente) : null;
    let resultado: Awaited<ReturnType<typeof enviarDps>>;
    if (ja) resultado = { chave: ja };
    else {
      await guardar(nota, nome);
      resultado = await enviarDps(assinarDps(dados, cert).xml, ambiente);
    }
    if ("erros" in resultado) {
      await guardar({ ...nota, situacao: "recusada", erros: resultado.erros }, nome);
      return recusa(422, `A Sefin Nacional recusou: ${resultado.erros.join("; ")}`);
    }
    const feita: NotaFiscal = { ...nota, situacao: "autorizada", chave: resultado.chave };
    await guardar(feita, nome);
    // a pasta é o nome da coleção: a política do bucket deixa ver o XML só quem lê as notas fiscais
    if (resultado.xml) await guardarArquivo(`notasFiscais/${resultado.chave}.xml`, new TextEncoder().encode(resultado.xml), "application/xml").catch(() => {});
    await registrarAtividades(
      [{ area: "Financeiro", texto: `emitiu a nota fiscal ${numero}${ambiente === "teste" ? " (teste)" : ""} de ${brl(n.valor)} para ${n.tomador.nome}` }],
      nome,
      "nfse",
    );
    return Response.json({ ok: true, nota: feita });
  } catch (e) {
    if (e instanceof RecusaNfse) return recusa(502, e.message);
    // sem resposta: a nota fica "enviando" e o próximo clique confere na Sefin antes de reenviar
    return recusa(502, "Não tive resposta da Sefin Nacional. Tente de novo: o painel confere se a nota já saiu antes de reenviar.");
  }
}
