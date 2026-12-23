import { emailsDe } from "./contatos";
import { br, brCompLongo, type Dia, diasEntre, hoje } from "./datas";
import { emDespejo } from "./despejo";
import { donosDe, partesDoRepasse, PRINCIPAL } from "./donos";
import { linhasDoExtrato } from "./fatura";
import { brl, idFixo } from "./formato";
import { acrescimos, intermediacao, situacao, totalCobranca } from "./locacao";
import type { Boleto, Cobranca, Contrato, Despejo, EmailEnviado, Regras, Repasse, SituacaoEmail } from "./tipos";

/** E-mails automáticos do aluguel: quando saem, para quem e o texto. Quem envia é src/lib/correio.ts, no servidor. */
export const PASSOS = [10, 5, 1, 0, -1, -3];
export const nomePasso = (p: number) => (p === 0 ? "No dia do vencimento" : `${Math.abs(p)} ${Math.abs(p) === 1 ? "dia" : "dias"} ${p > 0 ? "antes" : "depois"}`);

export const SITUACAO_EMAIL: Record<SituacaoEmail, { nome: string; tom: "ok" | "neutro" | "alerta" | "erro" }> = {
  na_fila: { nome: "Na fila", tom: "neutro" },
  enviado: { nome: "Enviado", tom: "neutro" },
  entregue: { nome: "Entregue", tom: "ok" },
  lido: { nome: "Lido", tom: "ok" },
  devolvido: { nome: "Devolvido", tom: "erro" },
  falhou: { nome: "Não saiu", tom: "erro" },
  spam: { nome: "Marcado como spam", tom: "erro" },
};

/** A régua do contrato; sem escolha própria, a de Configurações */
export const reguaDe = (k: Pick<Contrato, "regua">, r: Pick<Regras, "emailPassos">) => k.regua ?? r.emailPassos;
/** Um por passo da régua: a rotina pode rodar de novo no mesmo dia e o aviso não repete */
export const idDoAviso = (cobrancaId: string, passo: number) => idFixo("em", cobrancaId, passo);
/** À mão, um por dia: dois cliques, ou duas pessoas, não mandam dois */
export const idDoEnvio = (origemId: string, dia: Dia, donoId = "") => idFixo("em", origemId, ...(donoId ? [donoId] : []), `m${dia.replace(/-/g, "")}`);

export interface AvisoDoDia {
  contrato: Contrato;
  cobranca: Cobranca;
  passo: number;
}
/**
 * Os avisos que saem hoje: fatura em aberto, no passo exato da régua e ainda não mandado. Dia que passou não
 * volta: avisar "vence em 5 dias" faltando 3 confunde mais do que ajuda. Contrato com caso de despejo aberto não recebe.
 */
export function avisosDoDia(
  contratos: Contrato[],
  cobrancas: Cobranca[],
  emails: Pick<EmailEnviado, "id">[],
  r: Pick<Regras, "emailPassos">,
  ref: Dia = hoje(),
  despejos: readonly Pick<Despejo, "contratoId" | "fim">[] = [],
): AvisoDoDia[] {
  const mandados = new Set(emails.map((e) => e.id));
  return cobrancas.flatMap((cobranca) => {
    const contrato = contratos.find((k) => k.id === cobranca.contratoId);
    if (!contrato || contrato.status === "encerrado" || intermediacao(contrato) || cobranca.pagoEm || totalCobranca(cobranca) <= 0 || emDespejo(contrato.id, despejos)) return [];
    const passo = diasEntre(ref, cobranca.vencimento);
    if (!reguaDe(contrato, r).includes(passo) || mandados.has(idDoAviso(cobranca.id, passo)) || !emailsDe(contrato.inquilino).length) return [];
    return [{ contrato, cobranca, passo }];
  });
}

/** Contratos com régua ligada e sem e-mail do inquilino: o aviso não tem para onde ir */
export const semEmail = (contratos: Contrato[], r: Pick<Regras, "emailPassos">) =>
  contratos.filter((k) => k.status !== "encerrado" && !intermediacao(k) && reguaDe(k, r).length > 0 && !emailsDe(k.inquilino).length);

// ---- texto ----

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface Mensagem {
  assunto: string;
  texto: string;
  html: string;
}
interface Corpo {
  assunto: string;
  nome: string;
  abre: string;
  linhas: [string, string][];
  /** a última linha em destaque */
  total?: [string, string];
  copiar?: { nome: string; valor: string }[];
  fecha: string;
}
/** Um molde só para todos: título, tabela de valores e fecho. HTML simples, que todo leitor de e-mail abre. */
function montar(c: Corpo): Mensagem {
  const primeiro = c.nome.trim().split(/\s+/)[0] ?? "";
  const ola = primeiro ? `Olá, ${primeiro}.` : "Olá.";
  const todas = [...c.linhas, ...(c.total ? [c.total] : [])];
  const texto = [
    ola,
    "",
    c.abre,
    "",
    ...todas.map(([n, v]) => `${n}: ${v}`),
    ...(c.copiar ?? []).flatMap((x) => ["", `${x.nome}:`, x.valor]),
    "",
    c.fecha,
    "",
    "Sarto Imóveis, locação",
  ].join("\n");
  const celula = "padding:8px 0;border-bottom:1px solid #e4e4e2;font-size:14px;";
  const linha = ([n, v]: [string, string], forte = false) =>
    `<tr><td style="${celula}color:#5c5c5a">${escapar(n)}</td><td style="${celula}text-align:right;${forte ? "font-weight:600;font-size:16px;" : ""}">${escapar(v)}</td></tr>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(c.assunto)}</title></head>
<body style="margin:0;background:#f5f5f4;color:#262626;font-family:Poppins,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="padding:20px 24px;background:#262626;color:#f5f5f4;border-radius:16px 16px 0 0;font-size:15px;font-weight:600">Sarto Imóveis</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 12px;font-size:15px">${escapar(ola)}</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5">${escapar(c.abre)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${c.linhas.map((l) => linha(l)).join("")}${c.total ? linha(c.total, true) : ""}</table>
${(c.copiar ?? [])
  .map(
    (x) =>
      `<p style="margin:16px 0 4px;font-size:13px;color:#5c5c5a">${escapar(x.nome)}</p><p style="margin:0;padding:12px;background:#f5f5f4;border-radius:8px;font-family:monospace;font-size:13px;word-break:break-all">${escapar(x.valor)}</p>`,
  )
  .join("")}
<p style="margin:16px 0 0;font-size:14px;line-height:1.5">${escapar(c.fecha)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { assunto: c.assunto, texto, html };
}

/** O aviso do aluguel, conforme falta para vencer, vence hoje ou já venceu */
export function emailCobranca(c: Cobranca, k: Contrato, boleto?: Pick<Boleto, "linha" | "pix">, ref: Dia = hoje()): Mensagem {
  const s = situacao(c, ref);
  const a = acrescimos(c, k, ref);
  const v = br(c.vencimento);
  const dias = diasEntre(ref, c.vencimento);
  const mes = brCompLongo(c.comp);
  const assunto =
    s === "atrasada"
      ? `Aluguel em atraso: ${k.imovel}, venceu em ${v}`
      : s === "vence_hoje"
        ? `Seu aluguel vence hoje: ${k.imovel}`
        : `Aluguel de ${mes}: ${k.imovel}, vence em ${v}`;
  const abre =
    s === "atrasada"
      ? `Não identificamos o pagamento do aluguel do imóvel ${k.imovel}, vencido em ${v} (${a.dias} ${a.dias === 1 ? "dia" : "dias"}).`
      : s === "vence_hoje"
        ? `O aluguel do imóvel ${k.imovel} vence hoje.`
        : `O aluguel do imóvel ${k.imovel} vence em ${v}${dias === 1 ? ", amanhã" : ""}.`;
  const total = totalCobranca(c);
  return montar({
    assunto,
    nome: k.inquilino.nome,
    abre,
    linhas: [
      ["Mês", mes],
      ["Vencimento", v],
      ...(s === "atrasada"
        ? ([
            ["Valor da fatura", brl(total)],
            ["Multa", brl(a.multa)],
            ["Juros", brl(a.juros)],
          ] as [string, string][])
        : []),
    ],
    total: [s === "atrasada" ? "Total hoje" : "Valor", brl(a.total)],
    copiar: [...(boleto?.pix ? [{ nome: "Pix copia e cola", valor: boleto.pix }] : []), ...(boleto?.linha ? [{ nome: "Linha digitável do boleto", valor: boleto.linha }] : [])],
    fecha: "Se já pagou, desconsidere este aviso. Se precisar conversar sobre o pagamento, responda este e-mail.",
  });
}

/** Para quem recebe o repasse: o extrato do mês e a parte de cada pessoa */
export function emailsDoRepasse(r: Repasse, k: Contrato, c?: Cobranca): { donoId: string; para: string[]; mensagem: Mensagem }[] {
  const partes = partesDoRepasse(r, k);
  const contato = (id: string) => (id === PRINCIPAL ? k.proprietario : k.coproprietarios?.find((x) => x.id === id));
  const parte = (id: string) => donosDe(k).find((d) => d.id === id)?.parte;
  return partes.flatMap((p) => {
    const para = emailsDe(contato(p.id));
    if (!para.length) return [];
    const pct = parte(p.id);
    return [
      {
        donoId: p.id,
        para,
        mensagem: montar({
          assunto: `${r.pagoEm ? "Repasse feito" : "Repasse"} de ${brCompLongo(r.comp)}: ${k.imovel}`,
          nome: p.nome,
          abre: r.pagoEm ? `O repasse do aluguel do imóvel ${k.imovel} foi feito em ${br(r.pagoEm)}.` : `Este é o extrato do aluguel do imóvel ${k.imovel}.`,
          linhas: [
            ...linhasDoExtrato(r, c).map(([n, v]): [string, string] => [n, brl(v)]),
            ...(partes.length > 1 ? ([["Total do repasse", brl(r.liquido)]] as [string, string][]) : []),
          ],
          total: [partes.length > 1 ? `Sua parte${pct ? ` (${pct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%)` : ""}` : "Total do repasse", brl(p.valor)],
          fecha: "Qualquer dúvida sobre os valores, responda este e-mail.",
        }),
      },
    ];
  });
}

// ---- aviso do provedor (Resend) ----

const EVENTOS: Record<string, SituacaoEmail> = {
  "email.sent": "enviado",
  "email.delivered": "entregue",
  "email.opened": "lido",
  "email.clicked": "lido",
  "email.bounced": "devolvido",
  "email.failed": "falhou",
  "email.suppressed": "devolvido",
  "email.complained": "spam",
};
/** O que interessa do aviso do provedor: o nosso id vai na etiqueta "registro" de cada envio */
export function eventoDoProvedor(corpo: unknown): { id: string; situacao: SituacaoEmail; em: string; provedorId?: string; motivo?: string } | null {
  const o = corpo as { type?: unknown; created_at?: unknown; data?: { email_id?: unknown; tags?: unknown; bounce?: { message?: unknown } } } | null;
  const s = typeof o?.type === "string" ? EVENTOS[o.type] : undefined;
  if (!s) return null;
  const tags = o?.data?.tags;
  const id = Array.isArray(tags) ? tags.find((t) => t?.name === "registro")?.value : (tags as Record<string, unknown> | undefined)?.registro;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,60}$/.test(id)) return null;
  const em = typeof o?.created_at === "string" && !Number.isNaN(Date.parse(o.created_at)) ? new Date(o.created_at).toISOString() : new Date().toISOString();
  const motivo = o?.data?.bounce?.message;
  return {
    id,
    situacao: s,
    em,
    ...(typeof o?.data?.email_id === "string" ? { provedorId: o.data.email_id.slice(0, 80) } : {}),
    ...(typeof motivo === "string" ? { motivo: motivo.slice(0, 300) } : {}),
  };
}
