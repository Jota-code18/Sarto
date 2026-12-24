"use client";
import { useRascunho } from "@/componentes/rascunho";
import { Download, Forward, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { EnvioClickSign } from "@/componentes/assinatura";
import { AbaDossie } from "@/componentes/dossie";
import { AluguelEscalonado, CondicoesEspeciais } from "@/componentes/condicoes";
import { FimDoContrato, Pareceres, PastaDrive } from "@/componentes/contrato";
import { CertidoesSoltas } from "@/componentes/certidoesSoltas";
import { ChecklistDocumentos } from "@/componentes/documentos";
import { ContasPagamento } from "@/componentes/contasPagamento";
import { Coproprietarios, OutrosFiadores, OutrosInquilinos, QuemMaisAluga } from "@/componentes/partesDoContrato";
import { CAMPO_TEM_PROCURADOR, CAMPOS_PARTE, camposMatricula, camposMobilia, FINALIDADES, Formulario, GRUPO_PROCURADOR, type GrupoDef, PRAZOS_ADM } from "@/componentes/formulario";
import { Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { useBusca } from "@/componentes/busca";
import { Abas, autoCertidoes, Botao, Busca, Cabecalho, Confirmar, Copiar, Fita, Gaveta, type ItemAuto, Itens, Nota, Selo, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { aluguelNoFim, aluguelVigente, type Condicoes, condicoesDe } from "@/lib/condicoes";
import { comAssinaturas } from "@/lib/assinaturas";
import { cobrarCertidoes, comCertidoes, montarDossie } from "@/lib/certidoes";
import { CODIGO } from "@/lib/encargos";
import {
  atraso,
  COLUNA_ASSINATURA,
  chavesLiberadas,
  checklistDoCard,
  checklistDoContrato,
  darParecer,
  driveValido,
  encerraContrato,
  abreContrato,
  etapasDa,
  faltaParaContrato,
  ITENS_AUTOMATICOS,
  minutaAprovada,
  NOMES_OPERACAO,
  parecerAtual,
  pedidoDeDocumentos,
  podeFinalizar,
  textoFicha,
} from "@/lib/contratacao";
import { baixarArquivo, brl, novoId } from "@/lib/formato";
import { docxDeTexto } from "@/lib/docx";
import { agora, br, brHora, hoje, maisMeses } from "@/lib/datas";
import { dossieDe, partesDoDossie } from "@/lib/dossieLocacao";
import { fiadoresDe, outrosFiadoresDe } from "@/lib/partes";
import { faltaEscolher, levarParaContrato, paraPedir, type Partes, resumoDocumentos, situacaoDocumentos } from "@/lib/documentos";
import { mobiliaDe, NOMES_GARANTIA, renovar } from "@/lib/locacao";
import { colunaDoCard } from "@/lib/quadro";
import { quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { ContratacaoLocacao, Contrato, Feito, Operacao } from "@/lib/tipos";
import { completarComJetimob, type ImovelJetimob, imovelPorCodigo } from "@/lib/jetimob";
import { bate, daPessoa, dosOutros } from "@/lib/busca";
import { comContas, contasDe } from "@/lib/contasPagamento";
import { faltaNosDonos } from "@/lib/donos";

const GARANTIAS = Object.entries(NOMES_GARANTIA).map(([id, nome]) => ({ id, nome }));
const nova = (v: Record<string, unknown>) => abreContrato(v.operacao as Operacao | undefined);
const GRUPOS: GrupoDef[] = [
  {
    grupo: "Locação",
    descricao: "O imóvel e o aluguel combinados na proposta.",
    campos: [
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true },
      { k: "codigo", nome: "Código no JetImob", col: 2 },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "ficha.inscricaoMunicipal", nome: CODIGO.iptu.nome, col: 2, se: nova, dica: `Fica ${CODIGO.iptu.onde}` },
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2, obrigatorio: true },
      ...camposMatricula("ficha.", nova),
    ],
  },
  { grupo: "Inquilino", descricao: "Quem vai alugar. CPF ou CNPJ vai para o contrato e para a DIMOB.", campos: CAMPOS_PARTE("inquilino") },
  {
    grupo: "Proprietário",
    descricao: "Dono do imóvel, que recebe o aluguel. Se mora fora ou outra pessoa assina por ele, marque o procurador.",
    campos: [...CAMPOS_PARTE("proprietario"), CAMPO_TEM_PROCURADOR],
  },
  GRUPO_PROCURADOR,
];

/** O contrato que o card vai virar, para o cronograma do aluguel e as condições especiais */
const condicoesDoCard = (c: ContratacaoLocacao) => ({
  ...c.ficha,
  inicio: c.ficha?.inicio ?? "",
  fim: c.ficha?.inicio ? maisMeses(c.ficha.inicio, c.ficha.meses || 30) : "",
  pagamento: c.ficha?.pagamento ?? "vencido",
  aluguel: c.aluguel,
  indice: c.ficha?.indice ?? "IPCA",
});

/** Ficha-resumo: o que o jurídico precisa para redigir. Nada é obrigatório; o vazio sai como "a combinar". */
const comGarantia =
  (...t: string[]) =>
  (v: Record<string, unknown>) =>
    t.includes(String((v.ficha as { garantiaTipo?: string } | undefined)?.garantiaTipo ?? ""));
const FICHA: GrupoDef[] = [
  {
    grupo: "Mudança no contrato",
    descricao: "O que muda no contrato que já existe.",
    campos: [
      { k: "ficha.novoFim", nome: "Novo fim", tipo: "data", col: 3, se: (v) => v.operacao === "renovacao" },
      { k: "ficha.novoAluguel", nome: "Novo aluguel", tipo: "dinheiro", col: 3, se: (v) => v.operacao === "renovacao" },
      { k: "ficha.saidaEm", nome: "Data de saída", tipo: "data", col: 3, se: (v) => encerraContrato(v.operacao as Operacao) },
      { k: "ficha.honorarios", nome: "Honorários da intermediação", tipo: "dinheiro", col: 3, se: (v) => v.operacao === "intermediacao" },
    ],
  },
  {
    grupo: "Valores e prazo",
    descricao: "Condições que vão para o contrato. Campo vazio sai como “a combinar” na ficha do jurídico.",
    campos: [
      {
        k: "ficha.finalidade",
        nome: "Finalidade",
        tipo: "opcoes",
        col: 2,
        opcoes: FINALIDADES,
        se: nova,
      },
      { k: "ficha.inicio", nome: "Início", tipo: "data", col: 2, se: nova },
      { k: "ficha.meses", nome: "Prazo (meses)", tipo: "numero", col: 2, se: nova },
      { k: "ficha.diaVencimento", nome: "Dia do vencimento", tipo: "numero", col: 2, se: nova },
      {
        k: "ficha.pagamento",
        nome: "Pagamento",
        tipo: "opcoes",
        col: 4,
        opcoes: [
          { id: "vencido", nome: "Vencido: paga o mês usado" },
          { id: "antecipado", nome: "Antecipado: 1º aluguel na assinatura" },
        ],
        se: nova,
      },
      { k: "ficha.indice", nome: "Índice de reajuste", tipo: "opcoes", col: 2, opcoes: ["IPCA", "IGP-M", "INPC"], se: nova },
      { k: "ficha.condominio", nome: "Condomínio", tipo: "dinheiro", col: 2, se: nova },
      { k: "ficha.iptuMensal", nome: "IPTU por mês", tipo: "dinheiro", col: 2, se: nova },
      { k: "ficha.cep", nome: "CEP do imóvel", col: 2, se: nova, dica: "Vai para a DIMOB" },
      {
        k: "ficha.admPrazo",
        nome: "Prazo da administração",
        tipo: "opcoes",
        col: 4,
        opcoes: PRAZOS_ADM,
        se: (v) => v.operacao !== "intermediacao" && nova(v),
        dica: "Do contrato entre a Sarto e o proprietário",
      },
      {
        k: "ficha.semDimob",
        nome: "Fora da DIMOB",
        tipo: "sim",
        col: 4,
        se: (v) => v.operacao !== "intermediacao" && nova(v),
        dica: "Marque só se a Sarto não vai receber os aluguéis",
      },
      {
        k: "ficha.encargos",
        nome: "Condomínio e IPTU",
        tipo: "opcoes",
        col: 2,
        opcoes: [
          { id: "separados", nome: "O inquilino paga direto" },
          { id: "no_boleto", nome: "Somados no boleto" },
          { id: "inclusos", nome: "Inclusos no aluguel" },
        ],
        se: nova,
      },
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
    grupo: "Uso do imóvel",
    descricao: "Quem vai usar o imóvel e como.",
    campos: [
      // texto do card antigo; o novo lista cada ocupante junto do inquilino
      { k: "ficha.ocupantes", nome: "Ocupantes (texto antigo)", col: 3, se: (v) => nova(v) && !!(v.ficha as { ocupantes?: string } | undefined)?.ocupantes },
      { k: "ficha.animais", nome: "Animais", col: 3, se: nova },
      ...camposMobilia("ficha.", nova),
    ],
  },
  {
    grupo: "Saída e cláusulas",
    descricao: "Aviso prévio, multa por sair antes e o que mais o jurídico precisa saber.",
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
      { k: "ficha.clausulas", nome: "Cláusulas especiais", tipo: "area", col: 6, linhas: 3 },
      { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 },
    ],
  },
];
/** A documentação das partes e do imóvel, sem o que só existe depois da assinatura */
const ANTES_DA_ASSINATURA = new Set(["proprietario", "coproprietario", "inquilino", "outro_inquilino", "ocupante", "fiador", "outro_fiador", "imovel"]);
/** Renovação, aditivo e saída: quem assina é quem está no contrato. Na saída a garantia já não muda */
const partesDaMudanca = (c: ContratacaoLocacao, k: Contrato): Partial<ContratacaoLocacao> => ({
  proprietario: k.proprietario,
  coproprietarios: k.coproprietarios,
  inquilino: k.inquilino,
  outrosInquilinos: k.outrosInquilinos,
  ...(fiadoresDe(k).length && !encerraContrato(c.operacao) ? { ficha: { ...c.ficha, garantiaTipo: "fiador" as const, fiador: k.fiador, outrosFiadores: k.outrosFiadores } } : {}),
});
const vazia = { nome: "", doc: "", tel: "", email: "" };
const novo = (coluna: string): ContratacaoLocacao => ({
  id: novoId(),
  imovel: "",
  bairro: "",
  codigo: "",
  proprietario: vazia,
  inquilino: vazia,
  aluguel: 0,
  garantia: "",
  coluna,
  entrouEm: agora(),
  checklist: {},
  drive: "",
  pareceres: [],
  obs: "",
  criadoEm: hoje(),
});

/** Funil de contrato de locação: da proposta fechada à entrega das chaves */
export default function FunilContrato() {
  const { dados, regras } = useSarto();
  const { salvar, remover, avisar, registrar, feito, varios } = acao();
  const pc = useParam("c");
  const pAba = useParam("aba");
  const [aba, setAba] = useState<"proposta" | "dossie">(pAba === "dossie" ? "dossie" : "proposta");
  const colunas = useColunas("contratoLocacao");
  const cards = dados.contratacoes.map((c) => ({ ...novo(""), ...c }));
  const [ed, setEd] = useState<ContratacaoLocacao | null>(() => cards.find((c) => c.id === pc) ?? null);
  const [buscando, setBuscando] = useState(false);
  /** O imóvel pelo código, na lista do JetImob que a rota do servidor lê (a chave fica lá) */
  const buscarNoJetimob = async (c: ContratacaoLocacao) => {
    setBuscando(true);
    try {
      const r = await fetch("/api/jetimob", { cache: "no-store" });
      const j = (await r.json().catch(() => ({}))) as { imoveis?: ImovelJetimob[]; erro?: string };
      if (!r.ok || !j.imoveis) return avisar(j.erro ?? "Não consegui ler o JetImob", "erro");
      const i = imovelPorCodigo(j.imoveis, c.codigo);
      if (!i) return avisar(`O código ${c.codigo} não está no JetImob`, "erro");
      setEd((atual) => (atual && atual.id === c.id ? completarComJetimob(atual, i) : atual));
      avisar(`Imóvel ${i.codigo} trazido do JetImob`);
    } finally {
      setBuscando(false);
    }
  };
  const [apaga, setApaga] = useState(false);
  const [q, setQ] = useBusca("/locacao/contratacao");
  const vistos = cards.filter((c) =>
    bate(
      q,
      c.imovel,
      c.codigo,
      c.bairro,
      c.garantia,
      c.obs,
      c.ficha?.inscricaoMunicipal,
      c.ficha?.matricula,
      ...daPessoa(c.proprietario),
      ...daPessoa(c.inquilino),
      ...dosOutros({ ...c.ficha, ...c, ocupantes: c.ocupantes }),
    ),
  );
  const existe = !!ed && dados.contratacoes.some((c) => c.id === ed.id);
  const nomeColuna = (id: string) => colunas.find((c) => c.id === colunaDoCard(colunas, id))?.nome ?? "";

  // consultas e certidões do inquilino ficam no dossiê ligado ao card
  const doss = ed ? dossieDe(dados.dossies, ed.id) : undefined;
  // as certidões são cobradas pelo dossiê, não por um clique
  const cert = cobrarCertidoes(doss);
  const partes: Partes | null = ed
    ? {
        contratacaoId: ed.id,
        imovel: ed.imovel,
        proprietario: ed.proprietario,
        coproprietarios: ed.coproprietarios,
        inquilino: ed.inquilino,
        outrosInquilinos: ed.outrosInquilinos,
        ocupantes: ed.ocupantes,
        fiador: ed.ficha?.fiador,
        outrosFiadores: ed.ficha?.outrosFiadores,
        garantia: ed.garantia,
        garantiaTipo: ed.ficha?.garantiaTipo,
        mobilia: mobiliaDe(ed.ficha ?? {}),
        // intermediação: sem contrato de administração, procuração nem Pix do repasse
        ...(ed.operacao === "intermediacao" ? { modalidade: "intermediacao" as const } : {}),
        docsDispensados: ed.docsDispensados,
        docsSelecao: ed.docsSelecao,
      }
    : null;
  // com a escolha feita, o pedido ao cliente leva só o que ela diz e ainda falta
  const pedidos =
    partes && ed?.docsSelecao?.feita
      ? { inquilino: paraPedir("inquilino", partes, dados.documentos), proprietario: paraPedir("proprietario", partes, dados.documentos) }
      : undefined;
  const secaoDocs = useRef<HTMLElement>(null);
  const irAosDocs = () => {
    secaoDocs.current?.focus({ preventScroll: true });
    secaoDocs.current?.scrollIntoView({ block: "start" });
  };
  // documentos das partes e do imóvel completos no painel: a etapa do Drive se marca sozinha
  const docsAntes = partes ? situacaoDocumentos(partes, dados.documentos).filter((x) => ANTES_DA_ASSINATURA.has(x.item.dono)) : [];
  const docsOk: Feito | undefined =
    partes && resumoDocumentos(docsAntes).faltam === 0
      ? docsAntes
          .flatMap((x) => (x.doc ? [x.doc.arquivo] : []))
          .sort((a, b) => b.em.localeCompare(a.em))
          .map((a) => ({ por: a.por, em: a.em }))[0]
      : undefined;
  // o que o ClickSign já fez (enviado, assinado, vistoria assinada) entra no checklist sozinho
  const { check, doClicksign } = ed
    ? comAssinaturas(
        comCertidoes(checklistDoCard(ed, docsOk), "certidoes", cert),
        dados.assinaturas.filter((a) => a.contratacaoId === ed.id),
      )
    : { check: {}, doClicksign: [] as string[] };
  const falta = ed ? faltaParaContrato(ed, check) : [];
  const op = ed?.operacao ?? "nova";
  const etapas = etapasDa(op);
  const alvo = ed?.contratoId ? dados.contratos.find((k) => k.id === ed.contratoId) : undefined;
  const fim = ed ? podeFinalizar(colunas, colunaDoCard(colunas, ed.coluna), falta) : { mostra: false, pode: false };
  const parecer = ed ? parecerAtual(ed) : undefined;
  const total = etapas.reduce((a, e) => a + e.itens.length, 0);
  const feitos = etapas.reduce((a, e) => a + e.itens.filter((i) => check[i.id]).length, 0);

  const auto: Record<string, ItemAuto> = ed
    ? {
        drive: {
          texto: docsOk
            ? "Documentos completos no painel"
            : driveValido(ed.drive)
              ? "Pasta do Drive ligada ao card"
              : `Faltam ${resumoDocumentos(docsAntes).faltam} documentos em Documentos, abaixo`,
          regra: "O painel marca este item quando os documentos das partes e do imóvel estão completos aqui (ou o card tem o link de uma pasta do Drive).",
        },
        parecer: {
          texto: parecer ? (parecer.aceita ? `Aceita por ${parecer.por}` : `Recusada por ${parecer.por}`) : "Parecer do jurídico pendente",
          regra: `O jurídico (${quemPode("parecer")}) aceita ou recusa a documentação no card.`,
        },
        certidoes: autoCertidoes(cert),
        ...Object.fromEntries(
          doClicksign.map((id) => [
            id,
            { texto: `Marcado pelo ClickSign em ${brHora(check[id]?.em ?? "")}`, regra: "O painel marca quando o envelope sai e quando todos assinam." },
          ]),
        ),
        ...(chavesLiberadas(check) ? {} : { chaves: { texto: "Travado: as chaves só saem com o contrato assinado e a vistoria assinada por todos." } }),
      }
    : {};

  const mudarCondicoes = (m: Condicoes) => ed && setEd({ ...ed, ficha: { ...ed.ficha, ...m } });
  const gravar = (c: ContratacaoLocacao) => {
    salvar("contratacoes", c);
    setEd(c);
  };
  const mover = (c: ContratacaoLocacao, coluna: string) => {
    const n = { ...c, coluna, entrouEm: agora() };
    salvar("contratacoes", n);
    if (ed?.id === c.id) setEd({ ...ed, coluna, entrouEm: n.entrouEm });
    registrar("Locação", `${c.imovel} foi para ${nomeColuna(coluna).toLowerCase()}`);
  };
  /** desfazer a mudança de coluna: o card volta inteiro, com a data em que tinha entrado na coluna */
  const voltar = (c: ContratacaoLocacao) => {
    salvar("contratacoes", c);
    if (ed?.id === c.id) setEd({ ...ed, coluna: c.coluna, entrouEm: c.entrouEm });
    registrar("Locação", `desfez: ${c.imovel} voltou para ${nomeColuna(c.coluna).toLowerCase()}`);
  };

  const parecerDo = (aceita: boolean, obs: string) => {
    if (!ed) return false;
    const n = darParecer(ed, aceita, obs, feito());
    if (!n) {
      avisar("Para recusar, escreva o que precisa ser feito.", "erro");
      return false;
    }
    gravar(n);
    registrar("Jurídico", `${aceita ? "aceitou" : "recusou"} a documentação de ${ed.imovel}${aceita ? "" : `: ${n.pareceres[n.pareceres.length - 1].obs}`}`);
    avisar(aceita ? "Documentação aceita" : "Documentação recusada. O card mostra o que precisa ser feito.");
    return true;
  };

  const ligarDrive = (drive: string) => {
    if (ed) gravar({ ...ed, drive, driveEm: feito() });
  };

  /** Finaliza o card: locação nova vira contrato; renovação, aditivo, distrato e cancelamento mudam o contrato que já existe */
  const ativar = () => {
    if (!ed || !fim.pode) return;
    const quem = feito();
    if (!abreContrato(op)) {
      if (!alvo) return avisar("O contrato escolhido não existe mais", "erro");
      const n =
        op === "renovacao" && ed.ficha?.novoFim
          ? renovar(alvo, ed.ficha.novoFim, ed.ficha.novoAluguel || aluguelNoFim(alvo), quem)
          : encerraContrato(op)
            ? { ...alvo, status: "encerrando" as const, saida: { ...alvo.saida, aviso: alvo.saida.aviso ?? quem } }
            : alvo;
      const nota = `${NOMES_OPERACAO[op]} assinado em ${br(hoje())}${encerraContrato(op) && ed.ficha?.saidaEm ? `, saída em ${br(ed.ficha.saidaEm)}` : ""}`;
      salvar("contratos", { ...n, obs: [n.obs, nota, ed.ficha?.clausulas].filter(Boolean).join("\n") });
      varios("documentos", levarParaContrato(dados.documentos, ed.id, alvo.id));
      if (doss) salvar("dossies", { ...doss, origemId: alvo.id });
      remover("contratacoes", ed.id);
      registrar("Locação", `${NOMES_OPERACAO[op].toLowerCase()} de ${alvo.imovel} assinado`);
      avisar(encerraContrato(op) ? "Contrato em saída. O checklist de saída e a multa rescisória estão na aba Saída." : `${NOMES_OPERACAO[op]} aplicado ao contrato.`);
      return setEd(null);
    }
    const id = novoId();
    const fx = ed.ficha ?? {};
    const inicio = fx.inicio || hoje();
    salvar("contratos", {
      id,
      codigo: ed.codigo || `L${String(dados.contratos.length + 1).padStart(3, "0")}`,
      imovel: ed.imovel,
      endereco: ed.imovel,
      bairro: ed.bairro,
      proprietario: ed.proprietario,
      ...(ed.coproprietarios?.length ? { coproprietarios: ed.coproprietarios } : {}),
      ...(fx.matricula?.trim() ? { matricula: fx.matricula.trim() } : {}),
      ...(fx.cartorio?.trim() ? { cartorio: fx.cartorio.trim() } : {}),
      ...(fx.finalidade ? { finalidade: fx.finalidade } : {}),
      inquilino: ed.inquilino,
      ...(ed.outrosInquilinos?.length ? { outrosInquilinos: ed.outrosInquilinos } : {}),
      ...(ed.ocupantes?.length ? { ocupantes: ed.ocupantes } : {}),
      aluguel: ed.aluguel,
      condominio: fx.condominio ?? 0,
      iptuMensal: fx.iptuMensal ?? 0,
      encargosNoBoleto: fx.encargos === "no_boleto",
      encargos: fx.encargos ?? "separados",
      pagamento: fx.pagamento ?? "vencido",
      diaVencimento: fx.diaVencimento || 10,
      diaRepasse: 15,
      repasseModo: "dias_uteis",
      inicio,
      fim: maisMeses(inicio, fx.meses || 30),
      indice: fx.indice ?? "IPCA",
      ultimoReajuste: inicio,
      garantia: ed.garantia,
      garantiaTipo: fx.garantiaTipo,
      garantiaValor: fx.garantiaValor,
      garantiaEmpresa: fx.garantiaEmpresa,
      fiador: fx.fiador,
      ...(outrosFiadoresDe(fx).length ? { outrosFiadores: outrosFiadoresDe(fx) } : {}),
      garantiaVence: "",
      seguroVence: maisMeses(inicio, 12),
      imoveisDoDono: 1 + dados.contratos.filter((c) => c.proprietario.nome === ed.proprietario.nome).length,
      multaPct: regras.multaPadrao,
      jurosMes: regras.jurosPadrao,
      rescisoriaModo: fx.rescisoriaModo ?? "pct_restante",
      rescisoriaValor: fx.rescisoriaValor,
      // contrato atípico: carência, faixas, reajuste adiado, aviso prévio e multa sem aviso vêm da ficha
      ...condicoesDe(fx),
      mobilia: mobiliaDe(fx),
      moveis: fx.moveis,
      // intermediação: a Sarto só fez a locação; sem administração, cobrança nem repasse
      ...(op === "intermediacao"
        ? { modalidade: "intermediacao" as const, honorarios: fx.honorarios ?? 0 }
        : { adm: { renovaAuto: true, prazo: fx.admPrazo ?? ("determinado" as const) } }),
      // DIMOB: entra a locação que a Sarto administra, salvo se a ficha disse que não
      dimob: op !== "intermediacao" && !fx.semDimob,
      ...(fx.cep ? { cep: fx.cep } : {}),
      ...(fx.inscricaoMunicipal?.trim() ? { codigos: { iptu: fx.inscricaoMunicipal.trim() } } : {}),
      docsDispensados: ed.docsDispensados,
      ...(ed.docsSelecao ? { docsSelecao: ed.docsSelecao } : {}),
      status: "ativo",
      checklist: checklistDoContrato(ed, quem, check),
      saida: {},
      obs: [ed.obs, fx.clausulas && `Cláusulas especiais: ${fx.clausulas}`, ed.drive && `Documentação: ${ed.drive}`].filter(Boolean).join("\n"),
    });
    varios("documentos", levarParaContrato(dados.documentos, ed.id, id));
    // o dossiê de certidões vai junto: passa a ficar na aba Dossiê do contrato
    if (doss) salvar("dossies", { ...doss, origemId: id });
    remover("contratacoes", ed.id);
    registrar("Locação", `ativou ${op === "intermediacao" ? "a intermediação" : "o contrato"} de ${ed.imovel}`);
    avisar(
      op === "intermediacao"
        ? "Intermediação ativa em Contratos, na aba Intermediações, com os documentos do card."
        : "Contrato ativo em Contratos, com os documentos do card. O que faltou de vistoria, garantia e chaves está no checklist dele.",
    );
    setEd(null);
  };

  /** A ficha vai ao jurídico: marca quando foi e leva o card para a análise (ou a confecção, se não é locação nova) */
  const encaminhar = () => {
    if (!ed) return;
    const n = { ...ed, ficha: { ...ed.ficha, enviada: feito() } };
    const destino = colunas.find((c) => c.id === (abreContrato(op) ? "analise" : "confeccao"));
    const posicao = (id: string) => colunas.findIndex((c) => c.id === colunaDoCard(colunas, id));
    if (destino && existe && posicao(ed.coluna) < posicao(destino.id)) {
      gravar({ ...n, coluna: destino.id, entrouEm: agora() });
      registrar("Locação", `encaminhou a ficha de ${ed.imovel} ao jurídico`);
    } else {
      gravar(n);
      registrar("Locação", `encaminhou a ficha de ${ed.imovel} ao jurídico`);
    }
    avisar("Ficha encaminhada ao jurídico");
  };

  /** Abre o dossiê do card com os inquilinos e os fiadores, já com as certidões a emitir */
  const abrirDossie = () => {
    if (!ed || !partes || doss) return;
    salvar("dossies", montarDossie({ titulo: `Locação: ${ed.inquilino.nome}`, origem: "locacao", origemId: ed.id, partes: partesDoDossie(partes, novoId) }, novoId));
    registrar("Jurídico", `abriu o dossiê de ${ed.inquilino.nome}`);
  };

  const avisoRascunho = useRascunho("contratacao", ed, setEd, cards);
  return (
    <>
      <Cabecalho
        area="LOCAÇÃO CONTRATO"
        titulo="Funil de contrato de locação"
        texto={`Da proposta fechada à entrega das chaves. Análise jurídica e confecção do contrato em ${regras.prazoAnaliseHoras}h cada.`}
      >
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/locacao/funil">
          Captação de locação
        </Link>
        <Botao
          tom="cheio"
          onClick={() => {
            setAba("proposta");
            // só o card novo espera a escolha dos documentos
            setEd({ ...novo(colunas[0]?.id ?? ""), docsSelecao: {} });
          }}
        >
          <Plus size={16} /> Nova proposta
        </Botao>
      </Cabecalho>
      {cards.length === 0 && <Vazio>Nenhuma proposta fechada. O card nasce na captação de locação (aba No ar) ou em Nova proposta.</Vazio>}
      {cards.length > 0 && (
        <div className="mb-4">
          <Busca valor={q} onMuda={setQ} placeholder="Imóvel, código, inquilino ou proprietário" />
        </div>
      )}
      {cards.length > 0 && vistos.length === 0 && <Vazio>Nenhum card com “{q}”.</Vazio>}
      <Kanban
        quadro="contratoLocacao"
        itens={vistos}
        chave={(c) => c.id}
        coluna={(c) => c.coluna}
        rotulo={(c) => `${c.imovel}, ${nomeColuna(c.coluna)}`}
        onMover={mover}
        onVoltar={voltar}
        onAbrir={(c) => {
          setAba("proposta");
          setEd(c);
        }}
      >
        {(c) => {
          const h = atraso(c, regras.prazoAnaliseHoras);
          const p = parecerAtual(c);
          return (
            <>
              <span className="block font-medium leading-snug">{c.imovel}</span>
              <span className="block text-[12px] text-cinza">{c.inquilino.nome || "Inquilino a informar"}</span>
              <span className="mt-1.5 block tabular-nums">
                {brl(c.aluguel, false)}
                {abreContrato(c.operacao) && !!c.ficha?.faixas?.length && <span className="text-[12px] text-cinza"> no começo, escalonado</span>}
              </span>
              <span className="mt-1.5 flex flex-wrap gap-1">
                {c.operacao && c.operacao !== "nova" && <Selo>{NOMES_OPERACAO[c.operacao]}</Selo>}
                {c.ficha?.enviada && <Selo>Ficha no jurídico</Selo>}
                {abreContrato(c.operacao) && faltaEscolher(c) && <Selo tom="alerta">Documentos a escolher</Selo>}
                {h !== null && <Selo tom="erro">Passou {regras.prazoAnaliseHoras}h</Selo>}
                {p && !p.aceita && <Selo tom="erro">Recusada pelo jurídico</Selo>}
                {p?.aceita && <Selo tom="ok">Docs aceitas</Selo>}
              </span>
            </>
          );
        }}
      </Kanban>

      <Gaveta
        aberta={!!ed}
        titulo={ed?.imovel || "Nova proposta"}
        sub={ed && nomeColuna(ed.coluna)}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {existe && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              <Botao
                tom="cheio"
                disabled={!ed.imovel || faltaNosDonos(ed.coproprietarios).length > 0}
                title={faltaNosDonos(ed.coproprietarios).length ? `Falta corrigir: ${faltaNosDonos(ed.coproprietarios).join(", ")}` : undefined}
                onClick={() => {
                  salvar("contratacoes", ed);
                  avisar("Salvo");
                  setEd(null);
                }}
              >
                Salvar
              </Botao>
            </>
          )
        }
      >
        {avisoRascunho && <div className="mb-5">{avisoRascunho}</div>}
        {ed && (
          <Abas
            itens={[
              { id: "proposta", nome: "Proposta" },
              { id: "dossie", nome: "Dossiê" },
            ]}
            atual={aba}
            onMuda={setAba}
          />
        )}
        {partes && existe && aba === "dossie" && (
          <div className="mb-5">
            <CertidoesSoltas partes={partes} />
          </div>
        )}
        {ed && aba === "dossie" && (
          <AbaDossie
            ds={doss}
            podeAbrir={existe && !!ed.inquilino.nome}
            aviso={!existe ? "Salve o card antes de abrir o dossiê." : "Preencha o nome do inquilino para abrir o dossiê."}
            onAbrir={abrirDossie}
            onLigar={(d) => {
              salvar("dossies", { ...d, origem: "locacao", origemId: ed.id });
              avisar("Dossiê ligado a este card");
            }}
          />
        )}
        {ed && aba === "proposta" && (
          <div className="space-y-6">
            <SeletorColuna quadro="contratoLocacao" valor={ed.coluna} onMuda={(coluna) => (existe ? mover(ed, coluna) : setEd({ ...ed, coluna }))} />
            {atraso(ed, regras.prazoAnaliseHoras) !== null && (
              <Nota tom="erro">
                {nomeColuna(ed.coluna)} passou do prazo de {regras.prazoAnaliseHoras}h (entrou em {brHora(ed.entrouEm)}).
              </Nota>
            )}
            <div className="grid grid-cols-6 gap-x-4 gap-y-4">
              <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
                Operação
                <select
                  className="campo mt-1"
                  value={op}
                  onChange={(e) => setEd({ ...ed, operacao: e.target.value as typeof op, contratoId: abreContrato(e.target.value as Operacao) ? undefined : ed.contratoId })}
                >
                  {Object.entries(NOMES_OPERACAO).map(([id, nome]) => (
                    <option key={id} value={id}>
                      {nome}
                    </option>
                  ))}
                </select>
              </label>
              {!abreContrato(op) && (
                <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
                  Contrato que muda
                  <select
                    className="campo mt-1"
                    value={ed.contratoId ?? ""}
                    onChange={(e) => {
                      const k = dados.contratos.find((x) => x.id === e.target.value);
                      setEd({
                        ...ed,
                        contratoId: e.target.value || undefined,
                        ...(k && !ed.imovel ? { imovel: k.imovel, bairro: k.bairro, codigo: ed.codigo || k.codigo, aluguel: aluguelVigente(k, hoje()) } : {}),
                        // todos do contrato assinam a mudança também
                        ...(k && !ed.inquilino.nome ? partesDaMudanca(ed, k) : {}),
                      });
                    }}
                  >
                    <option value="">Escolha</option>
                    {dados.contratos
                      .filter((k) => k.status !== "encerrado")
                      .map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.codigo}, {k.imovel}, {k.inquilino.nome}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
            {existe && (
              <FimDoContrato
                {...fim}
                falta={falta}
                acao={abreContrato(op) ? "Ativar contrato" : `Aplicar ${NOMES_OPERACAO[op].toLowerCase()}`}
                para={abreContrato(op) ? "ativar o contrato" : "aplicar ao contrato"}
                coluna={nomeColuna(COLUNA_ASSINATURA)}
                pronto={
                  abreContrato(op)
                    ? "Contrato assinado. Ao ativar, garantia, vistoria e chaves que faltarem vão para o checklist do contrato."
                    : op === "renovacao"
                      ? "Termo assinado. Ao aplicar, o contrato ganha o novo prazo e o novo valor, e a taxa de renovação soma à de administração no 1º aluguel do período."
                      : encerraContrato(op)
                        ? `${NOMES_OPERACAO[op]} assinado. Ao aplicar, o contrato entra em saída.`
                        : "Aditivo assinado. Ao aplicar, ele fica anotado no contrato com os documentos do card."
                }
                onFinalizar={ativar}
              />
            )}
            <Fita parte={feitos} total={total} rotulo="Checklist" />
            {etapas.map((e) => (
              <div key={e.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide">{e.nome}</h3>
                  {e.id === "documentacao" && (
                    <span className="flex flex-wrap gap-2">
                      {abreContrato(op) && faltaEscolher(ed) ? (
                        // sem a escolha, o pedido sairia com a lista inteira
                        <Botao pequeno tom="cheio" disabled={!existe} title={!existe ? "Salve o card antes" : undefined} onClick={irAosDocs}>
                          Escolher documentos
                        </Botao>
                      ) : (
                        <>
                          <Copiar
                            texto={pedidoDeDocumentos(
                              "inquilino",
                              ed.inquilino.nome,
                              ed.imovel,
                              ed.ficha?.garantiaTipo ? NOMES_GARANTIA[ed.ficha.garantiaTipo] : ed.garantia,
                              pedidos?.inquilino,
                            )}
                          >
                            Copiar pedido ao inquilino
                          </Copiar>
                          <Copiar texto={pedidoDeDocumentos("proprietario", ed.proprietario.nome, ed.imovel, "", pedidos?.proprietario)}>Copiar pedido ao proprietário</Copiar>
                        </>
                      )}
                      <Botao pequeno disabled={!existe} title={!existe ? "Salve o card antes" : undefined} onClick={() => setAba("dossie")}>
                        Consultas e certidões
                      </Botao>
                    </span>
                  )}
                </div>
                <Itens
                  itens={e.itens}
                  check={check}
                  auto={auto}
                  onMuda={(n) => {
                    setEd({ ...ed, checklist: Object.fromEntries(Object.entries(n).filter(([k]) => !ITENS_AUTOMATICOS.includes(k) && !doClicksign.includes(k))) });
                  }}
                />
                {e.id === "drive" && <PastaDrive link={ed.drive} onLigar={ligarDrive} />}
                {e.id === "analise" && <Pareceres pareceres={ed.pareceres} onParecer={parecerDo} />}
                {existe && e.id === "assinatura" && <EnvioClickSign card={ed} doc="contrato" aguardaMinuta={!minutaAprovada(check)} />}
                {existe && e.id === "vistoria_assinatura" && <EnvioClickSign card={ed} doc="vistoria" />}
              </div>
            ))}
            <Formulario
              grupos={GRUPOS}
              valor={ed}
              onMuda={setEd}
              dicas
              depois={{
                ...(op === "intermediacao"
                  ? {}
                  : {
                      "proprietario.email": (
                        <ContasPagamento contas={contasDe(ed.proprietario)} onMuda={(contas) => setEd({ ...ed, proprietario: comContas(ed.proprietario, contas) })} />
                      ),
                    }),
                ...(abreContrato(op) ? { aluguel: <AluguelEscalonado key={ed.id} k={condicoesDoCard(ed)} onMuda={mudarCondicoes} /> } : {}),
                inquilino: abreContrato(op) ? (
                  <QuemMaisAluga k={ed} onMuda={setEd} />
                ) : (
                  <OutrosInquilinos lista={ed.outrosInquilinos} onMuda={(outrosInquilinos) => setEd({ ...ed, outrosInquilinos })} />
                ),
                "proprietario.temProcurador": (
                  <Coproprietarios
                    lista={ed.coproprietarios}
                    principal={ed.proprietario.nome}
                    // a mudança no contrato não mexe na divisão do repasse
                    comRepasse={abreContrato(op) && op !== "intermediacao"}
                    onMuda={(coproprietarios) => setEd({ ...ed, coproprietarios })}
                  />
                ),
              }}
            />
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[13px] font-semibold uppercase tracking-wide">Ficha-resumo para o jurídico</h3>
                {ed.ficha?.enviada && (
                  <span className="text-[12px] text-cinza">
                    Encaminhada por {ed.ficha.enviada.por}, {brHora(ed.ficha.enviada.em)}
                  </span>
                )}
              </div>
              <Formulario
                grupos={FICHA}
                valor={ed}
                onMuda={setEd}
                dicas
                depois={{
                  "ficha.fiador": <OutrosFiadores lista={ed.ficha?.outrosFiadores} onMuda={(outrosFiadores) => setEd({ ...ed, ficha: { ...ed.ficha, outrosFiadores } })} />,
                }}
              />
              {abreContrato(op) && <CondicoesEspeciais semAviso k={condicoesDoCard(ed)} onMuda={mudarCondicoes} />}
              <div className="flex flex-wrap gap-2">
                <Botao pequeno tom="cheio" disabled={!existe || !ed.imovel} title={!existe ? "Salve o card antes" : undefined} onClick={encaminhar} icone={Forward}>
                  Encaminhar ao jurídico
                </Botao>
                <Copiar texto={textoFicha(ed)}>Copiar ficha</Copiar>
                <Botao pequeno onClick={async () => baixarArquivo(`ficha-${ed.codigo || "locacao"}.docx`, await docxDeTexto(textoFicha(ed)))} icone={Download}>
                  Baixar ficha (.docx)
                </Botao>
              </div>
            </section>
            {partes && abreContrato(op) && (
              <section ref={secaoDocs} tabIndex={-1} className="scroll-mt-6 outline-none" aria-label="Documentos">
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Documentos</h3>
                {existe ? <ChecklistDocumentos partes={partes} onEscolha={(e) => gravar({ ...ed, ...e })} /> : <Nota>Salve o card para anexar os documentos.</Nota>}
              </section>
            )}
            {!abreContrato(op) && alvo && (
              <Nota>
                Os documentos ficam no contrato {alvo.codigo}. Anexe lá o termo assinado, ou{" "}
                <Link className="underline underline-offset-4" href={`/locacao?c=${alvo.id}`}>
                  abra o contrato
                </Link>
                .
              </Nota>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Botao pequeno disabled={!ed.codigo.trim() || buscando} onClick={() => buscarNoJetimob(ed)}>
                {buscando ? "Buscando no JetImob…" : "Buscar no JetImob pelo código"}
              </Botao>
              <span className="text-[12px] text-cinza">Preenche imóvel, bairro e aluguel que estiverem vazios.</span>
            </div>
          </div>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Tirar esta proposta do funil?"
        texto="O card do contrato será apagado. A captação do imóvel continua."
        sim="Tirar do funil"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (ed) remover("contratacoes", ed.id);
          setApaga(false);
          setEd(null);
        }}
      />
    </>
  );
}
