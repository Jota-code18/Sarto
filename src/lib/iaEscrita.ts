import { createHash } from "node:crypto";
import { colecaoDe, limpar, nomeDaSecao, type SecaoIa, secaoDe, telaDe } from "./ia";
import { possoMudar, posso, type Quem } from "./permissao";
import type { Op, Registro } from "./sincronia";

/**
 * O que uma IA de fora muda, apaga e envia, com a permissão de quem a conectou. Só os campos e as seções daqui.
 * Contrato, cobrança, repasse, multa, minuta, despejo, documento e aprovação ficam de fora: passam por uma pessoa, na tela.
 * Nada vale na primeira chamada: ela devolve a prévia e um código, que só serve para aquele pedido e enquanto o
 * registro estiver como a prévia mostrou.
 */
type Tipo = "texto" | "numero" | "dia" | "hora" | readonly string[];
const texto = <K extends string>(...ks: K[]) => Object.fromEntries(ks.map((k) => [k, "texto"])) as Record<K, Tipo>;
const numero = <K extends string>(...ks: K[]) => Object.fromEntries(ks.map((k) => [k, "numero"])) as Record<K, Tipo>;

const ESCRITA: Partial<Record<SecaoIa, { campos: Record<string, Tipo>; apaga?: true }>> = {
  captacao_venda: {
    campos: {
      ...texto(
        "titulo",
        "proprietario.nome",
        "proprietario.tel",
        "proprietario.email",
        "cep",
        "endereco",
        "numero",
        "complemento",
        "bairro",
        "cidade",
        "condominioNome",
        "descricao",
        "diferenciais",
      ),
      ...numero("valor", "valorCondominio", "iptu", "area", "terreno", "quartos", "suites", "banheiros", "vagas"),
    },
    apaga: true,
  },
  captacao_locacao: {
    campos: {
      ...texto("imovel", "bairro", "proprietario.nome", "proprietario.tel", "proprietario.email", "interessado.nome", "interessado.tel", "interessado.email", "obs"),
      ...numero("aluguel"),
    },
    apaga: true,
  },
  // "aprovado" aceita o custo: quem aprova é uma pessoa
  chamados: { campos: { ...texto("titulo", "descricao"), status: ["aberto", "orcamento", "concluido"] } },
  corretores: { campos: texto("tel", "email", "creci", "redes", "obs") },
  pessoas: { campos: texto("funcao", "email", "tel", "endereco", "obs") },
  // agendar e publicar dependem da aprovação
  marketing: { campos: { ...texto("titulo", "legenda"), data: "dia", status: ["ideia", "producao", "aprovacao"] }, apaga: true },
  agenda: { campos: { ...texto("titulo", "local", "quem", "obs"), data: "dia", inicio: "hora", fim: "hora" }, apaga: true },
  pendencias_sarto: { campos: { ...texto("item", "quem", "bloqueia", "nota"), status: ["pedir", "pedido", "recebido"] }, apaga: true },
};

const SECAO = { type: "string", description: "Nome da seção, como veio de secoes" };
const REGISTRO = { type: "string", description: "Id do registro" };
const CODIGO = { type: "string", description: "Código que veio na prévia. Só mande depois que a pessoa viu a prévia e disse sim" };
export const FERRAMENTAS_ESCRITA = [
  {
    name: "mudar",
    title: "Mudar um registro",
    description: "Muda campos de um registro. Sem codigo, não grava: devolve o antes, o depois e um código. secoes diz quais campos cada seção aceita.",
    inputSchema: {
      type: "object",
      properties: {
        secao: SECAO,
        id: REGISTRO,
        campos: {
          type: "object",
          description: 'Campo e valor novo, com ponto para os de dentro: {"proprietario.tel": "..."}',
          additionalProperties: { type: ["string", "number"] },
        },
        codigo: CODIGO,
      },
      required: ["secao", "id", "campos"],
      additionalProperties: false,
    },
  },
  {
    name: "apagar",
    title: "Apagar um registro",
    description: "Apaga um registro de vez, sem como recuperar. Sem codigo, não apaga: devolve o que vai sair e um código.",
    inputSchema: { type: "object", properties: { secao: SECAO, id: REGISTRO, codigo: CODIGO }, required: ["secao", "id"], additionalProperties: false },
  },
  {
    name: "enviar",
    title: "Enviar e-mail da locação",
    description:
      "Manda o aviso de uma cobrança em aberto ao inquilino, ou o extrato de um repasse ao proprietário. Texto, valor e destinatário saem do painel. Sem codigo, não envia: devolve para quem vai e um código.",
    inputSchema: {
      type: "object",
      properties: { tipo: { type: "string", enum: ["aviso", "repasse"], description: "aviso: id de uma cobrança. repasse: id de um repasse" }, id: REGISTRO, codigo: CODIGO },
      required: ["tipo", "id"],
      additionalProperties: false,
    },
  },
] as const;

export type PedidoEscrita =
  | { ferramenta: "mudar"; secao: SecaoIa; id: string; campos: Record<string, string | number>; codigo: string }
  | { ferramenta: "apagar"; secao: SecaoIa; id: string; codigo: string }
  | { ferramenta: "enviar"; tipo: "aviso" | "repasse"; id: string; codigo: string };
export const ehEscrita = (nome: string) => FERRAMENTAS_ESCRITA.some((f) => f.name === nome);

const ID = /^[A-Za-z0-9_.:-]{1,60}$/;
const TEXTO_MAX = 4000;
/** O que limpar() mascarou ou cortou na leitura não pode voltar por cima do texto inteiro */
const INCOMPLETO = /\*{3}\.\d{3}|\(texto cortado\)/;
const diaValido = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

function problema(tipo: Tipo, v: unknown): string | null {
  if (tipo === "numero") return typeof v === "number" && Number.isFinite(v) && v >= 0 ? null : "precisa ser um número, zero ou mais";
  if (typeof v !== "string") return "precisa ser um texto";
  if (tipo === "dia") return diaValido(v) ? null : "vai no formato AAAA-MM-DD";
  if (tipo === "hora") return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : "vai no formato HH:MM";
  if (tipo !== "texto") return tipo.includes(v) ? null : `aceita só: ${tipo.join(", ")}`;
  if (v.length > TEXTO_MAX) return `passa de ${TEXTO_MAX} caracteres`;
  return INCOMPLETO.test(v) ? "tem um trecho mascarado ou cortado na leitura: mude pela tela" : null;
}

const naTela = (s: SecaoIa) => ({ erro: `${nomeDaSecao(s)}: isto só se faz pela tela`, tela: telaDe(s) });

/** A entrada vem da IA: só passam as seções, os campos e os valores previstos */
export function lerPedidoEscrita(ferramenta: string, entrada: unknown): PedidoEscrita | { erro: string; tela?: string } {
  const e = (entrada && typeof entrada === "object" && !Array.isArray(entrada) ? entrada : {}) as Record<string, unknown>;
  if (typeof e.id !== "string" || !ID.test(e.id)) return { erro: "Id inválido" };
  const comum = { id: e.id, codigo: typeof e.codigo === "string" ? e.codigo.slice(0, 40) : "" };
  if (ferramenta === "enviar") return e.tipo === "aviso" || e.tipo === "repasse" ? { ferramenta, tipo: e.tipo, ...comum } : { erro: "O tipo é aviso ou repasse" };
  const secao = secaoDe(e.secao);
  if (!secao) return { erro: "Seção desconhecida. Use secoes para ver as que existem" };
  const regra = ESCRITA[secao];
  if (ferramenta === "apagar") return regra?.apaga ? { ferramenta, secao, ...comum } : naTela(secao);
  if (ferramenta !== "mudar") return { erro: "Ferramenta desconhecida" };
  if (!regra) return naTela(secao);
  const campos = Object.entries(e.campos && typeof e.campos === "object" && !Array.isArray(e.campos) ? e.campos : {});
  if (!campos.length) return { erro: "Diga quais campos mudar" };
  for (const [k, v] of campos) {
    const tipo = Object.hasOwn(regra.campos, k) ? regra.campos[k] : null;
    if (!tipo) return { erro: `O campo ${k.slice(0, 60)} não muda por aqui. Campos aceitos: ${Object.keys(regra.campos).join(", ")}` };
    const p = problema(tipo, v);
    if (p) return { erro: `${k} ${p}` };
  }
  return { ferramenta, secao, campos: Object.fromEntries(campos) as Record<string, string | number>, ...comum };
}

/** O que esta pessoa pode mandar a IA fazer, para a resposta de secoes */
export function verEscrita(q: Quem) {
  const l = (Object.entries(ESCRITA) as [SecaoIa, { campos: Record<string, Tipo>; apaga?: true }][]).filter(([s]) => posso(q, colecaoDe(s), true));
  return {
    mudar: Object.fromEntries(l.map(([s, r]) => [s, Object.keys(r.campos)])),
    apagar: l.filter(([, r]) => r.apaga).map(([s]) => s),
    enviar: possoEnviar(q) ? ["aviso", "repasse"] : [],
  };
}
/** A mesma regra da rota de e-mails */
export const possoEnviar = (q: Quem) => posso(q, "cobrancas", true) && posso(q, "emails", false);

/** Prende o sim à pessoa, ao pedido e ao que estava gravado quando a prévia saiu */
export function codigoDe(pessoa: string, { codigo: _, ...pedido }: PedidoEscrita, guardado: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify([pessoa, pedido, guardado]))
    .digest("hex")
    .slice(0, 16);
}

type Dados = Record<string, unknown>;
const noCaminho = (x: Dados, k: string) => k.split(".").reduce<unknown>((o, p) => (o as Dados | undefined)?.[p], x);
const nomeDe = (d: Dados) => [d.titulo, d.nome, d.imovel, d.item].find((x): x is string => typeof x === "string" && !!x)?.slice(0, 120) ?? "um registro";

type Preparo = { erro: string } | { op: Op; guardado: Dados; previa: object; feito: string };
/** O que vai ser gravado, sem gravar. Sem permissão e inexistente dão a mesma resposta */
export function preparar(q: Quem, registros: Registro[], p: Exclude<PedidoEscrita, { ferramenta: "enviar" }>): Preparo {
  const colecao = colecaoDe(p.secao);
  const guardado = registros.find((r) => r.id === p.id && r.colecao === colecao)?.dados as Dados | undefined;
  if (!guardado || !posso(q, colecao, false) || !possoMudar(q, { colecao, dados: guardado })) return { erro: "Não achei este registro, ou esta pessoa não pode mudá-lo" };
  const nome = nomeDe(guardado);
  if (p.secao === "marketing" && (guardado.aprovado || guardado.status === "agendado" || guardado.status === "publicado"))
    return { erro: "Este post já foi aprovado: mude pela tela" };
  if (p.ferramenta === "apagar") {
    // a tela apaga os arquivos junto; aqui eles ficariam soltos
    const anexos = Object.values((guardado.anexos as Dados | undefined) ?? {}).some((a) => (Array.isArray(a) ? a.length : a));
    if (anexos || (guardado.fotos as unknown[] | undefined)?.length) return { erro: "Este registro tem fotos ou arquivos: apague pela tela, que tira tudo junto" };
    return { op: { colecao, op: "remover", id: p.id }, guardado, previa: { vaiApagar: limpar(guardado), semVolta: true }, feito: `apagou “${nome}”` };
  }
  const depois = structuredClone(guardado);
  const mudancas = [];
  for (const [k, v] of Object.entries(p.campos)) {
    const partes = k.split(".");
    const ultimo = partes.pop() as string;
    const pai = partes.length ? noCaminho(depois, partes.join(".")) : depois;
    if (!pai || typeof pai !== "object") return { erro: `Este registro ainda não tem ${partes.join(".")}: preencha pela tela` };
    const antes = noCaminho(guardado, k);
    if (antes === v) continue;
    (pai as Dados)[ultimo] = v;
    mudancas.push({ campo: k, antes: limpar(antes ?? "", ultimo), depois: v });
  }
  if (!mudancas.length) return { erro: "O registro já está assim: nada a mudar" };
  return {
    op: { colecao, op: "salvar", id: p.id, dados: depois },
    guardado,
    previa: { registro: nome, mudancas },
    feito: `mudou “${nome}” (${mudancas.map((m) => m.campo).join(", ")})`,
  };
}
