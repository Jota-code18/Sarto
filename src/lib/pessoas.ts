import { semAcento, soDigitos } from "./formato";
import type { Dados, PessoaSarto, TipoPessoa } from "./tipos";

/**
 * Cadastro de pessoas (issue #62): quem está no cadastro e quem já aparece nos contratos, vendas,
 * captações, leads e corretores, cada um uma vez só. O dono de vários imóveis aparece uma vez, com
 * todos os contratos dele.
 */
export type AbaPessoa = "corretor" | TipoPessoa;
export const ABAS_PESSOAS: { id: AbaPessoa; nome: string; um: string }[] = [
  { id: "corretor", nome: "Corretores", um: "Corretor" },
  { id: "interno", nome: "Equipe interna", um: "Equipe interna" },
  { id: "fornecedor", nome: "Fornecedores", um: "Fornecedor" },
  { id: "proprietario", nome: "Proprietários", um: "Proprietário" },
  { id: "inquilino", nome: "Inquilinos", um: "Inquilino" },
  { id: "comprador", nome: "Compradores", um: "Comprador" },
  { id: "cliente", nome: "Clientes", um: "Cliente" },
];
export const TIPOS_PESSOA = ABAS_PESSOAS.filter((a): a is { id: TipoPessoa; nome: string; um: string } => a.id !== "corretor");

interface Origem {
  rotulo: string;
  href: string;
}
export interface LinhaPessoa {
  chave: string;
  nome: string;
  doc: string;
  tel: string;
  email: string;
  tipos: AbaPessoa[];
  funcao: string;
  /** está no cadastro: abre para editar */
  pessoaId?: string;
  corretorId?: string;
  origens: Origem[];
}

/** A mesma pessoa: pelo CPF ou CNPJ; sem ele, pelo nome sem acento */
export function chavePessoa(p: { doc?: string; nome: string }): string {
  const d = soDigitos(p.doc ?? "");
  if (d.length === 11 || d.length === 14) return `doc:${d}`;
  return `nome:${semAcento(p.nome).replace(/\s+/g, " ").trim()}`;
}

type Base = Pick<Dados, "pessoas" | "corretores" | "contratos" | "vendas" | "captacoes" | "leads">;

export function juntarPessoas(d: Base): LinhaPessoa[] {
  const mapa = new Map<string, LinhaPessoa>();
  const por = new Map<string, string>();
  const juntar = (p: { nome: string; doc?: string; tel?: string; email?: string }, tipo: AbaPessoa | AbaPessoa[], origem?: Origem, extra?: Partial<LinhaPessoa>) => {
    if (!p.nome?.trim()) return;
    const k = chavePessoa(p);
    const kNome = chavePessoa({ nome: p.nome });
    // quem foi achado pelo nome e depois aparece com documento continua o mesmo; com documentos diferentes, são duas pessoas
    const peloNome = por.get(kNome);
    const mesmo = peloNome && (k === kNome || !mapa.get(peloNome)?.doc || chavePessoa({ nome: "", doc: mapa.get(peloNome)?.doc }) === k);
    const chave = por.get(k) ?? (mesmo ? peloNome : undefined) ?? k;
    const l = mapa.get(chave) ?? { chave, nome: p.nome.trim(), doc: "", tel: "", email: "", tipos: [], funcao: "", origens: [] };
    l.doc ||= p.doc ?? "";
    l.tel ||= p.tel ?? "";
    l.email ||= p.email ?? "";
    for (const t of Array.isArray(tipo) ? tipo : [tipo]) if (!l.tipos.includes(t)) l.tipos.push(t);
    if (origem && !l.origens.some((o) => o.rotulo === origem.rotulo)) l.origens.push(origem);
    Object.assign(l, extra);
    mapa.set(chave, l);
    por.set(k, chave);
    if (!por.has(kNome)) por.set(kNome, chave);
  };
  for (const p of d.pessoas) juntar(p, p.tipos, undefined, { pessoaId: p.id, nome: p.nome.trim(), funcao: p.funcao });
  for (const c of d.corretores) juntar(c, "corretor", { rotulo: "Corretores", href: "/corretores" }, { corretorId: c.id });
  for (const k of d.contratos) {
    const onde = `Contrato ${k.codigo || k.imovel}`.trim();
    juntar(k.proprietario, "proprietario", { rotulo: onde, href: "/locacao" });
    for (const c of k.coproprietarios ?? []) juntar(c, "proprietario", { rotulo: onde, href: "/locacao" });
    for (const p of [k.inquilino, ...(k.outrosInquilinos ?? [])]) juntar(p, "inquilino", { rotulo: onde, href: "/locacao" });
  }
  for (const v of d.vendas) {
    const onde = `Venda ${v.imovelCod || v.imovel}`.trim();
    juntar(v.vendedor, "proprietario", { rotulo: onde, href: "/pos-venda" });
    juntar(v.comprador, "comprador", { rotulo: onde, href: "/pos-venda" });
  }
  for (const c of d.captacoes) juntar(c.proprietario, "proprietario", { rotulo: `Captação ${c.codigo || c.titulo}`.trim(), href: "/captacao" });
  for (const l of d.leads) juntar(l, "cliente", { rotulo: "Leads", href: "/leads" });
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * Muda o tipo de quem entrou no cadastro pelo financeiro: tira o tipo errado e põe o certo, sem
 * mexer nos outros tipos que a pessoa já tem.
 */
export function trocarTipo(p: PessoaSarto, de: TipoPessoa, para: TipoPessoa): PessoaSarto {
  const tipos = p.tipos.filter((t) => t !== de && t !== para);
  return { ...p, tipos: [...tipos, para] };
}

/** Outro cadastro com o mesmo CPF ou CNPJ: a pessoa já existe e não deve entrar duas vezes */
export function mesmoDocumento<T extends { id: string; doc?: string }>(p: { id: string; doc?: string }, outros: T[]): T | undefined {
  const d = soDigitos(p.doc ?? "");
  if (d.length !== 11 && d.length !== 14) return undefined;
  return outros.find((o) => o.id !== p.id && soDigitos(o.doc ?? "") === d);
}

/** Cadastro que só tem o nome e o tipo: nasceu de um lançamento e pode sair sem perder nada */
export const soNome = (p: PessoaSarto) => ![p.doc, p.email, p.tel, p.endereco, p.obs].some((x) => x?.trim()) && p.tipos.length <= 1;

export const pessoaNova = (tipos: TipoPessoa[] = [], hoje = ""): PessoaSarto => ({
  id: "",
  nome: "",
  tipos,
  funcao: "",
  doc: "",
  email: "",
  tel: "",
  endereco: "",
  obs: "",
  criadoEm: hoje,
});

/**
 * O corretor de um nome escrito à mão: o nome igual ou, se só um bater, aquele cujas palavras
 * estão todas no nome escrito ("Igor Mendes" em "Igor Gabryell Mendes Melo").
 */
export function corretorPeloNome<T extends { id: string; nome: string }>(nome: string, corretores: T[]): T | undefined {
  const palavras = (t: string) => semAcento(t).split(/ +/).filter(Boolean);
  const n = palavras(nome);
  if (!n.length) return undefined;
  const igual = corretores.find((k) => palavras(k.nome).join(" ") === n.join(" "));
  if (igual) return igual;
  const contidos = corretores.filter((k) => {
    const p = palavras(k.nome);
    return p.length >= 2 && p.every((x) => n.includes(x));
  });
  return contidos.length === 1 ? contidos[0] : undefined;
}
