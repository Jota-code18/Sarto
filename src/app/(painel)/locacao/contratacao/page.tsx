"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FimDoContrato, Pareceres, PastaDrive } from "@/componentes/contrato";
import { CAMPOS_PESSOA, Formulario, type GrupoDef } from "@/componentes/formulario";
import { Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { autoCertidoes, Botao, Cabecalho, Confirmar, Copiar, Fita, Gaveta, type ItemAuto, Itens, Nota, Selo, Vazio } from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { certidoesPadrao, cobrarCertidoes, comCertidoes } from "@/lib/certidoes";
import {
  atraso,
  COLUNA_ASSINATURA,
  chavesLiberadas,
  checklistDoCard,
  checklistDoContrato,
  darParecer,
  driveValido,
  ETAPAS_CONTRATO,
  faltaParaContrato,
  ITENS_AUTOMATICOS,
  parecerAtual,
  pedidoDeDocumentos,
  podeFinalizar,
} from "@/lib/contratacao";
import { agora, brHora, hoje, maisMeses } from "@/lib/datas";
import { brl, novoId } from "@/lib/formato";
import { colunaDoCard } from "@/lib/quadro";
import { quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { ContratacaoLocacao, Parte } from "@/lib/tipos";
import { completarComJetimob, type ImovelJetimob, imovelPorCodigo } from "@/lib/jetimob";

const GARANTIAS = ["Seguro fiança", "Fiador", "Caução", "Título de capitalização", "Sem garantia"];
const GRUPOS: GrupoDef[] = [
  {
    grupo: "Locação",
    campos: [
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true },
      { k: "codigo", nome: "Código no JetImob", col: 2 },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2, obrigatorio: true },
      { k: "garantia", nome: "Garantia", tipo: "opcoes", col: 2, opcoes: GARANTIAS },
    ],
  },
  { grupo: "Inquilino", campos: CAMPOS_PESSOA("inquilino") },
  { grupo: "Proprietário", campos: CAMPOS_PESSOA("proprietario") },
  { grupo: "", campos: [{ k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 }] },
];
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
  const { salvar, remover, avisar, registrar, feito } = acao();
  const pc = useParam("c");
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
  const existe = !!ed && dados.contratacoes.some((c) => c.id === ed.id);
  const nomeColuna = (id: string) => colunas.find((c) => c.id === colunaDoCard(colunas, id))?.nome ?? "";

  // consultas e certidões do inquilino ficam no dossiê ligado ao card
  const doss = ed ? dados.dossies.find((d) => d.origem === "locacao" && d.origemId === ed.id) : undefined;
  // as certidões são cobradas pelo dossiê, não por um clique
  const cert = cobrarCertidoes(doss);
  const check = ed ? comCertidoes(checklistDoCard(ed), "certidoes", cert) : {};
  const falta = ed ? faltaParaContrato(ed, check) : [];
  const fim = ed ? podeFinalizar(colunas, colunaDoCard(colunas, ed.coluna), falta) : { mostra: false, pode: false };
  const parecer = ed ? parecerAtual(ed) : undefined;
  const total = ETAPAS_CONTRATO.reduce((a, e) => a + e.itens.length, 0);
  const feitos = ETAPAS_CONTRATO.reduce((a, e) => a + e.itens.filter((i) => check[i.id]).length, 0);

  const auto: Record<string, ItemAuto> = ed
    ? {
        drive: {
          texto: driveValido(ed.drive) ? "Pasta ligada ao card" : "Cole o link da pasta do Drive abaixo",
          regra: "O painel marca este item quando o card tem o link da pasta do Drive.",
        },
        parecer: {
          texto: parecer ? (parecer.aceita ? `Aceita por ${parecer.por}` : `Recusada por ${parecer.por}`) : "Esperando o parecer do jurídico",
          regra: `O jurídico (${quemPode("parecer")}) aceita ou recusa a documentação no card.`,
        },
        certidoes: autoCertidoes(cert, doss?.id),
        ...(chavesLiberadas(check) ? {} : { chaves: { texto: "Travado: as chaves só saem com o contrato assinado e a vistoria assinada por todos." } }),
      }
    : {};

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

  const ativar = () => {
    if (!ed || !fim.pode) return;
    const quem = feito();
    const id = novoId();
    salvar("contratos", {
      id,
      codigo: ed.codigo || `L${String(dados.contratos.length + 1).padStart(3, "0")}`,
      imovel: ed.imovel,
      endereco: ed.imovel,
      bairro: ed.bairro,
      proprietario: { ...ed.proprietario, pix: "" },
      inquilino: ed.inquilino,
      aluguel: ed.aluguel,
      condominio: 0,
      iptuMensal: 0,
      encargosNoBoleto: false,
      diaVencimento: 10,
      diaRepasse: 15,
      inicio: hoje(),
      fim: maisMeses(hoje(), 30),
      indice: "IPCA",
      ultimoReajuste: hoje(),
      garantia: ed.garantia,
      garantiaVence: "",
      seguroVence: maisMeses(hoje(), 12),
      imoveisDoDono: 1 + dados.contratos.filter((c) => c.proprietario.nome === ed.proprietario.nome).length,
      multaPct: regras.multaPadrao,
      jurosMes: regras.jurosPadrao,
      status: "ativo",
      checklist: checklistDoContrato(ed, quem),
      saida: {},
      obs: [ed.obs, ed.drive && `Documentação: ${ed.drive}`].filter(Boolean).join("\n"),
    });
    remover("contratacoes", ed.id);
    registrar("Locação", `ativou o contrato de ${ed.imovel}`);
    avisar("Contrato ativo em Contratos. O que faltou de vistoria, garantia e chaves está no checklist dele.");
    setEd(null);
  };

  const dossie = () => {
    if (!ed) return;
    if (doss) return window.location.assign(`/certidoes?d=${doss.id}`);
    const p: Parte = {
      id: novoId(),
      papel: "Inquilino",
      tipo: ed.inquilino.doc.length > 11 ? "PJ" : "PF",
      nome: ed.inquilino.nome,
      doc: ed.inquilino.doc,
      nascimento: "",
      mae: "",
      matricula: "",
      inscricao: "",
    };
    const id = novoId();
    salvar("contratacoes", ed);
    salvar("dossies", {
      id,
      titulo: `Locação: ${ed.inquilino.nome}`,
      origem: "locacao",
      origemId: ed.id,
      partes: [p],
      parecer: "",
      risco: "a_analisar",
      criadoEm: hoje(),
      certidoes: certidoesPadrao(p.tipo).map((tipo) => ({ id: novoId(), parteId: p.id, tipo, status: "pendente" })),
    });
    window.location.assign(`/certidoes?d=${id}`);
  };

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
        <Botao tom="cheio" onClick={() => setEd(novo(colunas[0]?.id ?? ""))}>
          <Plus size={16} /> Nova proposta
        </Botao>
      </Cabecalho>
      {cards.length === 0 && <Vazio>Nenhuma proposta fechada. O card nasce na captação de locação (aba No ar) ou em Nova proposta.</Vazio>}
      <Kanban
        quadro="contratoLocacao"
        itens={cards}
        chave={(c) => c.id}
        coluna={(c) => c.coluna}
        rotulo={(c) => `${c.imovel}, ${nomeColuna(c.coluna)}`}
        onMover={mover}
        onAbrir={setEd}
      >
        {(c) => {
          const h = atraso(c, regras.prazoAnaliseHoras);
          const p = parecerAtual(c);
          return (
            <>
              <span className="block font-medium leading-snug">{c.imovel}</span>
              <span className="block text-[12px] text-cinza">{c.inquilino.nome || "Inquilino a informar"}</span>
              <span className="mt-1.5 block tabular-nums">{brl(c.aluguel, false)}</span>
              <span className="mt-1.5 flex flex-wrap gap-1">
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
                <Botao tom="texto" onClick={() => setApaga(true)}>
                  Excluir
                </Botao>
              )}
              <Botao
                tom="cheio"
                disabled={!ed.imovel}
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
        {ed && (
          <div className="space-y-6">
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
                acao="Ativar contrato"
                para="ativar o contrato"
                coluna={nomeColuna(COLUNA_ASSINATURA)}
                pronto="Contrato assinado. Ao ativar, garantia, vistoria e chaves que faltarem vão para o checklist do contrato."
                onFinalizar={ativar}
              />
            )}
            <Fita parte={feitos} total={total} rotulo="Checklist" />
            {ETAPAS_CONTRATO.map((e) => (
              <div key={e.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide">{e.nome}</h3>
                  {e.id === "documentacao" && (
                    <span className="flex flex-wrap gap-2">
                      <Copiar texto={pedidoDeDocumentos("inquilino", ed.inquilino.nome, ed.imovel, ed.garantia)}>Copiar pedido ao inquilino</Copiar>
                      <Copiar texto={pedidoDeDocumentos("proprietario", ed.proprietario.nome, ed.imovel)}>Copiar pedido ao proprietário</Copiar>
                      <Botao pequeno disabled={!ed.inquilino.nome} onClick={dossie}>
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
                    setEd({ ...ed, checklist: Object.fromEntries(Object.entries(n).filter(([k]) => !ITENS_AUTOMATICOS.includes(k))) });
                  }}
                />
                {e.id === "drive" && <PastaDrive link={ed.drive} onLigar={ligarDrive} />}
                {e.id === "analise" && <Pareceres pareceres={ed.pareceres} onParecer={parecerDo} />}
              </div>
            ))}
            <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />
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
