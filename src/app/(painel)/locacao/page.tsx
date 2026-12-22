"use client";
import { useRascunho } from "@/componentes/rascunho";
import { CertidoesSoltas } from "@/componentes/certidoesSoltas";
import { ChecklistDocumentos } from "@/componentes/documentos";
import { AbaDossie } from "@/componentes/dossie";
import { type AlvoConta, CelulaConta, GavetaConta } from "@/componentes/encargos";
import { FinanceiroLigado } from "@/componentes/financeiroLigado";
import { useBusca } from "@/componentes/busca";
import { apagarAnexos } from "@/lib/arquivos";
import { Download, FileText, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import {
  CAMPO_TEM_PROCURADOR,
  CAMPOS_PESSOA,
  CampoNumero,
  campoPix,
  camposMobilia,
  Formulario,
  GRUPO_PROCURADOR,
  type GrupoDef,
  obrigatoriosVazios,
  PRAZOS_ADM,
} from "@/componentes/formulario";
import { pixDe, procuradorDe, telsDe } from "@/lib/contatos";
import {
  Abas,
  Botao,
  Busca,
  Cabecalho,
  Confirmar,
  Copiar,
  cx,
  Escolha,
  estiloBotao,
  Fita,
  Gaveta,
  Itens,
  ListaInfo,
  Nota,
  Numero,
  Numeros,
  Selo,
  Vazio,
  Tabela,
} from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { montarDossie, parteDoNegocio } from "@/lib/certidoes";
import { br, brComp, competencia, hoje, lerData, maisComp, maisMeses, prazo } from "@/lib/datas";
import { lerCsv } from "@/lib/extrato";
import { baixarArquivo, brl, csv, lerValor, mascaraDoc, mascaraTel, novoId, num, semAcento } from "@/lib/formato";
import { resumoDocumentos, situacaoDocumentos } from "@/lib/documentos";
import { dossieDe, tituloDoDossie } from "@/lib/dossieLocacao";
import { aPedir, CODIGO, CONTAS, comPedido, encargosDoMes, modoEncargos, textoPedido } from "@/lib/encargos";
import {
  alertasContrato,
  CHECK_CONTRATO,
  CHECK_SAIDA,
  caucaoADevolver,
  chavesTravadasNoContrato,
  corContrato,
  admIndeterminada,
  fimAdministracao,
  intermediacao,
  mobiliaDe,
  multaRescisoria,
  NOMES_GARANTIA,
  proximoReajuste,
  renovar,
  situacao,
  taxaAdm,
  tipoGarantia,
  valorTaxaAdm,
} from "@/lib/locacao";
import { aluguelNoFim, aluguelVigente, comNovoAluguel, faltaNasFaixas, proximaFaixa } from "@/lib/condicoes";
import { acumulado12, buscarIndice, novoAluguel } from "@/lib/reajuste";
import { pode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Contrato, Regras } from "@/lib/tipos";
import { AluguelEscalonado, CondicoesEspeciais } from "@/componentes/condicoes";
import { entraNaDimob } from "@/lib/dimob";

const COR = { verde: "ok", amarelo: "alerta", vermelho: "erro" } as const;
const NOME_COR = { verde: "Em dia", amarelo: "Atenção", vermelho: "Resolver" };

const GARANTIAS = Object.entries(NOMES_GARANTIA).map(([id, nome]) => ({ id, nome }));
const comGarantia =
  (...t: string[]) =>
  (v: Record<string, unknown>) =>
    t.includes(String(v.garantiaTipo ?? ""));

const admComPrazo = (v: Record<string, unknown>) => !admIndeterminada(v as Pick<Contrato, "adm">);

/**
 * Na ordem em que o contrato acontece, como no JetImob: o imóvel e as partes, o prazo, o que o inquilino
 * paga, as multas, o que fica com a Sarto, a DIMOB e a garantia. Cada seção diz em uma frase o que decide.
 */
const TODOS_GRUPOS: GrupoDef[] = [
  {
    grupo: "Imóvel",
    descricao: "Qual imóvel e o que a Sarto faz nele. CEP, cidade e UF vão para a DIMOB.",
    campos: [
      {
        k: "modalidade",
        nome: "A Sarto",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "administracao", nome: "Administra (cobra e repassa)" },
          { id: "intermediacao", nome: "Só intermediou a locação" },
        ],
      },
      { k: "honorarios", nome: "Honorários da intermediação", tipo: "dinheiro", col: 3, se: (v) => v.modalidade === "intermediacao" },
      { k: "codigo", nome: "Código", col: 2 },
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true, dica: "Como a equipe chama: prédio e unidade" },
      { k: "endereco", nome: "Endereço completo", col: 4 },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "cep", nome: "CEP", col: 2 },
      { k: "cidade", nome: "Cidade", col: 3 },
      { k: "uf", nome: "UF", col: 1 },
      ...camposMobilia(),
    ],
  },
  {
    grupo: "Proprietário",
    descricao: "Quem recebe o aluguel. O Pix do repasse é a primeira chave. Se mora fora ou outra pessoa assina por ele, marque o procurador.",
    campos: [
      ...CAMPOS_PESSOA("proprietario", "Nome", true),
      campoPix((v) => v.modalidade !== "intermediacao"),
      { k: "imoveisDoDono", nome: "Imóveis na Sarto", tipo: "numero", col: 2, dica: "3 ou mais usa a taxa reduzida", se: (v) => v.modalidade !== "intermediacao" },
      CAMPO_TEM_PROCURADOR,
    ],
  },
  GRUPO_PROCURADOR,
  { grupo: "Inquilino", descricao: "Quem paga o aluguel. CPF ou CNPJ é obrigatório na DIMOB.", campos: CAMPOS_PESSOA("inquilino", "Nome", true) },
  {
    grupo: "Prazo e reajuste",
    descricao: "Quando o contrato começa e termina, e como o aluguel é corrigido todo ano.",
    campos: [
      { k: "inicio", nome: "Início", tipo: "data", col: 2, obrigatorio: true },
      { k: "fim", nome: "Fim", tipo: "data", col: 2, obrigatorio: true },
      {
        k: "status",
        nome: "Situação",
        tipo: "opcoes",
        col: 2,
        opcoes: [
          { id: "ativo", nome: "Ativo" },
          { id: "encerrando", nome: "Em saída" },
          { id: "encerrado", nome: "Encerrado" },
        ],
      },
      { k: "indice", nome: "Índice de reajuste", tipo: "opcoes", col: 2, opcoes: ["IGP-M", "IPCA", "INPC"] },
      { k: "ultimoReajuste", nome: "Último reajuste ou início", tipo: "data", col: 2 },
    ],
  },
  {
    grupo: "Aluguel e encargos",
    descricao: "O que o inquilino paga todo mês, como paga e em que dia vence.",
    campos: [
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2, obrigatorio: true },
      { k: "condominio", nome: "Condomínio", tipo: "dinheiro", col: 2 },
      { k: "iptuMensal", nome: "IPTU por mês", tipo: "dinheiro", col: 2 },
      {
        k: "encargos",
        nome: "Condomínio e IPTU",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "separados", nome: "O inquilino paga direto" },
          { id: "no_boleto", nome: "Somados ao aluguel no boleto" },
          { id: "inclusos", nome: "Inclusos no aluguel (a Sarto paga)" },
        ],
        dica: "Inclusos: a Sarto paga e tira do repasse",
      },
      {
        k: "pagamento",
        nome: "Pagamento",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "vencido", nome: "Vencido: paga o mês usado" },
          { id: "antecipado", nome: "Antecipado: 1º aluguel na assinatura" },
        ],
      },
      { k: "diaVencimento", nome: "Dia do vencimento", tipo: "numero", col: 2 },
    ],
  },
  {
    grupo: "Códigos das contas",
    descricao: "Com o que se acha a 2ª via no site de cada empresa. Aparecem em Encargos dos imóveis, com botão de copiar.",
    campos: [
      { k: "codigos.agua", nome: CODIGO.agua.nome, col: 3, dica: `Fica ${CODIGO.agua.onde}` },
      { k: "codigos.energia", nome: CODIGO.energia.nome, col: 3, dica: `Fica ${CODIGO.energia.onde}` },
      { k: "codigos.iptu", nome: CODIGO.iptu.nome, col: 3, dica: `Fica ${CODIGO.iptu.onde}` },
      { k: "codigos.administradora", nome: "Administradora do condomínio", col: 3 },
      { k: "codigos.administradoraContato", nome: "Telefone ou e-mail da administradora", col: 3 },
      { k: "codigos.administradoraSite", nome: "Site da 2ª via do condomínio", col: 3, dica: "Endereço completo, com https://" },
    ],
  },
  {
    grupo: "Multas",
    descricao: "O que se cobra de quem atrasa e de quem sai antes do fim.",
    campos: [
      { k: "multaPct", nome: "Multa por atraso (%)", tipo: "numero", col: 2 },
      { k: "jurosMes", nome: "Juros ao mês (%)", tipo: "numero", col: 2 },
      {
        k: "rescisoriaModo",
        nome: "Multa rescisória",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "pct_restante", nome: "% dos aluguéis que faltam" },
          { id: "alugueis", nome: "Aluguéis proporcionais ao que falta" },
        ],
      },
      { k: "rescisoriaValor", nome: "% ou nº de aluguéis", tipo: "numero", col: 3, dica: "Vazio: o % de Configurações ou 3 aluguéis" },
    ],
  },
  {
    grupo: "Taxas e repasse",
    descricao: "O que fica com a Sarto e quando o proprietário recebe. Vazio usa as regras de Configurações.",
    campos: [
      { k: "taxaAdmPct", nome: "Administração (%)", tipo: "numero", col: 2, dica: "Vazio: a regra (10% ou 8%)" },
      { k: "taxaCaptacaoPct", nome: "1º aluguel (%)", tipo: "numero", col: 2 },
      { k: "taxaRenovacaoPct", nome: "Renovação (% do aluguel)", tipo: "numero", col: 2 },
      {
        k: "repasseModo",
        nome: "Repasse",
        tipo: "opcoes",
        col: 3,
        opcoes: [
          { id: "dias_uteis", nome: "Dias úteis depois do pagamento" },
          { id: "dia_fixo", nome: "Dia fixo do mês" },
        ],
      },
      { k: "repasseDiasUteis", nome: "Dias úteis", tipo: "numero", col: 3, dica: "Vazio: o de Configurações", se: (v) => v.repasseModo === "dias_uteis" },
      { k: "diaRepasse", nome: "Dia do repasse", tipo: "numero", col: 3, se: (v) => v.repasseModo !== "dias_uteis" },
    ],
  },
  {
    grupo: "Contrato de administração",
    descricao: "O contrato entre a Sarto e o proprietário, separado do de locação.",
    campos: [
      { k: "adm.inicio", nome: "Assinado em", tipo: "data", col: 2 },
      { k: "adm.prazo", nome: "Prazo", tipo: "opcoes", col: 2, opcoes: PRAZOS_ADM },
      { k: "adm.meses", nome: "Vigência (meses)", tipo: "numero", col: 2, dica: "Vazio: o de Configurações", se: admComPrazo },
      { k: "adm.avisoDias", nome: "Aviso para não renovar (dias)", tipo: "numero", col: 2, dica: "Vazio: o de Configurações", se: admComPrazo },
      { k: "adm.avisoDias", nome: "Aviso para encerrar (dias)", tipo: "numero", col: 2, dica: "Sem data de fim: vale até alguém avisar", se: (v) => !admComPrazo(v) },
      { k: "adm.renovaAuto", nome: "Renova sozinho no fim", tipo: "sim", col: 2, se: admComPrazo },
      { k: "adm.anterior", nome: "Veio de outra administradora? Qual", col: 4, dica: "Preenchido, os documentos pedem o aditivo" },
    ],
  },
  {
    grupo: "DIMOB",
    descricao: "Declaração anual à Receita dos aluguéis que a Sarto recebe. Os valores saem das cobranças pagas e dos repasses.",
    campos: [
      { k: "dimob", nome: "Incluir no relatório da DIMOB", tipo: "sim", col: 3, dica: "Na intermediação, só se a Sarto também recebe os aluguéis" },
      { k: "rural", nome: "Imóvel rural", tipo: "sim", col: 3 },
    ],
  },
  {
    grupo: "Garantia e seguro",
    descricao: "O que protege o proprietário se o inquilino não pagar, e o seguro incêndio.",
    campos: [
      { k: "garantiaTipo", nome: "Tipo", tipo: "opcoes", col: 3, opcoes: GARANTIAS },
      {
        k: "garantiaValor",
        nome: "Valor",
        tipo: "dinheiro",
        col: 3,
        se: comGarantia("caucao", "titulo", "seguro_fianca", "fianca_empresa", "outra"),
        dica: "Caução é do inquilino: fica à parte, a devolver",
      },
      { k: "garantiaEmpresa", nome: "Seguradora ou empresa", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      { k: "garantiaApolice", nome: "Nº da apólice, proposta ou título", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      { k: "garantiaLimite", nome: "Limite de cobertura", tipo: "dinheiro", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa") },
      { k: "garantiaVence", nome: "Garantia vence", tipo: "data", col: 3, se: comGarantia("seguro_fianca", "fianca_empresa", "titulo", "outra") },
      ...CAMPOS_PESSOA("fiador", "Fiador").map((c) => ({ ...c, se: comGarantia("fiador") })),
      { k: "garantia", nome: "Detalhes da garantia", col: 6 },
      { k: "seguroVence", nome: "Seguro incêndio vence", tipo: "data", col: 2 },
    ],
  },
  { grupo: "Observações", campos: [{ k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 }] },
];

/** Na intermediação o proprietário cuida da cobrança e do repasse: somem os campos da administração */
const SO_ADMINISTRACAO = new Set(["Contrato de administração", "Taxas e repasse", "Códigos das contas"]);
const GRUPOS: GrupoDef[] = TODOS_GRUPOS.map((g) =>
  SO_ADMINISTRACAO.has(g.grupo) ? { ...g, campos: g.campos.map((c) => ({ ...c, se: (v: Record<string, unknown>) => v.modalidade !== "intermediacao" && (!c.se || c.se(v)) })) } : g,
);

/** Contrato antigo abre com os campos novos já lidos do que ele tinha */
const comPadroes = (k: Contrato): Contrato => ({
  ...k,
  mobilia: mobiliaDe(k),
  encargos: modoEncargos(k),
  pagamento: k.pagamento ?? "vencido",
  repasseModo: k.repasseModo ?? "dia_fixo",
  garantiaTipo: tipoGarantia(k),
  rescisoriaModo: k.rescisoriaModo ?? "pct_restante",
  adm: { renovaAuto: true, prazo: "determinado", ...k.adm },
  dimob: entraNaDimob(k),
});

/** O contrato com o aluguel que vale hoje: no escalonado, o campo Aluguel é só o 1º valor */
const comAluguelDeHoje = (k: Contrato): Contrato => ({ ...k, aluguel: aluguelVigente(k, hoje()) });
/** O aluguel de hoje e, no escalonado, quando e para quanto muda */
const textoAluguel = (k: Contrato) => {
  const f = proximaFaixa(k, hoje());
  return `${brl(aluguelVigente(k, hoje()))}${f ? ` (escalonado: ${brl(f.aluguel)} a partir de ${br(f.em)})` : k.faixas?.length ? " (escalonado)" : ""}`;
};

/** Renovação assinada: novo prazo e novo valor. A taxa de renovação sai do 1º aluguel do novo período. */
function Renovar({ k, r, onRenovar }: { k: Contrato; r: Regras; onRenovar: (n: Contrato) => void }) {
  const [fim, setFim] = useState(maisMeses(k.fim, 12));
  const [valor, setValor] = useState(String(aluguelNoFim(k)));
  const feito = acao().feito;
  return (
    <details className="rounded-xl border border-linha px-4 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-semibold uppercase tracking-wide">Renovar contrato</summary>
      <div className="flex flex-wrap items-end gap-3 pb-2">
        <label className="text-[12px] font-medium">
          Novo fim
          <input type="date" className="campo mt-1" value={fim} onChange={(e) => setFim(e.target.value)} />
        </label>
        <label className="text-[12px] font-medium">
          Novo aluguel
          <input className="campo mt-1 tabular-nums" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <Botao disabled={!fim || fim <= k.fim || !(lerValor(valor) > 0)} onClick={() => onRenovar(renovar(k, fim, lerValor(valor), feito()))}>
          Registrar renovação
        </Botao>
      </div>
      <p className="pb-2 text-[12px] text-cinza">
        A taxa de renovação ({num(k.taxaRenovacaoPct || r.taxaRenovacao)}% do aluguel) sai do repasse do 1º aluguel do novo período, somada à de administração. Pelo funil de
        contrato (operação Renovação) o jurídico redige o termo e o painel renova ao finalizar.
      </p>
    </details>
  );
}

/** Multa rescisória pela saída antes do fim, com a parte da Sarto e a do proprietário */
function Rescisoria({ k }: { k: Contrato }) {
  const { dados, regras } = useSarto();
  const { salvar, avisar, registrar } = acao();
  const [dia, setDia] = useState(hoje());
  const [semAviso, setSemAviso] = useState(false);
  const m = multaRescisoria(k, dia, regras, semAviso);
  const aberta = dados.cobrancas.filter((c) => c.contratoId === k.id && !c.pagoEm).sort((a, b) => b.comp.localeCompare(a.comp))[0];
  const livre = aberta && (!aberta.extra || /^multa rescis/i.test(aberta.extraMotivo));
  return (
    <section className="space-y-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">Multa rescisória</h3>
      <label className="block max-w-56 text-[12px] font-medium">
        Data da saída
        <input type="date" className="campo mt-1" value={dia} onChange={(e) => setDia(e.target.value)} />
      </label>
      {!!k.multaSemAviso && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px]">
          <input type="checkbox" className="size-[18px] accent-carvao" checked={semAviso} onChange={(e) => setSemAviso(e.target.checked)} />
          Saiu sem os {k.avisoPrevioDias || 30} dias de aviso (mais {num(k.multaSemAviso)} {k.multaSemAviso === 1 ? "aluguel" : "aluguéis"})
        </label>
      )}
      <ListaInfo
        itens={[
          ["Faltam", `${m.faltam} dias (${num(m.mesesFaltam)} meses)`],
          ...(m.aviso
            ? ([
                ["Rescisória", brl(m.rescisoria)],
                ["Sem aviso prévio", brl(m.aviso)],
              ] as [string, string][])
            : []),
          ["Multa", brl(m.valor)],
          ["Fica com a Sarto", `${num(regras.parteSartoRescisoria)}% = ${brl(m.sarto)}`],
          ["Vai ao proprietário", brl(m.proprietario)],
        ]}
      />
      <p className="text-[12px] text-cinza">
        Proporcional ao tempo que falta, como manda a Lei do Inquilinato. Combinado diferente (outro %, aluguéis, isenção)? Ajuste em Dados do contrato ou dispense no checklist.
      </p>
      <Botao
        pequeno
        disabled={!m.valor || !livre}
        title={!aberta ? "Gere a cobrança do mês em Cobranças primeiro" : !livre ? "A cobrança aberta já tem outro valor extra" : undefined}
        onClick={() => {
          if (!aberta) return;
          salvar("cobrancas", { ...aberta, extra: m.valor, extraMotivo: "Multa rescisória" });
          registrar("Locação", `lançou multa rescisória de ${brl(m.valor)} em ${k.imovel}`);
          avisar("Multa lançada na cobrança aberta. Na baixa, a parte do proprietário entra no repasse.");
        }}
      >
        Cobrar na cobrança aberta
      </Botao>
    </section>
  );
}

function Reajuste({ k, onAplicar }: { k: Contrato; onAplicar: (valor: number, data: string) => void }) {
  const [st, setSt] = useState<"" | "buscando" | "erro">("");
  const [r, setR] = useState<ReturnType<typeof acumulado12>>(null);
  const perfil = useSarto((s) => s.perfil);
  const data = proximoReajuste(k);
  const buscar = async () => {
    setSt("buscando");
    try {
      setR(acumulado12(await buscarIndice(k.indice, data.slice(0, 7)), data.slice(0, 7)));
      setSt("");
    } catch {
      setSt("erro");
    }
  };
  // escalonado: reajusta o valor da faixa que vale na data
  const base = aluguelVigente(k, data);
  const seguinte = proximaFaixa(k, data);
  const n = r && novoAluguel(base, r.pct);
  return (
    <div className="rounded-[var(--radius-cartao)] bg-linho p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          Próximo reajuste em <strong className="font-semibold">{br(data)}</strong> pelo {k.indice} <span className="text-cinza">({prazo(data)})</span>
        </p>
        <Botao pequeno onClick={buscar} disabled={st === "buscando"}>
          {st === "buscando" ? "Consultando…" : "Calcular com o Banco Central"}
        </Botao>
      </div>
      {st === "erro" && <p className="mt-2 text-[13px] text-erro">O Banco Central não respondeu. Tente de novo em alguns minutos.</p>}
      {r && n && (
        <div className="mt-3 space-y-2">
          <p className="text-[13px] text-cinza">
            Acumulado de {brComp(r.de)} a {brComp(r.ate)}: {num(r.pct, 2)}%
          </p>
          {!r.completo && <Nota tom="alerta">O índice do mês do reajuste ainda não saiu. Este valor é prévia.</Nota>}
          {r.pct < 0 && <Nota tom="alerta">Índice negativo. O cálculo mantém o aluguel: confirme com a Gabi o que o contrato diz.</Nota>}
          <p className="text-[20px] font-light tabular-nums">
            {brl(base)} → <strong className="font-medium">{brl(n.valor)}</strong>
          </p>
          {seguinte && (
            <Nota>
              Aluguel escalonado: o reajuste vale até {br(seguinte.em)}, quando entra o valor já combinado ({brl(seguinte.aluguel)}). Se o contrato manda corrigir também os
              próximos valores, mude cada um em Dados do contrato.
            </Nota>
          )}
          <div className="flex flex-wrap gap-2">
            <Botao
              pequeno
              tom="cheio"
              disabled={!pode(perfil, "reajuste") || !r.completo || data > hoje()}
              title={data > hoje() ? `Só pode aplicar a partir de ${br(data)}` : undefined}
              onClick={() => onAplicar(n.valor, data)}
            >
              Aplicar reajuste
            </Botao>
            <Copiar
              texto={`Olá, ${k.inquilino.nome.split(" ")[0]}. Conforme o contrato, o aluguel do imóvel ${k.imovel} será reajustado em ${br(data)} pelo ${k.indice} acumulado em 12 meses (${num(n.aplicado, 2)}%), passando de ${brl(base)} para ${brl(n.valor)}.`}
            >
              Copiar aviso ao inquilino
            </Copiar>
          </div>
        </div>
      )}
    </div>
  );
}

/** As quatro contas do imóvel nos últimos três meses; o toque registra valor, vencimento e comprovante */
function Contas({ k, onContrato }: { k: Contrato; onContrato: (p: Partial<Contrato>) => void }) {
  const todas = useSarto((s) => s.dados.contasInquilino);
  const { salvar, avisar } = acao();
  const [alvo, setAlvo] = useState<AlvoConta | null>(null);
  const comp = competencia(hoje());
  const meses = [comp, maisComp(comp, -1), maisComp(comp, -2)].map((m) => ({ m, es: encargosDoMes(k, m, todas) }));
  const falta = aPedir(meses[0].es);
  return (
    <div>
      <Tabela>
        <thead>
          <tr>
            <th>Mês</th>
            {CONTAS.map((i) => (
              <th key={i.id}>{i.nome}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {meses.map(({ m, es }) => (
            <tr key={m}>
              <td>{brComp(m)}</td>
              {es.map((e) => (
                <td key={e.tipo}>
                  <CelulaConta e={e} onAbrir={() => setAlvo({ contratoId: k.id, tipo: e.tipo, comp: m })} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Tabela>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {falta.length > 0 && (
          <>
            <Copiar texto={textoPedido(k, falta)}>Copiar pedido de comprovantes</Copiar>
            <Botao
              pequeno
              onClick={() => {
                salvar("contasInquilino", comPedido(k, comp, todas, hoje()));
                avisar("Pedido do mês registrado");
              }}
            >
              Marcar como pedido
            </Botao>
          </>
        )}
        <Link href="/locacao/encargos" className="flex min-h-11 items-center px-1 text-[13px] underline underline-offset-4">
          Ver todos os imóveis
        </Link>
      </div>
      <GavetaConta alvo={alvo} onFecha={() => setAlvo(null)} onContrato={onContrato} />
    </div>
  );
}

/**
 * Taxa de administração editável na própria linha: grava sozinha ao sair do campo, sem passar
 * pelo "Salvar contrato" (que pede início e fim, e os contratos trazidos do Drive ainda não têm).
 */
const pctBr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function TaxaNaLinha({ k, regras, editavel }: { k: Contrato; regras: Regras; editavel: boolean }) {
  const { salvar, avisar } = acao();
  const [pct, setPct] = useState(k.taxaAdmPct ?? 0);
  useEffect(() => setPct(k.taxaAdmPct ?? 0), [k.taxaAdmPct]);
  const deHoje = comAluguelDeHoje(k);
  const regra = taxaAdm({ ...deHoje, taxaAdmPct: 0 }, regras);
  const valor = valorTaxaAdm({ ...deHoje, taxaAdmPct: pct }, regras);
  return (
    <>
      {editavel ? (
        <span className="flex items-center justify-end gap-1">
          <CampoNumero
            id={`taxa-${k.id}`}
            rotulo={`Taxa de administração de ${k.imovel} (%)`}
            className="w-[76px] text-right"
            placeholder={pctBr(regra)}
            valor={pct}
            onMuda={setPct}
            onSair={() => {
              if (pct === (k.taxaAdmPct ?? 0)) return;
              salvar("contratos", { ...k, taxaAdmPct: pct || undefined });
              avisar(pct ? `Taxa de ${pctBr(pct)}% salva` : `Taxa volta à regra (${pctBr(regra)}%)`);
            }}
          />
          %
        </span>
      ) : (
        `${pctBr(taxaAdm({ ...deHoje, taxaAdmPct: pct }, regras))}%`
      )}
      <span className="block text-[12px] text-cinza">{deHoje.aluguel ? brl(valor) : "sem aluguel"}</span>
    </>
  );
}

export default function Locacao() {
  const { dados, regras, perfil } = useSarto();
  const { salvar, remover, avisar, registrar, varios } = acao();
  const editaContrato = usePosso("contratos", true);
  const pc = useParam("c");
  const [aberto, setAberto] = useState<string | null>(pc);
  const [ed, setEd] = useState<Contrato | null>(null);
  const pAba = useParam("aba");
  const [aba, setAba] = useState<"visao" | "documentos" | "contas" | "dados" | "saida" | "dossie">(pAba === "dossie" || pAba === "contas" ? pAba : "visao");
  const [q, setQ] = useBusca("/locacao");
  const [f, setF] = useState<"" | "vermelho" | "amarelo" | "verde">("");
  const [fd, setFd] = useState<"" | "faltando" | "completos">("");
  // administração (cobra e repassa) ou intermediação (só a locação): cada uma na sua aba
  const [modo, setModo] = useState<"adm" | "inter">(() => (dados.contratos.some((k) => k.id === pc && intermediacao(k)) ? "inter" : "adm"));
  const [apaga, setApaga] = useState(false);

  const novo = (): Contrato => ({
    id: novoId(),
    codigo: `L${String(dados.contratos.length + 1).padStart(3, "0")}`,
    imovel: "",
    endereco: "",
    bairro: "",
    proprietario: { nome: "", doc: "", tel: "", email: "", pix: "" },
    inquilino: { nome: "", doc: "", tel: "", email: "" },
    aluguel: 0,
    condominio: 0,
    iptuMensal: 0,
    encargosNoBoleto: false,
    encargos: "separados",
    pagamento: "vencido",
    diaVencimento: 10,
    diaRepasse: 15,
    repasseModo: "dias_uteis",
    ...(modo === "inter" ? { modalidade: "intermediacao" as const } : { adm: { inicio: hoje(), renovaAuto: true, prazo: "determinado" as const } }),
    rescisoriaModo: "pct_restante",
    inicio: hoje(),
    fim: maisMeses(hoje(), 30),
    indice: "IPCA",
    ultimoReajuste: hoje(),
    garantia: "",
    garantiaVence: "",
    seguroVence: "",
    imoveisDoDono: 1,
    multaPct: regras.multaPadrao,
    jurosMes: regras.jurosPadrao,
    status: "ativo",
    checklist: {},
    saida: {},
    obs: "",
  });

  const linhas = useMemo(
    () =>
      dados.contratos.map((k) => {
        // na intermediação o proprietário cuida do resto: sem semáforo da administração
        const al = intermediacao(k) ? [] : alertasContrato(k, dados.cobrancas, dados.contasInquilino, regras, hoje(), dados.repasses);
        const docs = resumoDocumentos(situacaoDocumentos({ ...k, contratoId: k.id }, dados.documentos));
        return { k, al, cor: corContrato(al), docs };
      }),
    [dados.contratos, dados.cobrancas, dados.contasInquilino, dados.repasses, dados.documentos, regras],
  );
  const daAba = linhas.filter((l) => (modo === "inter") === intermediacao(l.k));
  const nInter = linhas.filter((l) => intermediacao(l.k)).length;
  const vivos = daAba.filter((l) => l.k.status !== "encerrado");
  const caucoes = dados.contratos.reduce((a, k) => a + caucaoADevolver(k), 0);
  const t = semAcento(q);
  const lista = daAba
    .filter((l) => modo === "inter" || !f || l.cor === f)
    .filter((l) => !fd || (fd === "faltando" ? l.docs.faltam > 0 : l.docs.faltam === 0))
    .filter((l) => !t || semAcento(`${l.k.codigo} ${l.k.imovel} ${l.k.inquilino.nome} ${l.k.proprietario.nome}`).includes(t))
    .sort((a, b) => ["vermelho", "amarelo", "verde"].indexOf(a.cor) - ["vermelho", "amarelo", "verde"].indexOf(b.cor));
  const ver = linhas.find((l) => l.k.id === aberto);

  const abrir = (k: Contrato, a: typeof aba = "visao") => {
    setAberto(k.id);
    setEd(comPadroes(k));
    setAba(a);
  };
  const atual = ed ?? ver?.k ?? null;
  const existe = !!atual && dados.contratos.some((c) => c.id === atual.id);
  const faltam = atual
    ? [
        ...obrigatoriosVazios(
          GRUPOS.flatMap((g) => g.campos),
          atual,
        ),
        ...faltaNasFaixas(atual.faixas),
      ]
    : [];
  const fechar = () => {
    setAberto(null);
    setEd(null);
  };

  const importar = async (arq?: File) => {
    if (!arq) return;
    const achar = (o: Record<string, string>, re: RegExp) => o[Object.keys(o).find((x) => re.test(x)) ?? ""] ?? "";
    const novos = lerCsv(await arq.text())
      .map((o): Contrato => {
        const inicio = lerData(achar(o, /inicio|data_contrato/)) ?? hoje();
        const base = novo();
        return {
          ...base,
          codigo: achar(o, /^cod/) || base.codigo,
          imovel: achar(o, /^imovel/) || achar(o, /endereco/),
          endereco: achar(o, /endereco/),
          bairro: achar(o, /bairro/),
          proprietario: { ...base.proprietario, nome: achar(o, /^proprietario$|locador$|^nome_do_proprietario|^dono/), tel: achar(o, /tel.*(propriet|locador)/) },
          inquilino: { ...base.inquilino, nome: achar(o, /^inquilino$|locatario$|^nome_do_inquilino/), tel: achar(o, /tel.*(inquil|locat)/) },
          aluguel: lerValor(achar(o, /aluguel|^valor/)),
          condominio: lerValor(achar(o, /condominio/)),
          iptuMensal: lerValor(achar(o, /iptu/)),
          diaVencimento: lerValor(achar(o, /vencimento|dia_venc/)) || 10,
          inicio,
          fim: lerData(achar(o, /^fim|termino|vigencia_fim/)) ?? maisMeses(inicio, 30),
          indice:
            (["IGP-M", "IPCA", "INPC"] as const).find((i) =>
              semAcento(achar(o, /indice/))
                .replace("-", "")
                .includes(semAcento(i).replace("-", "")),
            ) ?? "IPCA",
          ultimoReajuste: lerData(achar(o, /reajuste/)) ?? inicio,
          garantia: achar(o, /garantia/),
          seguroVence: lerData(achar(o, /seguro/)) ?? "",
        };
      })
      .filter((k) => k.imovel && k.aluguel);
    if (!novos.length) return avisar("Não achei as colunas Imóvel e Aluguel na planilha", "erro");
    // contagem por dono define a taxa reduzida
    const dono = (k: Contrato) => semAcento(k.proprietario.nome);
    for (const k of novos) k.imoveisDoDono = Math.max(1, [...novos, ...dados.contratos].filter((x) => dono(x) && dono(x) === dono(k)).length);
    varios("contratos", novos);
    registrar("Locação", `importou ${novos.length} contratos`);
    avisar(`${novos.length} contratos importados. Confira cada um.`);
  };

  const exportar = () =>
    baixarArquivo(
      `locacao-${hoje()}.csv`,
      csv([
        [
          "Código",
          "Imóvel",
          "Endereço",
          "Bairro",
          "Proprietário",
          "Inquilino",
          "Aluguel",
          "Condomínio",
          "IPTU",
          "Vencimento",
          "Início",
          "Fim",
          "Índice",
          "Reajuste",
          "Garantia",
          "Seguro",
          "Situação",
          "Alertas",
          "Documentos pendentes",
        ],
        ...lista.map(({ k, al, cor, docs }) => [
          k.codigo,
          k.imovel,
          k.endereco,
          k.bairro,
          k.proprietario.nome,
          k.inquilino.nome,
          aluguelVigente(k, hoje()),
          k.condominio,
          k.iptuMensal,
          k.diaVencimento,
          br(k.inicio),
          br(k.fim),
          k.indice,
          br(proximoReajuste(k)),
          k.garantia,
          br(k.seguroVence),
          NOME_COR[cor],
          al.map((a) => a.texto).join("; "),
          docs.nomes.join("; "),
        ]),
      ]),
      "text/csv;charset=utf-8",
    );

  const avisoRascunho = useRascunho("contrato", atual, setEd, dados.contratos);
  return (
    <>
      <Cabecalho area="LOCAÇÃO CONTRATOS" titulo="Contratos de locação" texto="O semáforo junta pagamento, contas, documentos, seguro, garantia, reajuste e prazo.">
        <label className={estiloBotao()}>
          <Upload size={16} /> Importar planilha
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => importar(e.target.files?.[0])} />
        </label>
        <Botao onClick={exportar} icone={Download}>
          Exportar
        </Botao>
        <Botao tom="cheio" onClick={() => abrir(novo(), "dados")}>
          <Plus size={16} /> Novo contrato
        </Botao>
      </Cabecalho>
      <Abas
        atual={modo}
        onMuda={setModo}
        itens={[
          { id: "adm", nome: "Administração", n: linhas.length - nInter },
          { id: "inter", nome: "Intermediações", n: nInter },
        ]}
      />
      {modo === "inter" ? (
        <Numeros>
          <Numero valor={vivos.length} nome="Intermediações" nota="a Sarto fez a locação; o proprietário cuida do resto" />
          <Numero
            valor={brl(
              vivos.reduce((a, l) => a + (l.k.honorarios ?? 0), 0),
              false,
            )}
            nome="Honorários"
          />
          <Numero valor={vivos.filter((l) => l.docs.faltam > 0).length} nome="Com documento pendente" />
        </Numeros>
      ) : (
        <Numeros>
          <Numero
            valor={vivos.length}
            nome="Contratos ativos"
            nota={`${brl(
              vivos.reduce((a, l) => a + aluguelVigente(l.k, hoje()), 0),
              false,
            )} por mês`}
          />
          <Numero
            valor={brl(
              vivos.reduce((a, l) => a + valorTaxaAdm(comAluguelDeHoje(l.k), regras), 0),
              false,
            )}
            nome="Taxa de administração"
            nota="por mês, dos contratos ativos"
          />
          <Numero valor={vivos.filter((l) => l.cor === "vermelho").length} nome="Para resolver" />
          <Numero valor={vivos.filter((l) => l.al.some((a) => a.tipo === "reajuste")).length} nome="Reajuste em 45 dias" />
          <Numero valor={vivos.filter((l) => l.al.some((a) => a.tipo === "seguro" || a.tipo === "garantia" || a.tipo === "fim")).length} nome="Seguro, garantia ou fim" />
          <Numero valor={vivos.filter((l) => l.docs.faltam > 0).length} nome="Com documento pendente" />
          {caucoes > 0 && <Numero valor={brl(caucoes, false)} nome="Cauções a devolver" nota="dinheiro dos inquilinos, não é receita" />}
        </Numeros>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Busca valor={q} onMuda={setQ} placeholder="Imóvel, inquilino ou proprietário" />
        {modo === "adm" && (
          <Escolha
            rotulo="Semáforo"
            valor={f}
            onMuda={setF}
            opcoes={[
              { id: "", nome: "Todos" },
              { id: "vermelho", nome: "Para resolver" },
              { id: "amarelo", nome: "Atenção" },
              { id: "verde", nome: "Em dia" },
            ]}
          />
        )}
        <Escolha
          rotulo="Documentos"
          valor={fd}
          onMuda={setFd}
          opcoes={[
            { id: "", nome: "Todos" },
            { id: "faltando", nome: "Com documento pendente" },
            { id: "completos", nome: "Documentação completa" },
          ]}
        />
      </div>
      {lista.length === 0 ? (
        modo === "inter" ? (
          <Vazio
            acao={
              <Botao onClick={() => abrir(novo(), "dados")} icone={Plus}>
                Cadastrar intermediação
              </Botao>
            }
          >
            Nenhuma intermediação. Aqui ficam as locações em que a Sarto só fez o contrato e o proprietário cuida da cobrança e do imóvel.
          </Vazio>
        ) : (
          <Vazio
            acao={
              <Botao onClick={() => abrir(novo(), "dados")} icone={Plus}>
                Cadastrar contrato
              </Botao>
            }
          >
            Nenhum contrato aqui. Se a planilha da Verônica estiver em Excel, salve como CSV e importe.
          </Vazio>
        )
      ) : modo === "inter" ? (
        <Tabela className="md:min-w-[720px]">
          <thead>
            <tr>
              <th>Imóvel</th>
              <th>Inquilino</th>
              <th className="n">Aluguel</th>
              <th className="n">Honorários</th>
              <th>Vigência</th>
              <th>Documentos</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(({ k, docs }) => (
              <tr key={k.id} className="clica">
                <td>
                  <button type="button" className="min-h-11 text-left font-medium hover:underline" onClick={() => abrir(k)}>
                    {k.imovel}
                  </button>
                  <span className="block text-[13px] text-cinza">
                    {k.codigo}, {k.proprietario.nome}
                  </span>
                </td>
                <td>{k.inquilino.nome}</td>
                <td className="n">{brl(aluguelVigente(k, hoje()))}</td>
                <td className="n">{k.honorarios ? brl(k.honorarios) : "—"}</td>
                <td>
                  {br(k.inicio)} a {br(k.fim)}
                </td>
                <td>
                  <button type="button" className="min-h-11 text-left text-[13px] hover:underline" title={docs.nomes.join("\n")} onClick={() => abrir(k, "documentos")}>
                    {docs.faltam === 0 ? <Selo tom="ok">Completos</Selo> : `Faltam ${docs.faltam}`}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      ) : (
        <Tabela className="md:min-w-[1000px]">
          <thead>
            <tr>
              <th>Imóvel</th>
              <th>Inquilino</th>
              <th className="n">Aluguel</th>
              <th className="n">Taxa de adm.</th>
              <th>Checklist</th>
              <th>Documentos</th>
              <th>O que está fora do lugar</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(({ k, al, cor, docs }) => (
              <tr key={k.id} className="clica">
                <td>
                  <button type="button" className="text-left font-medium hover:underline" onClick={() => abrir(k)}>
                    {k.imovel}
                  </button>
                  <span className="block text-[13px] text-cinza">
                    {k.codigo}, {k.proprietario.nome}
                  </span>
                </td>
                <td>{k.inquilino.nome}</td>
                <td className="n">
                  {brl(aluguelVigente(k, hoje()))}
                  <span className="block text-[12px] text-cinza">
                    dia {k.diaVencimento}
                    {!!k.faixas?.length && ", escalonado"}
                  </span>
                </td>
                <td className="n">
                  <TaxaNaLinha k={k} regras={regras} editavel={editaContrato} />
                </td>
                <td>
                  <span className="flex gap-1" title={CHECK_CONTRATO.map((c) => `${c.curto}: ${k.checklist[c.id] ? "ok" : "falta"}`).join("\n")}>
                    {CHECK_CONTRATO.map((c) => (
                      <span key={c.id} className={cx("h-4 w-2.5 border border-carvao", k.checklist[c.id] && "bg-carvao")} />
                    ))}
                  </span>
                  <span className="mt-1 block text-[12px] text-cinza">
                    {CHECK_CONTRATO.filter((c) => k.checklist[c.id]).length} de {CHECK_CONTRATO.length}
                  </span>
                </td>
                <td>
                  <button type="button" className="min-h-11 text-left text-[13px] hover:underline" title={docs.nomes.join("\n")} onClick={() => abrir(k, "documentos")}>
                    {docs.faltam === 0 ? <Selo tom="ok">Completos</Selo> : `Faltam ${docs.faltam}`}
                    <span className="block text-[12px] text-cinza">
                      {docs.ok} de {docs.total} ok
                    </span>
                  </button>
                </td>
                <td className="max-w-[300px]">
                  {al.slice(0, 2).map((a) => (
                    <span key={a.texto} className="block text-[13px]">
                      {a.texto}
                    </span>
                  ))}
                  {al.length > 2 && <span className="text-[12px] text-cinza">e mais {al.length - 2}</span>}
                </td>
                <td>
                  <Selo tom={COR[cor]}>{NOME_COR[cor]}</Selo>
                  {k.status !== "ativo" && <span className="mt-1 block text-[12px] text-cinza">{k.status === "encerrando" ? "em saída" : "encerrado"}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}

      <Gaveta
        larga
        aberta={!!atual && (!!aberto || !!ed)}
        titulo={atual?.imovel || "Novo contrato"}
        sub={atual && [atual.codigo, atual.inquilino.nome].filter(Boolean).join(", ")}
        onFecha={fechar}
        rodape={
          atual && (
            <>
              {existe && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              {existe && (
                <Link className={estiloBotao()} href={`/minutas?contrato=${atual.id}`}>
                  <FileText size={16} /> Gerar minuta
                </Link>
              )}
              <Botao
                tom="cheio"
                disabled={faltam.length > 0}
                title={faltam.length ? `Falta: ${faltam.join(", ")}` : undefined}
                onClick={() => {
                  salvar("contratos", atual);
                  avisar("Contrato salvo");
                  fechar();
                }}
              >
                Salvar contrato
              </Botao>
            </>
          )
        }
      >
        {avisoRascunho && <div className="mb-5">{avisoRascunho}</div>}
        {atual && (
          <>
            <Abas
              atual={aba}
              onMuda={setAba}
              itens={
                intermediacao(atual)
                  ? [
                      { id: "visao", nome: "Visão geral" },
                      { id: "documentos", nome: "Documentos" },
                      { id: "dossie", nome: "Dossiê" },
                      { id: "dados", nome: "Dados do contrato" },
                    ]
                  : [
                      { id: "visao", nome: "Visão geral" },
                      { id: "documentos", nome: "Documentos" },
                      { id: "dossie", nome: "Dossiê" },
                      { id: "contas", nome: "Contas do imóvel" },
                      { id: "dados", nome: "Dados do contrato" },
                      { id: "saida", nome: "Saída" },
                    ]
              }
            />
            {aba === "visao" && intermediacao(atual) && (
              <div className="space-y-6">
                <Nota>
                  Intermediação: a Sarto fez a locação. Cobrança, repasse e manutenção ficam com o proprietário, então este contrato não entra no semáforo, nas cobranças nem nos
                  relatórios da administração.
                </Nota>
                <div className="grid gap-6 sm:grid-cols-2">
                  <ListaInfo
                    itens={[
                      ["Aluguel", textoAluguel(atual)],
                      ["Honorários", atual.honorarios ? brl(atual.honorarios) : "a preencher em Dados"],
                      ["Vigência", `${br(atual.inicio)} a ${br(atual.fim)}`],
                      ["Garantia", [tipoGarantia(atual) && NOMES_GARANTIA[tipoGarantia(atual) as keyof typeof NOMES_GARANTIA], atual.garantia].filter(Boolean).join(", ")],
                    ]}
                  />
                  <ListaInfo
                    itens={[
                      ["Inquilino", atual.inquilino.nome],
                      ["Contato", mascaraTel(atual.inquilino.tel)],
                      ["Proprietário", atual.proprietario.nome],
                      ["Contato", telsDe(atual.proprietario).map(mascaraTel).join(", ")],
                      ...(procuradorDe(atual.proprietario) ? [["Procurador", procuradorDe(atual.proprietario)?.nome] as [string, string]] : []),
                    ]}
                  />
                </div>
              </div>
            )}
            {aba === "visao" && !intermediacao(atual) && (
              <div className="space-y-7">
                {ver && ver.al.length > 0 && (
                  <ul className="space-y-1.5">
                    {ver.al.map((a) => (
                      <li key={a.texto} className="flex items-center gap-3">
                        <Selo tom={COR[a.cor]}>{a.cor === "vermelho" ? "Resolver" : "Atenção"}</Selo>
                        <span>{a.texto}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {ver && ver.al.length === 0 && <Nota tom="ok">Contrato em dia.</Nota>}
                {caucaoADevolver(atual) > 0 && (
                  <Nota>
                    Caução de {brl(caucaoADevolver(atual))}: é dinheiro do inquilino, guardado à parte, com o rendimento dele. Volta na saída, depois da vistoria, como o contrato
                    mandar. Não entra como receita.
                  </Nota>
                )}
                <div className="grid gap-6 sm:grid-cols-2">
                  <ListaInfo
                    itens={[
                      ["Aluguel", textoAluguel(atual)],
                      [
                        "Taxa da Sarto",
                        `${num(taxaAdm({ ...atual, aluguel: aluguelVigente(atual, hoje()) }, regras))}% = ${brl((aluguelVigente(atual, hoje()) * taxaAdm({ ...atual, aluguel: aluguelVigente(atual, hoje()) }, regras)) / 100)}`,
                      ],
                      ["Vencimento", `dia ${atual.diaVencimento}, ${atual.pagamento === "antecipado" ? "antecipado" : "vencido"}`],
                      [
                        "Repasse",
                        atual.repasseModo === "dias_uteis" ? `${atual.repasseDiasUteis || regras.repasseDiasUteis} dias úteis após o pagamento` : `dia ${atual.diaRepasse}`,
                      ],
                      ["Vigência", `${br(atual.inicio)} a ${br(atual.fim)}`],
                      [
                        "Garantia",
                        [
                          tipoGarantia(atual) && NOMES_GARANTIA[tipoGarantia(atual) as keyof typeof NOMES_GARANTIA],
                          atual.garantiaValor ? brl(atual.garantiaValor) : "",
                          atual.garantia,
                        ]
                          .filter(Boolean)
                          .join(", "),
                      ],
                      ["Seguro", br(atual.seguroVence)],
                      [
                        "Administração",
                        admIndeterminada(atual)
                          ? `prazo indeterminado${atual.adm?.inicio ? `, desde ${br(atual.adm.inicio)}` : ""}`
                          : fimAdministracao(atual, regras)
                            ? `${atual.adm?.renovaAuto === false ? "vence" : "renova"} em ${br(fimAdministracao(atual, regras))}`
                            : "sem data: preencha em Dados",
                      ],
                    ]}
                  />
                  <ListaInfo
                    itens={[
                      ["Inquilino", atual.inquilino.nome],
                      ["Contato", mascaraTel(atual.inquilino.tel)],
                      ["Documento", mascaraDoc(atual.inquilino.doc)],
                      ["Proprietário", atual.proprietario.nome],
                      ["Contato", telsDe(atual.proprietario).map(mascaraTel).join(", ")],
                      ...(procuradorDe(atual.proprietario) ? [["Procurador", procuradorDe(atual.proprietario)?.nome] as [string, string]] : []),
                      ["Pix", pixDe(atual.proprietario).join(", ")],
                    ]}
                  />
                </div>
                <div>
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide">Checklist do contrato</h3>
                  <div className="my-2">
                    <Fita parte={CHECK_CONTRATO.filter((c) => atual.checklist[c.id]).length} total={CHECK_CONTRATO.length} />
                  </div>
                  <Itens
                    itens={CHECK_CONTRATO}
                    check={atual.checklist}
                    auto={
                      chavesTravadasNoContrato(atual.checklist)
                        ? { chaves: { texto: "Travado: a entrega das chaves exige o contrato assinado e a vistoria de entrada assinada." } }
                        : undefined
                    }
                    onMuda={(checklist) => {
                      const n = { ...atual, checklist };
                      setEd(n);
                      if (existe) salvar("contratos", n);
                    }}
                    pasta="contrato"
                    anexos={atual.anexos}
                    onAnexos={(anexos, checklist) => {
                      const n = { ...atual, anexos, checklist };
                      setEd(n);
                      if (existe) salvar("contratos", n);
                    }}
                  />
                </div>
                {existe && atual.status === "ativo" && (
                  <Renovar
                    k={atual}
                    r={regras}
                    onRenovar={(n) => {
                      salvar("contratos", n);
                      setEd(n);
                      registrar("Locação", `renovou ${atual.imovel} até ${br(n.fim)}`);
                      avisar("Renovação registrada. Anexe o termo assinado em Documentos.");
                    }}
                  />
                )}
                {existe && (
                  <Reajuste
                    k={atual}
                    onAplicar={(aluguel, ultimoReajuste) => {
                      const n = { ...comNovoAluguel(atual, aluguel, ultimoReajuste), ultimoReajuste };
                      salvar("contratos", n);
                      setEd(n);
                      registrar("Locação", `reajustou ${atual.imovel} de ${brl(aluguelVigente(atual, ultimoReajuste))} para ${brl(aluguel)}`);
                      avisar("Reajuste aplicado. Vale para as próximas cobranças.");
                    }}
                  />
                )}
                <div>
                  <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Últimas cobranças</h3>
                  <ul className="divide-y divide-linha">
                    {dados.cobrancas
                      .filter((c) => c.contratoId === atual.id)
                      .sort((a, b) => b.comp.localeCompare(a.comp))
                      .slice(0, 6)
                      .map((c) => {
                        const s = situacao(c);
                        return (
                          <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                            <span>{brComp(c.comp)}</span>
                            <span className="tabular-nums">{brl(c.aluguel + c.encargos + c.extra)}</span>
                            <Selo tom={s === "paga" ? "ok" : s === "atrasada" ? "erro" : "neutro"}>
                              {s === "paga" ? `Paga em ${br(c.pagoEm)}` : s === "atrasada" ? "Em atraso" : `Vence ${br(c.vencimento)}`}
                            </Selo>
                          </li>
                        );
                      })}
                  </ul>
                </div>
                {existe && <FinanceiroLigado por="contratoId" id={atual.id} />}
              </div>
            )}
            {aba === "documentos" &&
              (existe ? (
                <ChecklistDocumentos
                  partes={{ ...atual, contratoId: atual.id }}
                  onDispensar={(docsDispensados) => {
                    const n = { ...atual, docsDispensados };
                    setEd(n);
                    salvar("contratos", n);
                  }}
                />
              ) : (
                <Nota>Salve o contrato antes de anexar os documentos.</Nota>
              ))}
            {aba === "dossie" && existe && (
              <div className="mb-5">
                <CertidoesSoltas partes={{ ...atual, contratoId: atual.id }} />
              </div>
            )}
            {aba === "dossie" && (
              <AbaDossie
                ds={dossieDe(dados.dossies, atual.id)}
                podeAbrir={existe && !!atual.inquilino.nome}
                aviso={!existe ? "Salve o contrato antes de abrir o dossiê." : "Preencha o nome do inquilino para abrir o dossiê."}
                onAbrir={() => {
                  const partes = [parteDoNegocio("Inquilino", atual.inquilino, novoId())];
                  if (atual.fiador?.nome) partes.push(parteDoNegocio("Fiador", atual.fiador, novoId()));
                  salvar("dossies", montarDossie({ titulo: tituloDoDossie(atual), origem: "locacao", origemId: atual.id, partes }, novoId));
                  registrar("Jurídico", `abriu o dossiê do contrato ${atual.codigo}`);
                }}
                onLigar={(d) => {
                  salvar("dossies", { ...d, origem: "locacao", origemId: atual.id });
                  avisar("Dossiê ligado a este contrato");
                }}
              />
            )}
            {aba === "contas" && (existe ? <Contas k={atual} onContrato={(p) => setEd({ ...atual, ...p })} /> : <Nota>Salve o contrato antes de controlar as contas.</Nota>)}
            {aba === "dados" && (
              <div className="space-y-6">
                <Formulario
                  grupos={GRUPOS}
                  valor={atual}
                  onMuda={setEd}
                  indice
                  depois={{ iptuMensal: <AluguelEscalonado key={atual.id} k={atual} onMuda={(m) => setEd({ ...atual, ...m })} /> }}
                />
                {!intermediacao(atual) && <CondicoesEspeciais k={atual} onMuda={(m) => setEd({ ...atual, ...m })} />}
              </div>
            )}
            {aba === "saida" && (
              <div className="space-y-4">
                {atual.status === "ativo" && (
                  <Nota>
                    O checklist começa quando o inquilino avisa que vai sair.{" "}
                    <button type="button" className="underline" onClick={() => setEd({ ...atual, status: "encerrando" })}>
                      Iniciar saída
                    </button>
                  </Nota>
                )}
                {atual.status !== "ativo" && (
                  <>
                    <Fita parte={CHECK_SAIDA.filter((c) => atual.saida[c.id]).length} total={CHECK_SAIDA.length} rotulo="Saída" />
                    <Itens
                      itens={CHECK_SAIDA}
                      check={atual.saida}
                      onMuda={(saida) => setEd({ ...atual, saida })}
                      pasta="contrato"
                      anexos={atual.anexosSaida}
                      onAnexos={(anexosSaida, saida) => {
                        const n = { ...atual, anexosSaida, saida };
                        setEd(n);
                        if (existe) salvar("contratos", n);
                      }}
                    />
                    {existe && <Rescisoria k={atual} />}
                    <Botao
                      tom="cheio"
                      disabled={!CHECK_SAIDA.every((c) => atual.saida[c.id]) || !pode(perfil, "reajuste")}
                      onClick={() => {
                        salvar("contratos", { ...atual, status: "encerrado" });
                        registrar("Locação", `encerrou o contrato de ${atual.imovel}`);
                        avisar("Contrato encerrado");
                        fechar();
                      }}
                    >
                      Encerrar contrato
                    </Botao>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir este contrato?"
        texto="Cobranças, repasses e contas do imóvel também saem. Para contrato que terminou, use Saída: o histórico conta para o informe e a DIMOB."
        sim="Excluir contrato"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (atual) {
            for (const c of dados.cobrancas.filter((x) => x.contratoId === atual.id)) remover("cobrancas", c.id);
            for (const c of dados.repasses.filter((x) => x.contratoId === atual.id)) remover("repasses", c.id);
            for (const c of dados.contasInquilino.filter((x) => x.contratoId === atual.id)) {
              for (const d of Object.values(c.detalhes ?? {})) apagarAnexos({ boleto: d.boleto, comprovante: d.comprovante });
              remover("contasInquilino", c.id);
            }
            apagarAnexos(atual.anexos, atual.anexosSaida);
            remover("contratos", atual.id);
          }
          setApaga(false);
          fechar();
        }}
      />
    </>
  );
}
