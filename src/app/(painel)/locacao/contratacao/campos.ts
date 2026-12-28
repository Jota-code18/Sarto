import { CAMPO_TEM_PROCURADOR, CAMPOS_PARTE, camposMatricula, camposMobilia, FINALIDADES, GRUPO_PROCURADOR, type GrupoDef, PRAZOS_ADM } from "@/componentes/formulario";
import { abreContrato, encerraContrato } from "@/lib/contratacao";
import { CODIGO } from "@/lib/encargos";
import { NOMES_GARANTIA } from "@/lib/locacao";
import type { Operacao } from "@/lib/tipos";

const GARANTIAS = Object.entries(NOMES_GARANTIA).map(([id, nome]) => ({ id, nome }));
const nova = (v: Record<string, unknown>) => abreContrato(v.operacao as Operacao | undefined);
const administrada = (v: Record<string, unknown>) => v.operacao !== "intermediacao" && nova(v);
const comGarantia =
  (...t: string[]) =>
  (v: Record<string, unknown>) =>
    t.includes(String((v.ficha as { garantiaTipo?: string } | undefined)?.garantiaTipo ?? ""));

/**
 * Os dados do card, na mesma ordem do contrato em que ele vai virar: imóvel, quem aluga, garantia,
 * dono, valores, prazo e saída. Só o imóvel é preciso para salvar; o vazio sai na ficha do jurídico
 * como "a combinar".
 */
export const CAMPOS_DO_CARD: GrupoDef[] = [
  {
    grupo: "Mudança no contrato",
    descricao: "O que muda no contrato que já existe.",
    campos: [
      { k: "ficha.novoFim", nome: "Novo fim", tipo: "data", col: 3, se: (v) => v.operacao === "renovacao" },
      { k: "ficha.novoAluguel", nome: "Novo aluguel", tipo: "dinheiro", col: 3, se: (v) => v.operacao === "renovacao" },
      { k: "ficha.saidaEm", nome: "Data de saída", tipo: "data", col: 3, se: (v) => encerraContrato(v.operacao as Operacao) },
    ],
  },
  {
    grupo: "Imóvel",
    descricao: "O que está sendo alugado e como ele está registrado.",
    campos: [
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true },
      { k: "codigo", nome: "Código no JetImob", col: 2 },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "ficha.cep", nome: "CEP do imóvel", col: 2, se: nova, dica: "Vai para a DIMOB" },
      { k: "ficha.finalidade", nome: "Finalidade", tipo: "opcoes", col: 2, opcoes: FINALIDADES, se: nova },
      ...camposMatricula("ficha.", nova),
      { k: "ficha.inscricaoMunicipal", nome: CODIGO.iptu.nome, col: 3, se: nova, dica: `Fica ${CODIGO.iptu.onde}` },
      ...camposMobilia("ficha.", nova),
    ],
  },
  {
    grupo: "Inquilino",
    descricao: "Quem vai alugar e quem vai morar. CPF ou CNPJ vai para o contrato e para a DIMOB.",
    campos: [
      ...CAMPOS_PARTE("inquilino"),
      // texto do card antigo; o novo lista cada ocupante junto do inquilino
      { k: "ficha.ocupantes", nome: "Ocupantes (texto antigo)", col: 3, se: (v) => nova(v) && !!(v.ficha as { ocupantes?: string } | undefined)?.ocupantes },
      { k: "ficha.animais", nome: "Animais", col: 3, se: nova },
    ],
  },
  {
    grupo: "Garantia",
    descricao: "Como o aluguel fica garantido se o inquilino não pagar.",
    campos: [
      { k: "ficha.garantiaTipo", nome: "Tipo", tipo: "opcoes", col: 3, opcoes: GARANTIAS, se: (v) => !encerraContrato(v.operacao as Operacao) },
      { k: "ficha.garantiaValor", nome: "Valor", tipo: "dinheiro", col: 3, se: comGarantia("caucao", "titulo", "seguro_fianca", "fianca_empresa", "outra") },
      { k: "ficha.garantiaEmpresa", nome: "Seguradora ou empresa", col: 6, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      ...CAMPOS_PARTE("ficha.fiador", "Fiador").map((c) => ({ ...c, se: comGarantia("fiador") })),
    ],
  },
  {
    grupo: "Proprietário",
    descricao: "Dono do imóvel, que recebe o aluguel. Se mora fora ou outra pessoa assina por ele, marque o procurador.",
    campos: [...CAMPOS_PARTE("proprietario"), CAMPO_TEM_PROCURADOR],
  },
  GRUPO_PROCURADOR,
  {
    grupo: "Aluguel e encargos",
    descricao: "O que o inquilino paga todo mês, como paga e em que dia vence.",
    campos: [
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 3, dica: "Preciso para ativar o contrato" },
      { k: "ficha.honorarios", nome: "Honorários da intermediação", tipo: "dinheiro", col: 3, se: (v) => v.operacao === "intermediacao" },
      { k: "ficha.condominio", nome: "Condomínio", tipo: "dinheiro", col: 3, se: nova },
      { k: "ficha.iptuMensal", nome: "IPTU por mês", tipo: "dinheiro", col: 3, se: nova },
      {
        k: "ficha.encargos",
        nome: "Condomínio e IPTU",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "separados", nome: "O inquilino paga direto" },
          { id: "no_boleto", nome: "Somados no boleto" },
          { id: "inclusos", nome: "Inclusos no aluguel" },
        ],
        se: nova,
      },
      {
        k: "ficha.pagamento",
        nome: "Pagamento",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "vencido", nome: "Vencido: paga o mês usado" },
          { id: "antecipado", nome: "Antecipado: 1º aluguel na assinatura" },
        ],
        se: nova,
      },
      { k: "ficha.diaVencimento", nome: "Dia do vencimento", tipo: "numero", col: 3, se: nova },
    ],
  },
  {
    grupo: "Prazo e reajuste",
    descricao: "Quando o contrato começa, quanto dura e como o aluguel é corrigido.",
    campos: [
      { k: "ficha.inicio", nome: "Início", tipo: "data", col: 2, se: nova },
      { k: "ficha.meses", nome: "Prazo (meses)", tipo: "numero", col: 2, se: nova },
      { k: "ficha.indice", nome: "Índice de reajuste", tipo: "opcoes", col: 2, opcoes: ["IPCA", "IGP-M", "INPC"], se: nova },
      {
        k: "ficha.admPrazo",
        nome: "Prazo da administração",
        tipo: "opcoes",
        col: 3,
        opcoes: PRAZOS_ADM,
        se: administrada,
        dica: "Do contrato entre a Sarto e o proprietário",
      },
      { k: "ficha.semDimob", nome: "Fora da DIMOB", tipo: "sim", col: 3, se: administrada, dica: "Marque só se a Sarto não vai receber os aluguéis" },
    ],
  },
  {
    grupo: "Saída e multas",
    descricao: "Aviso prévio, multa por sair antes e como o imóvel volta.",
    campos: [
      { k: "ficha.avisoPrevioDias", nome: "Aviso prévio para sair (dias)", tipo: "numero", col: 2, se: nova },
      {
        k: "ficha.rescisoriaModo",
        nome: "Multa rescisória",
        tipo: "opcoes",
        col: 2,
        opcoes: [
          { id: "pct_restante", nome: "% dos aluguéis que faltam" },
          { id: "alugueis", nome: "Aluguéis proporcionais" },
        ],
        se: nova,
      },
      { k: "ficha.rescisoriaValor", nome: "% ou nº de aluguéis", tipo: "numero", col: 2, se: nova },
      { k: "ficha.entrega", nome: "Pintura e limpeza na entrega", col: 6, dica: "Ex.: devolver pintado na mesma cor e limpo", se: nova },
    ],
  },
  {
    grupo: "Cláusulas e observações",
    descricao: "O que mais o jurídico precisa saber para redigir.",
    campos: [
      { k: "ficha.clausulas", nome: "Cláusulas especiais", tipo: "area", col: 6, linhas: 3 },
      { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 },
    ],
  },
];
