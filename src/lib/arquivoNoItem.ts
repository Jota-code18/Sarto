import type { Dono, Partes, SituacaoDoc } from "./documentos";
import { semAcento } from "./formato";

/**
 * Vários arquivos de uma vez: o painel sugere o item de cada um pelo nome do arquivo e a pessoa
 * confirma antes de enviar. Na dúvida entre dois itens não sugere nenhum: documento de uma pessoa
 * no lugar de outra é pior do que escolher na lista.
 */

/** Do mais específico ao mais geral: a primeira regra que serve decide os tipos, em ordem de preferência */
const TIPOS: [RegExp, string[]][] = [
  [/serasa|\bspc\b|\bscore\b|analise d[ea] (credito|ficha)|consulta de credito/, ["analise_credito"]],
  [/^resumo\b|resumo d[ae] (negociacao|locacao|transacao|proposta)/, ["resumo_negociacao"]],
  [/(guia|boleto|taxa|cota) d[eo] condominio|^condominio\b/, ["guia_condominio"]],
  [/distrato/, ["distrato"]],
  [/devolucao.*chave|chave.*devolucao/, ["devolucao_chaves"]],
  [/chave/, ["termo_chaves"]],
  [/aviso.*(saida|desocup)/, ["aviso_saida"]],
  [/vistoria.*saida|saida.*vistoria/, ["vistoria_saida"]],
  [/vistoria/, ["vistoria_entrada"]],
  [/renovacao/, ["renovacao"]],
  [/aditivo/, ["aditivo_adm", "renovacao"]],
  [/procurador/, ["identidade_procurador"]],
  [/procuracao/, ["procuracao", "procuracao_procurador"]],
  [/contrato social|alteracao contratual/, ["contrato_social"]],
  [/administracao/, ["contrato_adm"]],
  [/contrato/, ["contrato_locacao"]],
  [/\bcnpj\b/, ["cartao_cnpj"]],
  [/incendio/, ["seguro_incendio"]],
  [/fianca|apolice/, ["apolice_fianca", "certificado_fianca"]],
  [/caucao/, ["comprovante_caucao"]],
  [/capitalizacao|\btitulo\b/, ["titulo"]],
  [/matricula/, ["matricula", "matricula_fiador"]],
  [/\biptu\b/, ["iptu"]],
  [/\bmoveis\b|mobilia/, ["moveis"]],
  [/casamento|nascimento|estado civil|uniao estavel|divorcio|averbacao/, ["estado_civil"]],
  [/imposto de renda|\birpf?\b|\bdirpf\b/, ["imposto_renda"]],
  [/\bctps\b|carteira de trabalho|\bmei\b|atividade profissional/, ["atividade"]],
  [/holerite|contracheque|\brenda\b|salario|extrato|faturamento|pro labore/, ["renda"]],
  // a conta de luz ou de água também serve de comprovante de residência: o nome diz de quem ela é
  [/saneago|\bagua\b/, ["talao_agua", "residencia"]],
  [/equatorial|energia|\bluz\b/, ["talao_energia", "residencia"]],
  [/residencia|endereco/, ["residencia", "endereco_imovel"]],
  [/\bcnh\b|habilitacao|\brg\b|identidade|\bcpf\b|passaporte/, ["identidade"]],
];

const DONOS: [RegExp, Dono[]][] = [
  [/fiador/, ["fiador", "outro_fiador"]],
  [/inquilin|locatari/, ["inquilino", "outro_inquilino", "ocupante"]],
  [/proprietari|locador/, ["proprietario", "coproprietario"]],
  [/imovel/, ["imovel"]],
];

const limpo = (nome: string) =>
  semAcento(nome)
    .replace(/\.[a-z0-9]{2,5}$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Só o que se anexa: dado do cadastro, item fora da seleção e arquivo que ainda mora no contrato antigo ficam de fora */
export const recebeArquivo = (x: SituacaoDoc) => !x.item.dado && x.estado !== "dispensado" && !(x.anexo && !x.doc);

function nomeDaPessoa(x: SituacaoDoc, p: Partes) {
  const d = x.item.dono;
  return x.item.pessoa?.nome ?? (d === "inquilino" || d === "proprietario" || d === "fiador" ? p[d]?.nome : undefined) ?? "";
}
/** Quantos nomes da pessoa aparecem no arquivo: "cnh joao silva" casa mais com João Silva do que com Maria Silva */
function casaNome(arquivo: string, pessoa: string) {
  const palavras = new Set(arquivo.split(" "));
  return limpo(pessoa)
    .split(" ")
    .filter((w) => w.length > 2 && palavras.has(w)).length;
}

/** O id do item a que o arquivo parece pertencer; undefined quando o nome não basta */
export function itemPeloNome(nome: string, docs: SituacaoDoc[], p: Partes): string | undefined {
  const n = limpo(nome);
  const podem = docs.filter(recebeArquivo);
  // documento incluído só neste contrato: vale o nome que a equipe deu
  const extra = podem.filter((x) => x.item.tipo.startsWith("extra:") && n.includes(limpo(x.item.nome)));
  if (extra.length === 1) return extra[0].item.id;

  const tipos = TIPOS.find(([r]) => r.test(n))?.[1];
  if (!tipos) return undefined;
  let candidatos = podem.filter((x) => tipos.includes(x.item.tipo));
  const donos = DONOS.find(([r]) => r.test(n))?.[1];
  if (donos) candidatos = candidatos.filter((x) => donos.includes(x.item.dono));
  const pontos = candidatos.map((x) => casaNome(n, nomeDaPessoa(x, p)));
  const melhor = Math.max(0, ...pontos);
  if (melhor > 0) candidatos = candidatos.filter((_, i) => pontos[i] === melhor);
  else if (!donos) {
    // sem dono nem nome no arquivo, vale o tipo mais provável
    const tipo = tipos.find((t) => candidatos.some((x) => x.item.tipo === t));
    candidatos = candidatos.filter((x) => x.item.tipo === tipo);
  }
  if (candidatos.length > 1) {
    const faltam = candidatos.filter((x) => x.estado === "falta" || x.estado === "vencido");
    if (faltam.length) candidatos = faltam;
  }
  return candidatos.length === 1 ? candidatos[0].item.id : undefined;
}
