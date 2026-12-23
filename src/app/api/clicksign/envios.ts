import { comAcordoAssinado } from "@/lib/acordo";
import { type DocDoCard, NOMES_DOC, TIPO_ASSINADO } from "@/lib/assinaturas";
import { guardarArquivo, gravar, lerRegistros, registrarAtividades } from "@/lib/banco";
import { baixarAssinado, statusNoClicksign } from "@/lib/clicksign";
import { agora } from "@/lib/datas";
import { novoDocumento, type Partes } from "@/lib/documentos";
import type { Op } from "@/lib/sincronia";
import { tipoReal } from "@/lib/tipoArquivo";
import type { Anexo, Assinatura, ContratacaoLocacao, Despejo, Documento } from "@/lib/tipos";

/**
 * Envios ao ClickSign guardados no banco (coleção "assinaturas"). Só o servidor grava: a rota de
 * envio e o webhook. A conferência pergunta ao ClickSign; o corpo do webhook nunca decide nada.
 */
const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const PDF_MAX = 25 * 1024 * 1024;
const POR = "ClickSign";

export async function lerUm<T>(colecao: string, id: string): Promise<T | null> {
  if (!ID.test(id)) return null;
  const [r] = await lerRegistros(`&colecao=eq.${colecao}&id=eq.${encodeURIComponent(id)}`);
  return (r?.dados as T) ?? null;
}
export const lerCard = (id: string) => lerUm<ContratacaoLocacao>("contratacoes", id);

export async function documentosDoCard(id: string): Promise<Documento[]> {
  if (!ID.test(id)) return [];
  return (await lerRegistros(`&colecao=eq.documentos&dados->>contratacaoId=eq.${encodeURIComponent(id)}`)).map((r) => r.dados as Documento);
}

export async function enviosPendentes(contratacaoId?: string): Promise<Assinatura[]> {
  const doCard = contratacaoId && ID.test(contratacaoId) ? `&dados->>contratacaoId=eq.${encodeURIComponent(contratacaoId)}` : "";
  return (await lerRegistros(`&colecao=eq.assinaturas&dados->>status=eq.enviado${doCard}`)).map((r) => r.dados as Assinatura);
}
/** O que uma reserva ou um caso de despejo tem numa coleção: as minutas dele, ou todos os envios, para não mandar o mesmo duas vezes */
export async function lerDaOrigem<T>(colecao: "minutas" | "assinaturas", campo: "reservaId" | "despejoId", id: string): Promise<T[]> {
  if (!ID.test(id)) return [];
  return (await lerRegistros(`&colecao=eq.${colecao}&dados->>${campo}=eq.${encodeURIComponent(id)}`)).map((r) => r.dados as T);
}
export const enviosDaReserva = (id: string) => lerDaOrigem<Assinatura>("assinaturas", "reservaId", id);
export const enviosDoDespejo = (id: string) => lerDaOrigem<Assinatura>("assinaturas", "despejoId", id);

const areaDo = (a: Assinatura) => (a.reservaId ? "Lançamentos" : a.despejoId ? "Jurídico" : "Locação");
export async function guardarEnvio(a: Assinatura, quem: string, texto: string) {
  await gravar([{ colecao: "assinaturas", op: "salvar", id: a.id, dados: a as unknown as Record<string, unknown> }], quem);
  await registrarAtividades([{ area: areaDo(a), texto }], quem, "clicksign");
}

/** Baixa o PDF assinado para a pasta da coleção; null quando o que veio não é um PDF que caiba no painel */
async function guardarPdf(a: Assinatura, pasta: "documentos" | "reservas" | "despejos"): Promise<string | null> {
  const bytes = await baixarAssinado(a.id, a.documentoId);
  if (bytes.length > PDF_MAX || tipoReal(bytes) !== "pdf") return null;
  // caminho fixo por envelope: dois avisos ao mesmo tempo não guardam o arquivo duas vezes
  const caminho = `${pasta}/${a.id
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase()
    .slice(0, 14)
    .padEnd(6, "0")}.pdf`;
  try {
    await guardarArquivo(caminho, bytes, "application/pdf");
  } catch {
    // já guardado por um aviso anterior
  }
  return `nuvem:${caminho}`;
}

/** O contrato de reserva e o acordo assinados ficam na pasta da coleção deles: quem não lê a reserva ou o caso não abre */
async function guardarNaOrigem(a: Assinatura, pasta: "reservas" | "despejos", quando: string): Promise<Anexo | undefined> {
  const chave = await guardarPdf(a, pasta);
  return chave ? { chave, nome: a.arquivo.nome.replace(/\.docx$/i, ".pdf"), em: quando, por: POR } : undefined;
}

/** O PDF assinado vira um documento do card (e do contrato, se o card já foi ativado) */
async function guardarAssinado(a: Assinatura & { doc: DocDoCard }, quando: string): Promise<Op | null> {
  const chave = await guardarPdf(a, "documentos");
  if (!chave) return null;
  const card = await lerCard(a.contratacaoId);
  const contratoId = card ? undefined : (await documentosDoCard(a.contratacaoId)).find((d) => d.contratoId)?.contratoId;
  const vazio = { nome: "", doc: "", tel: "", email: "" };
  const partes: Partes = {
    contratacaoId: a.contratacaoId,
    contratoId,
    imovel: card?.imovel ?? "",
    proprietario: card?.proprietario ?? vazio,
    inquilino: card?.inquilino ?? vazio,
  };
  const nome = `${NOMES_DOC[a.doc]} assinado (ClickSign)`;
  const doc = novoDocumento({ tipo: TIPO_ASSINADO[a.doc], nome, dono: "contrato" }, partes, { chave, nome: a.arquivo.nome, em: quando, por: POR }, `cs-${a.id}`.slice(0, 60));
  return { colecao: "documentos", op: "salvar", id: doc.id, dados: doc as unknown as Record<string, unknown> };
}

/**
 * Pergunta ao ClickSign como está cada envio pendente e grava o que mudou. Devolve quantos
 * fecharam. Um envelope que falha não impede os outros.
 */
export async function conferirEnvios(envios: Assinatura[]): Promise<{ assinados: number; cancelados: number }> {
  let assinados = 0;
  let cancelados = 0;
  for (const a of envios.filter((x) => x.status === "enviado")) {
    try {
      const status = await statusNoClicksign(a.id);
      if (!status || status === "enviado") continue;
      const quando = agora();
      const ops: Op[] = [];
      let n: Assinatura = { ...a, status, concluido: { por: POR, em: quando } };
      if (status === "assinado") {
        if (a.doc === "reserva") n = { ...n, assinado: await guardarNaOrigem(a, "reservas", quando) };
        else if (a.doc === "acordo") {
          n = { ...n, assinado: await guardarNaOrigem(a, "despejos", quando) };
          const antes = await lerUm<Despejo>("despejos", a.despejoId ?? "");
          const caso = antes && comAcordoAssinado(antes, [n]);
          if (caso && caso !== antes) ops.push({ colecao: "despejos", op: "salvar", id: caso.id, dados: caso as unknown as Record<string, unknown> });
        } else {
          const doc = await guardarAssinado({ ...a, doc: a.doc }, quando);
          if (doc) {
            ops.push(doc);
            n = { ...n, documentoAssinado: doc.id };
          }
        }
        assinados++;
      } else cancelados++;
      ops.push({ colecao: "assinaturas", op: "salvar", id: n.id, dados: n as unknown as Record<string, unknown> });
      await gravar(ops, POR);
      const doCard = !a.reservaId && !a.despejoId;
      const o = doCard ? NOMES_DOC[a.doc].toLowerCase() : a.arquivo.nome.replace(/\.docx$/i, "");
      const card = doCard ? await lerCard(a.contratacaoId) : null;
      const onde = card?.imovel ? ` de ${card.imovel}` : "";
      await registrarAtividades(
        [
          {
            area: areaDo(a),
            texto: `${o}${onde} ${status === "assinado" ? "assinado por todos no ClickSign" : "cancelado ou recusado no ClickSign"}`,
          },
        ],
        POR,
        "clicksign",
      );
    } catch {
      // segue para o próximo; o próximo aviso ou o "Conferir agora" tenta de novo
    }
  }
  return { assinados, cancelados };
}
