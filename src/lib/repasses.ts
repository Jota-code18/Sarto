import type { Dia } from "./datas";
import { CONTA_PADRAO, categoriaDaVenda } from "./financeiro";
import { novoId } from "./formato";
import { dividirComissao } from "./juridico";
import type { ContaPagar, Regras, Venda } from "./tipos";

/** A receita do 1º aluguel, que a Sarto divide com a equipe */
export const PRIMEIRO_ALUGUEL = "1º aluguel e intermediação";
export const CATEGORIA_REPASSE_LOCACAO = "Comissão de locação";
export const CATEGORIA_REPASSE_VENDA = "Repasse de comissão";

const cent = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100);

interface Parte {
  papel: string;
  pct: number;
  valor: number;
  /** quem recebe; vazio na parte da Sarto */
  nome: string;
  corretorId?: string;
}

/**
 * Divisão do 1º aluguel da locação: captador, Sarto, gestão da locação e atendente, pelos
 * percentuais de Configurações. Os centavos que sobram ficam com a Sarto.
 */
export function dividirPrimeiroAluguel(
  valor: number,
  r: Pick<Regras, "primeiroCaptador" | "primeiroSarto" | "primeiroGestao" | "primeiroAtendente">,
  quem: { captador?: { id: string; nome: string }; atendente?: { id: string; nome: string }; gestao?: string } = {},
) {
  const total = cent(Math.abs(valor));
  const pcts = [r.primeiroCaptador, r.primeiroSarto, r.primeiroGestao, r.primeiroAtendente].map((p) => Math.max(0, Number(p) || 0));
  const soma = pcts.reduce((a, p) => a + p, 0);
  const em = pcts.map((p) => Math.floor((total * p) / 100));
  // a Sarto fica com o arredondamento
  em[1] += soma === 100 ? total - em.reduce((a, v) => a + v, 0) : 0;
  const partes: Parte[] = [
    { papel: "Corretor captador", pct: pcts[0], valor: em[0] / 100, nome: quem.captador?.nome ?? "", corretorId: quem.captador?.id },
    { papel: "Sarto", pct: pcts[1], valor: em[1] / 100, nome: "" },
    { papel: "Gestão da locação", pct: pcts[2], valor: em[2] / 100, nome: quem.gestao ?? "Verônica" },
    { papel: "Corretor atendente", pct: pcts[3], valor: em[3] / 100, nome: quem.atendente?.nome ?? "", corretorId: quem.atendente?.id },
  ];
  return { total: total / 100, partes, valido: soma === 100 };
}

const repasse = (de: ContaPagar, p: { nome: string; valor: number; corretorId?: string; papel: string }, categoria: string, dia: Dia): ContaPagar => ({
  id: novoId(),
  fornecedor: p.nome,
  categoria,
  valor: p.valor,
  vencimento: dia,
  recorrente: false,
  repete: "unica",
  tipo: "pagar",
  secao: de.secao,
  centroCusto: de.centroCusto,
  descricao: `${p.papel}: ${de.descricao || de.fornecedor || de.categoria}`,
  contaBancaria: de.contaBancaria,
  repasseDe: de.id,
  ...(de.vendaId ? { vendaId: de.vendaId } : {}),
  ...(p.corretorId ? { corretorId: p.corretorId } : {}),
});

/**
 * Ao receber o 1º aluguel, nascem as contas a pagar da equipe (a parte da Sarto fica no caixa).
 * Parte sem nome ou zerada não gera conta; se a divisão não fecha 100%, nada é gerado.
 */
export function repassesDoPrimeiro(c: ContaPagar, r: Regras, nomes: (id?: string) => string, dia: Dia): ContaPagar[] {
  if (c.categoria !== PRIMEIRO_ALUGUEL || c.tipo !== "receber") return [];
  const valor = c.baixa?.total ?? c.valor;
  const d = dividirPrimeiroAluguel(valor, r, {
    captador: c.captadorId ? { id: c.captadorId, nome: nomes(c.captadorId) } : undefined,
    atendente: c.corretorId ? { id: c.corretorId, nome: nomes(c.corretorId) } : undefined,
  });
  if (!d.valido) return [];
  return d.partes.filter((p) => p.papel !== "Sarto" && p.nome && p.valor > 0).map((p) => repasse(c, p, CATEGORIA_REPASSE_LOCACAO, dia));
}

/**
 * A venda no financeiro: a comissão inteira entra como conta a receber da seção de vendas,
 * ligada à venda, e cada participante (menos a Sarto) vira uma conta a pagar ligada a ela.
 */
export function contasDaVenda(v: Venda, r: Regras, corretor: string, dia: Dia): { receber: ContaPagar; repasses: ContaPagar[] } {
  const div = dividirComissao(v, r, corretor);
  const receber: ContaPagar = {
    id: novoId(),
    fornecedor: v.vendedor.nome,
    doc: v.vendedor.doc || undefined,
    categoria: categoriaDaVenda(v.tipoVenda),
    valor: div.total,
    vencimento: dia,
    recorrente: false,
    repete: "unica",
    tipo: "receber",
    secao: "vendas",
    centroCusto: "Comercial",
    descricao: `Comissão da venda ${v.imovel}`,
    contaBancaria: CONTA_PADRAO.vendas,
    formaReceber: "Comissão de venda",
    vendaId: v.id,
    ...(v.corretorId ? { corretorId: v.corretorId } : {}),
  };
  const repasses = div.linhas
    .filter((l) => l.nome !== "Sarto" && l.valor > 0)
    .map((l) =>
      repasse(receber, { nome: l.nome, valor: l.valor, papel: l.papel, corretorId: l.papel === "Corretor da venda" ? v.corretorId : undefined }, CATEGORIA_REPASSE_VENDA, dia),
    );
  return { receber, repasses };
}
