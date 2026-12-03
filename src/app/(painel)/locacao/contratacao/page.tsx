"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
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
  parecerAtual,
  podeFinalizar,
} from "@/lib/contratacao";
import { agora, brHora, hoje, maisMeses } from "@/lib/datas";
import { brl, novoId } from "@/lib/formato";
import { linkSeguro } from "@/lib/protecao";
import { colunaDoCard } from "@/lib/quadro";
import { pode, quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { ContratacaoLocacao, Parte } from "@/lib/tipos";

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
  const { dados, regras, perfil } = useSarto();
  const { salvar, remover, avisar, registrar, feito } = acao();
  const pc = useParam("c");
  const colunas = useColunas("contratoLocacao");
  const cards = dados.contratacoes.map((c) => ({ ...novo(""), ...c }));
  const [ed, setEd] = useState<ContratacaoLocacao | null>(() => cards.find((c) => c.id === pc) ?? null);
  const [apaga, setApaga] = useState(false);
  const [obs, setObs] = useState("");
  const [drive, setDrive] = useState("");
  const idObs = useId();
  const idDrive = useId();
  const juridico = pode(perfil, "parecer");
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

  const parecerDo = (aceita: boolean) => {
    if (!ed) return;
    const n = darParecer(ed, aceita, obs, feito());
    if (!n) return avisar("Para recusar, escreva o que precisa ser feito.", "erro");
    gravar(n);
    setObs("");
    registrar("Jurídico", `${aceita ? "aceitou" : "recusou"} a documentação de ${ed.imovel}${aceita ? "" : `: ${n.pareceres[n.pareceres.length - 1].obs}`}`);
    avisar(aceita ? "Documentação aceita" : "Documentação recusada. O card mostra o que precisa ser feito.");
  };

  const ligarDrive = () => {
    if (!ed) return;
    if (!driveValido(drive)) return avisar("Use o link da pasta, começando com https://", "erro");
    gravar({ ...ed, drive: drive.trim(), driveEm: feito() });
    setDrive("");
    avisar("Pasta do Drive ligada");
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
            {existe &&
              (fim.mostra ? (
                <div className="space-y-3 rounded-[var(--radius-cartao)] bg-linho p-4">
                  {fim.pode ? (
                    <p className="text-[13px]">Contrato assinado. Ao ativar, garantia, vistoria e chaves que faltarem vão para o checklist do contrato.</p>
                  ) : (
                    <div className="text-[13px]">
                      <p className="font-medium">Para ativar o contrato falta:</p>
                      <ul className="mt-1 list-disc pl-5">
                        {falta.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <Botao tom="cheio" disabled={!fim.pode} onClick={ativar}>
                    Ativar contrato
                  </Botao>
                </div>
              ) : (
                <p className="text-[13px] text-cinza">
                  Ativar contrato aparece a partir da coluna {nomeColuna(COLUNA_ASSINATURA) || "de assinatura"}, com o contrato assinado.
                  {falta.length > 0 && ` Até lá falta ${falta.length === 1 ? "1 item" : `${falta.length} itens`}.`}
                </p>
              ))}
            <Fita parte={feitos} total={total} rotulo="Checklist" />
            {ETAPAS_CONTRATO.map((e) => (
              <div key={e.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide">{e.nome}</h3>
                  {e.id === "documentacao" && (
                    <span className="flex flex-wrap gap-2">
                      <Copiar
                        texto={`Olá, ${ed.inquilino.nome.split(" ")[0] || "tudo bem"}. Para o contrato do imóvel ${ed.imovel}, preciso de: RG ou CNH, CPF, comprovante de endereço, comprovante de renda dos últimos 3 meses e certidão de estado civil${ed.garantia === "Fiador" ? ", e os mesmos documentos do fiador com a matrícula de um imóvel dele" : ""}.`}
                      >
                        Copiar pedido
                      </Copiar>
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
                    const { drive: _d, parecer: _p, certidoes: _c, ...resto } = n;
                    setEd({ ...ed, checklist: resto });
                  }}
                />
                {e.id === "drive" && (
                  <div className="mt-2 space-y-2">
                    {linkSeguro(ed.drive) && (
                      <a
                        href={linkSeguro(ed.drive)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex min-h-11 items-center text-[13px] underline underline-offset-4"
                      >
                        Abrir a pasta da documentação
                      </a>
                    )}
                    <label htmlFor={idDrive} className="block text-[12px] font-medium">
                      {ed.drive ? "Trocar o link da pasta" : "Link da pasta no Drive"}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id={idDrive}
                        className="campo min-w-0 flex-1"
                        inputMode="url"
                        placeholder="https://drive.google.com/..."
                        value={drive}
                        onChange={(x) => setDrive(x.target.value)}
                      />
                      <Botao pequeno disabled={!drive.trim()} onClick={ligarDrive}>
                        Ligar pasta
                      </Botao>
                    </div>
                  </div>
                )}
                {e.id === "analise" && (
                  <div className="mt-2 space-y-3">
                    {ed.pareceres.length > 0 && (
                      <ul className="space-y-2 text-[13px]">
                        {[...ed.pareceres].reverse().map((p) => (
                          <li key={`${p.em}${p.por}${p.aceita}`} className="rounded-xl border border-linha px-3 py-2">
                            <Selo tom={p.aceita ? "ok" : "erro"}>{p.aceita ? "Aceita" : "Recusada"}</Selo>{" "}
                            <span className="text-cinza">
                              {p.por}, {brHora(p.em)}
                            </span>
                            {p.obs && <p className="mt-1">{p.obs}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {juridico ? (
                      <div className="space-y-2">
                        <label htmlFor={idObs} className="block text-[12px] font-medium">
                          Observações do jurídico (obrigatório para recusar)
                        </label>
                        <textarea id={idObs} className="campo" rows={3} value={obs} onChange={(x) => setObs(x.target.value)} />
                        <div className="flex flex-wrap gap-2">
                          <Botao tom="cheio" onClick={() => parecerDo(true)}>
                            Aceitar documentação
                          </Botao>
                          <Botao onClick={() => parecerDo(false)}>Recusar documentação</Botao>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[12px] text-cinza">Quem dá o parecer: {quemPode("parecer")}.</p>
                    )}
                  </div>
                )}
              </div>
            ))}
            <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />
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
