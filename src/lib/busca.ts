import { ETAPAS_DESPEJO, etapaDe } from "./despejo";
import { semAcento, soDigitos } from "./formato";
import { emContrato } from "./juridico";
import type { Coproprietario, Dados, Ocupante, OutraParte, Pessoa } from "./tipos";

/**
 * A busca de todas as telas. Sem acento e sem diferença de maiúscula; cada palavra digitada
 * precisa aparecer em algum campo, em qualquer ordem ("maria centro" acha Maria do Centro).
 * Palavra que é número (CPF, telefone, código) bate também sem pontos, traços e parênteses.
 */

type Campo = string | number | null | undefined | false;

const MIN_DIGITOS = 3;

/** feita só de número e máscara: "062.123" e "(62)" sim, "apto3" não */
const ehNumero = (p: string) => /\d/.test(p) && /^[\d.\-/()]+$/.test(p);

/** "(62) 99999-1234" é um número só, não três palavras */
function palavrasDe(termo: string): string[] {
  const out: string[] = [];
  for (const p of semAcento(termo).split(/\s+/).filter(Boolean)) {
    const ultima = out.length - 1;
    if (ultima >= 0 && ehNumero(p) && ehNumero(out[ultima])) out[ultima] += p;
    else out.push(p);
  }
  return out;
}

export function bate(termo: string, ...campos: Campo[]): boolean {
  const palavras = palavrasDe(termo);
  if (!palavras.length) return true;
  const junto = campos.filter((c) => c !== null && c !== undefined && c !== false).join(" ");
  const texto = semAcento(junto);
  let digitos: string | undefined;
  return palavras.every((p) => {
    if (texto.includes(p)) return true;
    const d = soDigitos(p);
    if (!ehNumero(p) || d.length < MIN_DIGITOS) return false;
    digitos ??= soDigitos(junto);
    return digitos.includes(d);
  });
}

/** Os campos de uma pessoa que alguém digita para achá-la */
export const daPessoa = (p?: Partial<Pessoa> | null): Campo[] => (p ? [p.nome, p.doc, p.tel, p.email] : []);

interface Achado {
  id: string;
  titulo: string;
  detalhe?: string;
}

export interface Secao {
  nome: string;
  href: string;
  achados: Achado[];
  /** quantos acharam ao todo; a lista mostra só os primeiros */
  total: number;
}

interface Fonte<T> {
  nome: string;
  href: string;
  itens: (d: Dados) => readonly T[];
  campos: (x: T, d: Dados) => Campo[];
  titulo: (x: T, d: Dados) => string | undefined;
  detalhe?: (x: T, d: Dados) => string | undefined;
}

const fonte = <T extends { id: string }>(f: Fonte<T>) => f as unknown as Fonte<{ id: string }>;
const imovelDoContrato = (d: Dados, id?: string) => (id ? d.contratos.find((c) => c.id === id)?.imovel : undefined);
const nomeCorretor = (d: Dados, id?: string) => (id ? d.corretores.find((c) => c.id === id)?.nome : undefined);
const juntar = (...xs: (string | undefined | null | false)[]) => xs.filter(Boolean).join(" · ") || undefined;

/** Quem mais está no contrato ou no card: coproprietários, fiadores, quem aluga junto e ocupantes */
export const dosOutros = (c: { coproprietarios?: Coproprietario[]; outrosInquilinos?: OutraParte[]; fiador?: Pessoa; outrosFiadores?: OutraParte[]; ocupantes?: Ocupante[] }) => [
  ...[...(c.coproprietarios ?? []), ...(c.outrosInquilinos ?? []), c.fiador, ...(c.outrosFiadores ?? [])].flatMap((x) => daPessoa(x)),
  ...(c.ocupantes ?? []).flatMap((x) => daPessoa({ ...x, tel: x.tel ?? "", email: "" })),
];

/** Onde a busca geral procura: cada coleção leva à tela em que ela é trabalhada */
const FONTES = [
  fonte({
    nome: "Contratos de locação",
    href: "/locacao",
    itens: (d) => d.contratos,
    campos: (c) => [c.codigo, c.imovel, c.endereco, c.bairro, c.codigos?.iptu, c.matricula, ...daPessoa(c.proprietario), ...daPessoa(c.inquilino), ...dosOutros(c)],
    titulo: (c) => c.imovel || c.codigo,
    detalhe: (c) => juntar(c.inquilino?.nome && `Inquilino ${c.inquilino.nome}`, c.proprietario?.nome && `Proprietário ${c.proprietario.nome}`),
  }),
  fonte({
    nome: "Funil de contrato",
    href: "/locacao/contratacao",
    itens: (d) => d.contratacoes,
    campos: (c) => [
      c.codigo,
      c.imovel,
      c.bairro,
      c.obs,
      c.ficha?.inscricaoMunicipal,
      c.ficha?.matricula,
      ...daPessoa(c.proprietario),
      ...daPessoa(c.inquilino),
      ...dosOutros({ ...c.ficha, ...c, ocupantes: c.ocupantes }),
    ],
    titulo: (c) => c.imovel || c.codigo,
    detalhe: (c) => juntar(c.coluna, c.inquilino?.nome),
  }),
  fonte({
    nome: "Captação de locação",
    href: "/locacao/funil",
    itens: (d) => d.funil,
    campos: (f) => [f.codigo, f.imovel, f.bairro, f.obs, ...daPessoa(f.proprietario), ...daPessoa(f.interessado)],
    titulo: (f) => f.imovel || f.codigo,
    detalhe: (f) => juntar(f.etapa, f.proprietario?.nome),
  }),
  fonte({
    nome: "Chamados",
    href: "/locacao/atendimento",
    itens: (d) => d.chamados,
    campos: (c, d) => [c.titulo, c.descricao, imovelDoContrato(d, c.contratoId)],
    titulo: (c) => c.titulo,
    detalhe: (c, d) => imovelDoContrato(d, c.contratoId),
  }),
  fonte({
    nome: "Multas",
    href: "/locacao/atendimento",
    itens: (d) => d.multas,
    campos: (m, d) => [m.motivo, m.clausula, imovelDoContrato(d, m.contratoId)],
    titulo: (m) => m.motivo || "Multa",
    detalhe: (m, d) => imovelDoContrato(d, m.contratoId),
  }),
  fonte({
    nome: "Captação de venda",
    href: "/captacao",
    itens: (d) => d.captacoes,
    campos: (c) => [c.codigo, c.titulo, c.endereco, c.bairro, c.condominioNome, c.matricula, ...daPessoa(c.proprietario)],
    titulo: (c) => c.titulo || c.codigo,
    detalhe: (c) => juntar(c.bairro, c.proprietario?.nome),
  }),
  ...(
    [
      ["Pós-captação", "/pos-venda", false],
      ["Contrato de venda", "/pos-venda/contrato", true],
    ] as const
  ).map(([nome, href, contrato]) =>
    fonte({
      nome,
      href,
      itens: (d) => d.vendas.filter((v) => emContrato(v) === contrato),
      campos: (v, d) => [v.imovel, v.imovelCod, v.banco, v.obs, ...daPessoa(v.vendedor), ...daPessoa(v.comprador), nomeCorretor(d, v.corretorId)],
      titulo: (v) => v.imovel || v.imovelCod,
      detalhe: (v) => juntar(v.comprador?.nome && `Comprador ${v.comprador.nome}`, v.vendedor?.nome && `Vendedor ${v.vendedor.nome}`),
    }),
  ),
  fonte({
    nome: "Leads",
    href: "/leads",
    itens: (d) => d.leads,
    campos: (l) => [l.nome, l.tel, l.email, l.canal, l.bairros, l.imovelCod, l.obs],
    titulo: (l) => l.nome,
    detalhe: (l) => juntar(l.canal, l.bairros),
  }),
  fonte({
    nome: "Cadastro de pessoas",
    href: "/pessoas",
    itens: (d) => d.pessoas,
    campos: (p) => [p.nome, p.doc, p.email, p.tel, p.funcao, p.endereco],
    titulo: (p) => p.nome,
    detalhe: (p) => p.funcao,
  }),
  fonte({
    nome: "Corretores",
    href: "/corretores",
    itens: (d) => d.corretores,
    campos: (c) => [c.nome, c.creci, c.tel, c.email],
    titulo: (c) => c.nome,
    detalhe: (c) => c.creci && `CRECI ${c.creci}`,
  }),
  fonte({
    nome: "Certidões e dossiês",
    href: "/certidoes",
    itens: (d) => d.dossies,
    campos: (x) => [x.titulo, ...x.partes.flatMap((p) => [p.nome, p.doc, p.matricula])],
    titulo: (x) => x.titulo,
    detalhe: (x) => x.partes.map((p) => p.nome).join(", ") || undefined,
  }),
  fonte({
    nome: "Ações de despejo",
    href: "/despejos",
    itens: (d) => d.despejos,
    campos: (x, d) => [
      x.processo,
      x.vara,
      x.advogado,
      x.obs,
      ...x.andamentos.map((a) => a.texto),
      imovelDoContrato(d, x.contratoId),
      ...d.contratos.filter((k) => k.id === x.contratoId).flatMap((k) => [...daPessoa(k.inquilino), ...dosOutros(k)]),
    ],
    titulo: (x, d) => imovelDoContrato(d, x.contratoId) || "Caso de despejo",
    detalhe: (x) => juntar(ETAPAS_DESPEJO[etapaDe(x)], x.processo),
  }),
  fonte({
    nome: "Minutas",
    href: "/minutas",
    itens: (d) => d.minutas,
    campos: (m) => [m.titulo, m.notas],
    titulo: (m) => m.titulo,
  }),
  fonte({
    nome: "Financeiro",
    href: "/financeiro",
    itens: (d) => d.contasPagar,
    campos: (c, d) => [c.fornecedor, c.descricao, c.categoria, c.documento, c.obs, nomeCorretor(d, c.corretorId)],
    titulo: (c) => c.descricao || c.fornecedor,
    detalhe: (c) => juntar(c.fornecedor, c.vencimento),
  }),
  fonte({
    nome: "Marketing",
    href: "/marketing",
    itens: (d) => d.posts,
    campos: (p) => [p.titulo, p.legenda],
    titulo: (p) => p.titulo,
    detalhe: (p) => p.data,
  }),
  fonte({
    nome: "O que falta da Sarto",
    href: "/pendencias",
    itens: (d) => d.pendencias,
    campos: (p) => [p.item, p.area, p.quem, p.nota, p.bloqueia],
    titulo: (p) => p.item,
    detalhe: (p) => juntar(p.area, p.quem),
  }),
  fonte({
    nome: "Lançamentos",
    href: "/lancamentos",
    itens: (d) => d.empreendimentos,
    campos: (e) => [e.nome, e.incorporadora],
    titulo: (e) => e.nome,
    detalhe: (e) => juntar(e.incorporadora, e.tabela && `${e.tabela.unidades.length} unidades`),
  }),
  fonte({
    nome: "Reservas dos lançamentos",
    href: "/lancamentos",
    itens: (d) => d.reservas,
    campos: (r) => [r.cliente, r.cpf, r.telefone, r.email, r.unidade],
    titulo: (r) => r.cliente,
    detalhe: (r, d) => juntar(`Unidade ${r.unidade}`, d.empreendimentos.find((e) => e.id === r.empreendimento)?.nome),
  }),
  fonte({
    nome: "Varredura dos portais",
    href: "/varredura",
    itens: (d) => d.anuncios.filter((a) => !a.saiuEm),
    campos: (a) => [a.titulo, a.bairro, a.empreendimento, a.anunciante, a.telefone, a.portal],
    titulo: (a) => a.titulo,
    detalhe: (a) => juntar(a.portal, a.anunciante),
  }),
];

const POR_SECAO = 5;

/** A busca do topo: procura em todas as telas que a pessoa pode abrir, e só nelas */
export function buscarTudo(d: Partial<Dados>, termo: string, podeVer: (href: string) => boolean): Secao[] {
  if (semAcento(termo).trim().length < 2) return [];
  const cheio = d as Dados;
  const secoes: Secao[] = [];
  for (const f of FONTES) {
    if (!podeVer(f.href)) continue;
    let itens: readonly { id: string }[];
    try {
      itens = f.itens(cheio) ?? [];
    } catch {
      continue; // coleção que ainda não chegou do banco
    }
    const achados = itens.filter((x) => bate(termo, ...f.campos(x, cheio)));
    if (!achados.length) continue;
    secoes.push({
      nome: f.nome,
      href: f.href,
      total: achados.length,
      achados: achados.slice(0, POR_SECAO).map((x) => {
        const detalhe = f.detalhe?.(x, cheio);
        return { id: x.id, titulo: f.titulo(x, cheio) || "Sem nome", ...(detalhe ? { detalhe } : {}) };
      }),
    });
  }
  return secoes;
}
