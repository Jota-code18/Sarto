"use client";
import { useRascunho } from "@/componentes/rascunho";
import { Download, Forward, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AbaDossie } from "@/componentes/dossie";
import { AluguelEscalonado, CondicoesEspeciais } from "@/componentes/condicoes";
import { FimDoContrato } from "@/componentes/contrato";
import { CertidoesSoltas } from "@/componentes/certidoesSoltas";
import { type DocsDe, irAoDocumento } from "@/componentes/documentos";
import { type ComDossieNovo, EscolhaDoContrato, gravarDossieNovo, semDossieNovo, useEscolhaDoContrato } from "@/componentes/escolhaDoContrato";
import { usePosso } from "@/componentes/ficha";
import { ContasPagamento } from "@/componentes/contasPagamento";
import { Coproprietarios, OutrosFiadores, OutrosInquilinos, QuemMaisAluga } from "@/componentes/partesDoContrato";
import { FaltaParaSalvar, Formulario } from "@/componentes/formulario";
import { irPara } from "@/componentes/indice";
import { Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { useBusca } from "@/componentes/busca";
import { Abas, autoCertidoes, Botao, Busca, Cabecalho, Confirmar, Copiar, Gaveta, type ItemAuto, Nota, Selo, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { assumirAdministracao, imovelEmAdministracao, juntarDossies } from "@/lib/administracao";
import { aluguelNoFim, aluguelVigente, type Condicoes, condicoesDe } from "@/lib/condicoes";
import { certidoesPorEscolher, montarDossie } from "@/lib/certidoes";
import {
  atraso,
  colunaDoFim,
  chavesLiberadas,
  checklistDoContrato,
  darParecer,
  driveValido,
  encerraContrato,
  abreContrato,
  faltaParaContrato,
  ITENS_AUTOMATICOS,
  NOMES_OPERACAO,
  parecerAtual,
  podeFinalizar,
  separarItens,
  textoFicha,
} from "@/lib/contratacao";
import { baixarArquivo, brl, novoId } from "@/lib/formato";
import { docxDeTexto } from "@/lib/docx";
import { agora, br, brHora, hoje, maisMeses } from "@/lib/datas";
import { dossieDe, partesDoDossie } from "@/lib/dossieLocacao";
import { fiadoresDe, outrosFiadoresDe } from "@/lib/partes";
import { faltaEscolher, levarParaContrato } from "@/lib/documentos";
import { mobiliaDe, renovar, semInquilino } from "@/lib/locacao";
import { lerCard, nomeComDono, partesDoCard } from "@/lib/cardDaLocacao";
import { PELOS_DADOS } from "@/lib/docsNoChecklist";
import { textoDaFalta } from "@/lib/falta";
import { avisosDoCard } from "@/lib/prazosEtapa";
import { colunaDoCard } from "@/lib/quadro";
import { quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Checklist, ContratacaoLocacao, Contrato, Operacao } from "@/lib/tipos";
import { completarComJetimob, type ImovelJetimob, imovelPorCodigo } from "@/lib/jetimob";
import { bate, daPessoa, dosOutros } from "@/lib/busca";
import { comContas, contasDe } from "@/lib/contasPagamento";
import { faltaNosDonos } from "@/lib/donos";
import { CAMPOS_DO_CARD } from "./campos";
import { ancora, ChecklistDoCard } from "./checklist";

type Aba = "dados" | "checklist" | "dossie";
/** Sem inquilino ainda há o que cadastrar; com ele, o que interessa é o que falta */
const abaDe = (c: Pick<ContratacaoLocacao, "inquilino"> | undefined): Aba => (c?.inquilino.nome.trim() ? "checklist" : "dados");

/** O contrato que o card vai virar, para o cronograma do aluguel e as condições especiais */
const condicoesDoCard = (c: ContratacaoLocacao) => ({
  ...c.ficha,
  inicio: c.ficha?.inicio ?? "",
  fim: c.ficha?.inicio ? maisMeses(c.ficha.inicio, c.ficha.meses || 30) : "",
  pagamento: c.ficha?.pagamento ?? "vencido",
  aluguel: c.aluguel,
  indice: c.ficha?.indice ?? "IPCA",
});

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

/** O card na tela, com o dossiê que ainda está sendo escolhido */
type CardNovo = ComDossieNovo<ContratacaoLocacao>;

/** Funil de contrato de locação: da proposta fechada à entrega das chaves */
export default function FunilContrato() {
  const { dados, regras } = useSarto();
  const { salvar, remover, avisar, registrar, feito, varios } = acao();
  const gravaDossie = usePosso("dossies", true);
  const pc = useParam("c");
  const pAba = useParam("aba");
  const colunas = useColunas("contratoLocacao");
  const cards = dados.contratacoes.map((c) => ({ ...novo(""), ...c }));
  const [ed, setEd] = useState<CardNovo | null>(() => cards.find((c) => c.id === pc) ?? null);
  const [aba, setAba] = useState<Aba>(() => (pAba === "dossie" || pAba === "checklist" || pAba === "dados" ? pAba : abaDe(cards.find((c) => c.id === pc))));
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
  const partes = ed ? partesDoCard(ed) : null;
  // o que o painel marca sozinho: documentos, certidões do dossiê e ClickSign
  const lido = ed ? lerCard(ed, dados) : undefined;
  const check = lido?.check ?? {};
  const escolha = useEscolhaDoContrato<ContratacaoLocacao>(ed, setEd, { partes, existe, doss });
  // dossiê novo: a escolha das certidões também ocupa a tela, até alguém concluir ou deixar para depois
  const passo = escolha.passo ?? (aba === "dossie" && gravaDossie && doss && certidoesPorEscolher(doss) ? "certidoes" : null);
  const falta = ed ? faltaParaContrato(ed, check) : [];
  const op = ed?.operacao ?? "nova";
  const alvo = ed?.contratoId ? dados.contratos.find((k) => k.id === ed.contratoId) : undefined;
  const fim = ed ? podeFinalizar(colunas, colunaDoCard(colunas, ed.coluna), falta, colunaDoFim(op)) : { mostra: false, pode: false };
  const parecer = ed ? parecerAtual(ed) : undefined;
  const porEscolher = !!ed && abreContrato(op) && faltaEscolher(ed);
  /** O que falta para a documentação ficar completa, e o caminho até lá */
  const documentacao = (): Pick<ItemAuto, "texto" | "ir"> => {
    if (lido?.docsOk) return { texto: "Documentos completos no painel" };
    if (driveValido(ed?.drive)) return { texto: "Pasta do Drive ligada ao card" };
    if (porEscolher) return { texto: "Falta escolher os documentos deste contrato.", ir: { nome: "Ir para a escolha", faz: () => irPara(ancora("documentacao")) } };
    const [primeiro] = lido?.faltamAntes ?? [];
    return {
      texto: textoDaFalta(lido?.faltamAntes.map(nomeComDono)) || "Nenhum documento anexado ainda.",
      ...(primeiro ? { ir: { nome: "Ir para o que falta", faz: () => irAoDocumento(primeiro.item.id) } } : {}),
    };
  };
  const auto: Record<string, ItemAuto> =
    ed && lido
      ? {
          drive: {
            ...documentacao(),
            regra: "O painel marca este item quando os documentos das partes e do imóvel estão completos aqui (ou o card tem o link de uma pasta do Drive).",
          },
          parecer: {
            texto: parecer ? `${parecer.aceita ? "Aceita" : "Recusada"}, parecer registrado por ${parecer.por}` : "Parecer do jurídico pendente",
            regra: `Quem decide é o jurídico (${quemPode("parecer")}). Registre aqui o parecer recebido: ficam o seu nome e a hora.`,
            ...(parecer ? {} : { aviso: "Falta o parecer. Registre logo abaixo se o jurídico aceitou ou recusou a documentação." }),
          },
          certidoes: autoCertidoes(lido.cert),
          ...Object.fromEntries(
            lido.marcados.map((id) => [
              id,
              { texto: check[id]?.por === PELOS_DADOS ? "Marcado pelo que está escrito no card" : `Marcado pelos documentos: ${check[id]?.por}, ${brHora(check[id]?.em ?? "")}` },
            ]),
          ),
          ...Object.fromEntries(
            lido.doClicksign.map((id) => [
              id,
              { texto: `Marcado pelo ClickSign em ${brHora(check[id]?.em ?? "")}`, regra: "O painel marca quando o envelope sai e quando todos assinam." },
            ]),
          ),
          ...(chavesLiberadas(check) ? {} : { chaves: { texto: "Travado: as chaves só saem com o contrato assinado e a vistoria assinada por todos." } }),
        }
      : {};

  const mudarCondicoes = (m: Condicoes) => ed && setEd({ ...ed, ficha: { ...ed.ficha, ...m } });
  const gravar = (c: CardNovo) => {
    salvar("contratacoes", semDossieNovo(c));
    setEd(c);
  };
  /** O que o painel marca sozinho não é gravado: sai dos documentos, do ClickSign e do dossiê a cada leitura */
  const marcar = (n: Checklist) => {
    if (!ed || !lido) return;
    const { doClicksign, marcados } = lido;
    const antes = separarItens(ed.checklist);
    const feitoAMao = Object.entries(n).filter(([k]) => !ITENS_AUTOMATICOS.includes(k) && !doClicksign.includes(k) && (!marcados.includes(k) || antes[k]));
    setEd({ ...ed, checklist: Object.fromEntries(feitoAMao) });
  };
  /** Card novo continua aberto depois de salvo, já na escolha dos documentos */
  const salvarNovo = () => {
    if (!ed || !partes) return;
    gravar(semDossieNovo(ed));
    gravarDossieNovo(ed, partes);
    const escolher = abreContrato(op) && faltaEscolher(ed);
    avisar(escolher ? "Card salvo. Agora escolha os documentos." : "Card salvo");
    setAba("checklist");
    if (escolher) escolha.abrir("documentos");
  };
  const mover = (c: CardNovo, coluna: string) => {
    const n = { ...semDossieNovo(c), coluna, entrouEm: agora() };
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
    const fx = ed.ficha ?? {};
    const inicio = fx.inicio || hoje();
    // o imóvel que a Sarto já administrava sem inquilino: a locação assume o registro dele, sem duplicar
    const vago =
      op === "intermediacao"
        ? undefined
        : imovelEmAdministracao(dados.contratos, { imovel: ed.imovel, codigo: ed.codigo ?? "", matricula: fx.matricula, proprietario: ed.proprietario });
    const id = vago?.id ?? novoId();
    const novo: Contrato = {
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
      ...(fx.regrasDono?.trim() ? { regrasDono: fx.regrasDono.trim() } : {}),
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
    };
    salvar("contratos", vago ? assumirAdministracao(vago, novo) : novo);
    varios("documentos", levarParaContrato(dados.documentos, ed.id, id));
    // o dossiê de certidões vai junto: passa a ficar na aba Dossiê do contrato
    const doImovel = vago && dossieDe(dados.dossies, vago.id);
    if (doss) {
      salvar("dossies", { ...(doImovel ? juntarDossies(doss, doImovel) : doss), origemId: id });
      if (doImovel) remover("dossies", doImovel.id);
    }
    remover("contratacoes", ed.id);
    registrar("Locação", `ativou ${op === "intermediacao" ? "a intermediação" : "o contrato"} de ${ed.imovel}`);
    avisar(
      op === "intermediacao"
        ? "Intermediação ativa em Contratos, na aba Intermediações, com os documentos do card."
        : vago
          ? "Contrato ativo. O imóvel saiu de Administração e está em Locação, com o que já tinha. A conta e o Pix do repasse são os que estavam nele: confira em Dados do contrato."
          : "Contrato ativo em Contratos, na aba Locação, com os documentos do card. O que faltou de garantia e chaves está no checklist dele.",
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

  const faltaSalvar = ed ? [...(ed.imovel.trim() ? [] : ["imóvel"]), ...faltaNosDonos(ed.coproprietarios)] : [];
  const podeSalvar = faltaSalvar.length === 0;
  const de: DocsDe | undefined = partes
    ? {
        partes,
        // antes de salvar, a escolha fica com o resto do que foi digitado
        onEscolha: (e) => ed && (existe ? gravar({ ...ed, ...e }) : setEd({ ...ed, ...e })),
        semSalvar: !existe,
        onDados: () => setAba("dados"),
      }
    : undefined;
  const avisoRascunho = useRascunho("contratacao", ed, setEd, cards);
  return (
    <>
      <Cabecalho
        area="LOCAÇÃO CONTRATO"
        titulo="Funil de contrato de locação"
        texto={`Da proposta fechada à entrega das chaves. O contrato vai para Contratos depois da vistoria assinada. Análise jurídica e confecção do contrato em ${regras.prazoAnaliseHoras}h cada.`}
      >
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/locacao/funil">
          Captação de locação
        </Link>
        <Botao
          tom="cheio"
          onClick={() => {
            setAba("dados");
            escolha.fechar();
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
          setAba(abaDe(c));
          escolha.fechar();
          setEd(c);
        }}
      >
        {(c) => {
          const avisos = avisosDoCard(c, lerCard(c, dados).check, {
            horas: regras.prazoAnaliseHoras,
            diasParado: regras.contratoParadoDias,
            hoje: hoje(),
            docs: dados.documentos,
            nomeColuna: nomeColuna(c.coluna),
          });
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
                {avisos.map((a) => (
                  <Selo key={`${a.tipo}:${a.etapa}`} tom={a.grave ? "erro" : "alerta"}>
                    {a.selo}
                  </Selo>
                ))}
                {p && !p.aceita && <Selo tom="erro">Recusada pelo jurídico</Selo>}
                {p?.aceita && <Selo tom="ok">Docs aceitas</Selo>}
              </span>
            </>
          );
        }}
      </Kanban>

      <Gaveta
        tela={passo ? "inteira" : true}
        larga
        chave={ed?.id}
        aberta={!!ed}
        titulo={ed?.imovel || "Nova proposta"}
        sub={ed && nomeColuna(ed.coluna)}
        onFecha={() => setEd(null)}
        rodape={
          ed &&
          !passo && (
            <>
              {existe && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              <FaltaParaSalvar falta={faltaSalvar} onDados={() => setAba("dados")} />
              <Botao
                tom="cheio"
                falta={faltaSalvar}
                aoFaltar={() => setAba("dados")}
                onClick={() => {
                  if (!existe) return salvarNovo();
                  salvar("contratacoes", semDossieNovo(ed));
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
        {partes && de && passo && (
          <EscolhaDoContrato
            {...escolha.tela}
            passo={passo}
            partes={partes}
            onEscolha={de.onEscolha}
            onPasso={(p) => {
              escolha.tela.onPasso(p);
              if (!p && aba === "dossie") setAba("checklist");
            }}
          />
        )}
        {ed && !passo && (
          <Abas
            itens={[
              { id: "dados", nome: "Dados" },
              { id: "checklist", nome: "Checklist e documentos" },
              { id: "dossie", nome: "Dossiê" },
            ]}
            atual={aba}
            onMuda={setAba}
          />
        )}
        {partes && existe && !passo && aba === "dossie" && (
          <div className="mb-5">
            <CertidoesSoltas partes={partes} />
          </div>
        )}
        {ed && !passo && aba === "dossie" && (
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
        {ed && lido && de && !passo && aba === "checklist" && (
          <ChecklistDoCard
            key={ed.id}
            card={ed}
            existe={existe}
            check={check}
            auto={auto}
            docs={lido.docs}
            lugares={lido.lugares}
            de={de}
            onEscolher={() => escolha.abrir("documentos")}
            onCheck={marcar}
            onEtapas={(etapas) => setEd({ ...ed, etapas })}
            onCard={setEd}
            onDossie={() => setAba("dossie")}
            onDrive={ligarDrive}
            onParecer={parecerDo}
            onSalvar={podeSalvar ? salvarNovo : undefined}
            alvo={alvo}
          >
            <SeletorColuna quadro="contratoLocacao" valor={ed.coluna} onMuda={(coluna) => (existe ? mover(ed, coluna) : setEd({ ...ed, coluna }))} />
            {atraso(ed, regras.prazoAnaliseHoras) !== null && (
              <Nota tom="erro">
                {nomeColuna(ed.coluna)} passou do prazo de {regras.prazoAnaliseHoras}h (entrou em {brHora(ed.entrouEm)}).
              </Nota>
            )}
            {existe && (
              <FimDoContrato
                {...fim}
                falta={falta}
                acao={abreContrato(op) ? "Ativar contrato" : `Aplicar ${NOMES_OPERACAO[op].toLowerCase()}`}
                para={abreContrato(op) ? "ativar o contrato" : "aplicar ao contrato"}
                coluna={nomeColuna(colunaDoFim(op))}
                com={abreContrato(op) ? "o contrato e a vistoria assinados por todos" : undefined}
                pronto={
                  abreContrato(op)
                    ? "Contrato e vistoria assinados. Ao ativar, o card sai do funil e vai para Contratos. Garantia e chaves que faltarem ficam no checklist do contrato."
                    : op === "renovacao"
                      ? "Termo assinado. Ao aplicar, o contrato ganha o novo prazo e o novo valor, e a taxa de renovação soma à de administração no 1º aluguel do período."
                      : encerraContrato(op)
                        ? `${NOMES_OPERACAO[op]} assinado. Ao aplicar, o contrato entra em saída.`
                        : "Aditivo assinado. Ao aplicar, ele fica anotado no contrato com os documentos do card."
                }
                onFinalizar={ativar}
              />
            )}
          </ChecklistDoCard>
        )}
        {ed && !passo && aba === "dados" && (
          <Formulario
            grupos={CAMPOS_DO_CARD}
            valor={ed}
            onMuda={setEd}
            indice
            dicas
            extras={[
              {
                nome: "Operação",
                descricao: "Locação nova e intermediação abrem um contrato. As outras mudam um que já existe.",
                conteudo: (
                  <div className="grid grid-cols-6 gap-x-4 gap-y-4">
                    <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
                      Tipo de operação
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
                            .filter((k) => k.status !== "encerrado" && !semInquilino(k))
                            .map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.codigo}, {k.imovel}, {k.inquilino.nome}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                  </div>
                ),
              },
              ...(abreContrato(op)
                ? [
                    {
                      nome: "Condições especiais",
                      apos: "Saída e multas",
                      semTitulo: true,
                      conteudo: <CondicoesEspeciais semAviso k={condicoesDoCard(ed)} onMuda={mudarCondicoes} />,
                    },
                  ]
                : []),
              {
                nome: "Ficha para o jurídico",
                descricao: "Um resumo do que foi preenchido acima, para redigir o contrato. Campo vazio sai como “a combinar”.",
                apos: "Cláusulas e observações",
                conteudo: (
                  <div className="space-y-3">
                    {ed.ficha?.enviada && (
                      <p className="text-[13px] text-cinza">
                        Encaminhada por {ed.ficha.enviada.por}, {brHora(ed.ficha.enviada.em)}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Botao pequeno tom="cheio" falta={existe ? [!ed.imovel && "imóvel"] : "Salve o card antes de encaminhar."} onClick={encaminhar} icone={Forward}>
                        Encaminhar ao jurídico
                      </Botao>
                      <Copiar texto={textoFicha(ed)}>Copiar ficha</Copiar>
                      <Botao pequeno onClick={async () => baixarArquivo(`ficha-${ed.codigo || "locacao"}.docx`, await docxDeTexto(textoFicha(ed)))} icone={Download}>
                        Baixar ficha (.docx)
                      </Botao>
                    </div>
                    {!existe && <p className="text-[12px] text-cinza">Salve o card para encaminhar.</p>}
                  </div>
                ),
              },
            ]}
            depois={{
              codigo: (
                <div className="flex flex-wrap items-center gap-3">
                  <Botao pequeno carregando={buscando} falta={[!ed.codigo.trim() && "código"]} onClick={() => buscarNoJetimob(ed)}>
                    Buscar no JetImob pelo código
                  </Botao>
                  <span className="text-[12px] text-cinza">Preenche imóvel, bairro e aluguel que estiverem vazios.</span>
                </div>
              ),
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
              "ficha.fiador": <OutrosFiadores lista={ed.ficha?.outrosFiadores} onMuda={(outrosFiadores) => setEd({ ...ed, ficha: { ...ed.ficha, outrosFiadores } })} />,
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
