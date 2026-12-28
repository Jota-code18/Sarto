import { br, type Dia, hoje, maisMeses } from "./datas";
import { chavesDe } from "./documentos";
import { mudouDestino } from "./donos";
import { semAcento } from "./formato";
import { admIndeterminada, fimAdministracao, intermediacao, semInquilino } from "./locacao";
import type { Contrato, Dossie, Regras } from "./tipos";

/**
 * As três abas de Contratos. O imóvel com contrato de administração e ainda sem inquilino fica no mesmo
 * cadastro da locação, com a modalidade "sem_inquilino": quando é alugado, o registro é o mesmo, e
 * documentos, dossiê, contas do imóvel e códigos continuam ligados a ele.
 */
export type AbaDeContratos = "locacao" | "administracao" | "intermediacao";
export const abaDoContrato = (k: Pick<Contrato, "modalidade">): AbaDeContratos => (semInquilino(k) ? "administracao" : intermediacao(k) ? "intermediacao" : "locacao");

/** Sai de Administração: o prazo começa hoje, a DIMOB volta a valer e os documentos do inquilino pedem nova escolha */
export function comLocacao<T extends Contrato>(k: T, ref: Dia = hoje()): T {
  const modalidade = semInquilino(k) ? "administracao" : k.modalidade;
  const inicio = k.inicio || ref;
  return {
    ...k,
    modalidade,
    inicio,
    fim: k.fim || maisMeses(inicio, 30),
    ultimoReajuste: k.ultimoReajuste || inicio,
    dimob: modalidade !== "intermediacao",
    docsSelecao: { ...k.docsSelecao, feita: undefined },
  };
}

/**
 * Como o imóvel sem inquilino é gravado: nada de quem aluga, da garantia nem do prazo da locação. O que foi
 * digitado antes de escolher a modalidade não fica escondido no cadastro.
 */
export function semLocacao<T extends Contrato>(k: T): T {
  const n: T = {
    ...k,
    modalidade: "sem_inquilino",
    inquilino: { nome: "", doc: "", tel: "", email: "" },
    inicio: "",
    fim: "",
    ultimoReajuste: "",
    garantia: "",
    garantiaVence: "",
    seguroVence: "",
    status: k.status === "encerrado" ? "encerrado" : "ativo",
  };
  for (const c of [
    "outrosInquilinos",
    "ocupantes",
    "fiador",
    "outrosFiadores",
    "garantiaTipo",
    "garantiaValor",
    "garantiaEmpresa",
    "garantiaApolice",
    "garantiaLimite",
    "carencia",
    "faixas",
    "primeiroReajuste",
    "indiceSubstituto",
    "avisoPrevioDias",
    "multaSemAviso",
    "reteIr",
    "regua",
    "dimob",
    "honorarios",
  ] as const)
    delete n[c];
  return n;
}

/** O campo "A Sarto" mudou na tela: passar a ter locação abre o prazo; desistir devolve a escolha de documentos que estava salva */
export function trocarModalidade<T extends Contrato>(antes: T, depois: T, salvo?: Contrato): T {
  if (semInquilino(antes) === semInquilino(depois)) return depois;
  if (semInquilino(antes)) return comLocacao(depois);
  return salvo && semInquilino(salvo) ? { ...depois, docsSelecao: salvo.docsSelecao } : depois;
}

/** "renova em 10/12/2027", "vence em…", "prazo indeterminado, desde…"; vazio quando falta a data */
export function prazoDaAdministracao(k: Contrato, r: Regras, ref: Dia = hoje()): string {
  if (admIndeterminada(k)) return `prazo indeterminado${k.adm?.inicio ? `, desde ${br(k.adm.inicio)}` : ""}`;
  const fim = fimAdministracao(k, r, ref);
  return fim ? `${k.adm?.renovaAuto === false ? (fim < ref ? "venceu" : "vence") : "renova"} em ${br(fim)}` : "";
}

const igual = (a?: string, b?: string) => !!a?.trim() && !!b?.trim() && semAcento(a).replace(/\s+/g, " ").trim() === semAcento(b).replace(/\s+/g, " ").trim();

/**
 * O imóvel que já estava em Administração e que esta locação aluga: o mesmo proprietário e o mesmo nome,
 * código ou matrícula. Só o nome não basta: "Apto 101" existe em muitos prédios.
 */
export function imovelEmAdministracao(contratos: Contrato[], n: Pick<Contrato, "imovel" | "codigo" | "matricula" | "proprietario">): Contrato | undefined {
  const dono = chavesDe(n.proprietario);
  return contratos.find(
    (k) =>
      semInquilino(k) &&
      k.status !== "encerrado" &&
      chavesDe(k.proprietario).some((c) => dono.includes(c)) &&
      (igual(k.imovel, n.imovel) || igual(k.codigo, n.codigo) || igual(k.matricula, n.matricula)),
  );
}

const vazio = (v: unknown) => v === undefined || v === null || v === "" || v === 0 || (typeof v === "object" && !Object.keys(v as object).length);
const preenchidos = <T extends object>(x: T): Partial<T> => Object.fromEntries(Object.entries(x).filter(([, v]) => !vazio(v))) as Partial<T>;

/**
 * A locação que saiu do funil assume o registro do imóvel em Administração. Vale o que o card diz; o que ele
 * deixou em branco continua. O combinado entre a Sarto e o proprietário (taxas, repasse, contrato de
 * administração) e os códigos das contas são os do registro, e o destino do repasse também: ele só muda em
 * Dados do contrato, com a senha.
 */
export function assumirAdministracao(vago: Contrato, n: Contrato): Contrato {
  const novo: Contrato = {
    ...vago,
    ...preenchidos(n),
    id: vago.id,
    codigo: vago.codigo || n.codigo,
    endereco: vago.endereco || n.endereco,
    proprietario: { ...vago.proprietario, ...preenchidos(n.proprietario) },
    modalidade: "administracao",
    dimob: n.dimob,
    adm: { ...n.adm, ...vago.adm },
    codigos: { ...vago.codigos, ...n.codigos },
    imoveisDoDono: vago.imoveisDoDono,
    repasseModo: vago.repasseModo ?? n.repasseModo,
    diaRepasse: vago.diaRepasse || n.diaRepasse,
    status: "ativo",
    obs: [vago.obs, n.obs].filter(Boolean).join("\n"),
  };
  if (!mudouDestino(vago, novo)) return novo;
  const { contas, pix, outrosPix } = vago.proprietario;
  return { ...novo, coproprietarios: vago.coproprietarios, proprietario: { ...novo.proprietario, contas, pix, outrosPix } };
}

/** O imóvel já tinha dossiê, o do proprietário: as certidões e o parecer dele entram no da locação, que volta a esperar análise */
export const juntarDossies = (daLocacao: Dossie, doImovel: Dossie): Dossie => ({
  ...doImovel,
  ...daLocacao,
  parecer: [doImovel.parecer, daLocacao.parecer].filter(Boolean).join("\n"),
  partes: [...daLocacao.partes, ...doImovel.partes],
  certidoes: [...daLocacao.certidoes, ...doImovel.certidoes],
});
