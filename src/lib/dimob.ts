import { coproprietariosDe, type Dono, dividir } from "./donos";
import { arred, docValido, soDigitos } from "./formato";
import { donosFiscais, podeReter } from "./irrf";
import { intermediacao, semInquilino } from "./locacao";
import type { Cobranca, Contrato, Repasse } from "./tipos";

/**
 * DIMOB: a declaração anual da Sarto à Receita sobre os aluguéis que ela administra. É por regime de
 * caixa: cada aluguel entra no mês em que o inquilino pagou. Para cada contrato vão o proprietário, o
 * inquilino, o imóvel e, mês a mês, o aluguel do proprietário, a comissão da Sarto e o IR retido.
 * Como no JetImob, cada contrato diz se entra no relatório; sem dizer, entra quem a Sarto administra.
 * Imóvel de mais de um dono vai uma linha para cada, com a parte dele.
 */
export const entraNaDimob = (k: Pick<Contrato, "dimob" | "modalidade">) => !semInquilino(k) && (k.dimob ?? !intermediacao(k));

const MESES_DIMOB = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

interface MesDimob {
  /** aluguel do proprietário: o que o inquilino pagou, sem condomínio e IPTU que a Sarto paga */
  aluguel: number;
  /** taxa da Sarto descontada no repasse */
  comissao: number;
  /** IR retido na fonte pelo inquilino empresa, o da fatura */
  imposto: number;
}
export interface LinhaDimob {
  contrato: Contrato;
  dono: Dono;
  meses: MesDimob[];
  total: MesDimob;
  /** o que falta no cadastro antes de mandar ao contador */
  pendencias: string[];
}

const CAMPOS = ["aluguel", "comissao", "imposto"] as const;
const vazio = (): MesDimob => ({ aluguel: 0, comissao: 0, imposto: 0 });

/** O que falta no contrato para a DIMOB aceitar */
export function pendenciasDimob(k: Contrato): string[] {
  const p: string[] = [];
  if (!docValido(k.proprietario.doc)) p.push("CPF ou CNPJ do proprietário");
  if (!docValido(k.inquilino.doc)) p.push("CPF ou CNPJ do inquilino");
  if (!k.endereco.trim()) p.push("endereço do imóvel");
  if (soDigitos(k.cep ?? "").length !== 8) p.push("CEP");
  if (!(k.cidade ?? "").trim() || !(k.uf ?? "").trim()) p.push("cidade e UF");
  for (const c of coproprietariosDe(k)) {
    if (!docValido(c.doc)) p.push(`CPF ou CNPJ de ${c.nome}`);
    // sem a participação, o aluguel inteiro sai no nome do principal
    if (!c.parte) p.push(`a parte (%) de ${c.nome}`);
  }
  // inquilino empresa e proprietário pessoa física: a empresa retém o IR, que vai na DIMOB
  if (podeReter(k) && !k.reteIr) p.push("IR retido pelo inquilino empresa: marque no contrato (confira com o contador)");
  return p;
}

/** Os contratos da DIMOB do ano */
export const linhasDimob = (contratos: Contrato[], cobrancas: Cobranca[], repasses: Repasse[], ano: string) =>
  rendimentosDoAno(contratos.filter(entraNaDimob), cobrancas, repasses, ano);

/** O que cada dono recebeu de aluguel no ano, mês a mês pela data em que o inquilino pagou: base da DIMOB e do informe */
export function rendimentosDoAno(contratos: Contrato[], cobrancas: Cobranca[], repasses: Repasse[], ano: string): LinhaDimob[] {
  return contratos
    .flatMap((k) => {
      const meses = Array.from({ length: 12 }, vazio);
      const pagas = cobrancas.filter((c) => c.contratoId === k.id && c.pagoEm?.startsWith(ano));
      for (const c of pagas) {
        const m = meses[Number((c.pagoEm as string).slice(5, 7)) - 1];
        if (!m) continue;
        const r = repasses.find((x) => x.contratoId === k.id && x.comp === c.comp);
        // o repasse diz quanto era do proprietário e quanto ficou com a Sarto; sem ele, o aluguel cobrado
        m.aluguel = arred(m.aluguel + (r ? r.bruto - (r.encargos ?? 0) + (r.lancamentosDimob ?? 0) : c.aluguel));
        m.comissao = arred(m.comissao + (r?.taxa ?? 0));
        m.imposto = arred(m.imposto + (r?.irrf ?? c.irrf ?? 0));
      }
      const semRepasse = pagas.filter((c) => !repasses.some((x) => x.contratoId === k.id && x.comp === c.comp)).length;
      const pendencias = [...pendenciasDimob(k), ...(semRepasse ? [`${semRepasse} aluguel(éis) pago(s) sem repasse calculado: a comissão fica de fora`] : [])];
      const donos = donosFiscais(k);
      const partes = donos.map((d) => d.parte);
      // cada valor é dividido uma vez, sem sobrar nem faltar centavo entre os donos
      const doMes = meses.map((m) => Object.fromEntries(CAMPOS.map((c) => [c, dividir(m[c], partes)])) as Record<(typeof CAMPOS)[number], number[]>);
      return donos.map((dono, i): LinhaDimob => {
        const seus = doMes.map((m) => ({ aluguel: m.aluguel[i], comissao: m.comissao[i], imposto: m.imposto[i] }));
        const total = seus.reduce((t, m) => ({ aluguel: arred(t.aluguel + m.aluguel), comissao: arred(t.comissao + m.comissao), imposto: arred(t.imposto + m.imposto) }), vazio());
        return { contrato: k, dono, meses: seus, total, pendencias };
      });
    })
    .filter((l) => l.total.aluguel > 0);
}

/** Planilha para o contador: uma linha por contrato e dono, com os doze meses */
export function planilhaDimob(linhas: LinhaDimob[]): (string | number)[][] {
  return [
    [
      "Código do contrato",
      "Data do contrato",
      "Proprietário (locador)",
      "CPF/CNPJ do locador",
      "Parte do locador (%)",
      "Inquilino (locatário)",
      "CPF/CNPJ do locatário",
      "Endereço",
      "Bairro",
      "CEP",
      "Cidade",
      "UF",
      "Imóvel urbano ou rural",
      ...MESES_DIMOB.flatMap((m) => [`${m} aluguel`, `${m} comissão`, `${m} IR retido`]),
      "Total aluguel",
      "Total comissão",
      "Total IR retido",
      "Pendências",
    ],
    ...linhas.map(({ contrato: k, dono, meses, total, pendencias }) => [
      k.codigo,
      k.inicio,
      dono.nome,
      soDigitos(dono.doc),
      dono.parte,
      k.inquilino.nome,
      soDigitos(k.inquilino.doc),
      k.endereco,
      k.bairro,
      soDigitos(k.cep ?? ""),
      k.cidade ?? "",
      k.uf ?? "",
      k.rural ? "Rural" : "Urbano",
      ...meses.flatMap((m) => [m.aluguel, m.comissao, m.imposto]),
      total.aluguel,
      total.comissao,
      total.imposto,
      pendencias.join("; "),
    ]),
  ];
}
