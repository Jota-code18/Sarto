"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { CAMPOS_PESSOA, Formulario, type GrupoDef } from "@/componentes/formulario";
import { Finalizar, Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { autoCertidoes, Botao, Cabecalho, Confirmar, Copiar, Fita, Gaveta, Itens, Nota, Selo, Vazio } from "@/componentes/ui";
import { certidoesPadrao, cobrarCertidoes, comCertidoes } from "@/lib/certidoes";
import { diasEntre, hoje, maisMeses } from "@/lib/datas";
import { brl, novoId } from "@/lib/formato";
import { ETAPAS_FUNIL } from "@/lib/locacao";
import { abertos as itensAbertos, colunaDoCard } from "@/lib/quadro";
import { acao, useSarto } from "@/lib/store";
import type { FunilLocacao, Parte } from "@/lib/tipos";

const GRUPOS: GrupoDef[] = [
  {
    grupo: "Imóvel",
    campos: [
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2 },
    ],
  },
  { grupo: "Proprietário", campos: CAMPOS_PESSOA("proprietario") },
  { grupo: "Interessado", campos: CAMPOS_PESSOA("interessado") },
  { grupo: "", campos: [{ k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3 }] },
];
const vazia = { nome: "", doc: "", tel: "", email: "" };
const novo = (etapa: string): FunilLocacao => ({
  id: novoId(),
  imovel: "",
  bairro: "",
  proprietario: vazia,
  interessado: vazia,
  aluguel: 0,
  etapa,
  checklist: {},
  desde: hoje(),
  obs: "",
  criadoEm: hoje(),
});

export default function Funil() {
  const { dados, regras } = useSarto();
  const { salvar, remover, avisar, registrar } = acao();
  const [ed, setEd] = useState<FunilLocacao | null>(null);
  const [apaga, setApaga] = useState(false);
  const colunas = useColunas("locacao");
  const prazoDe = (e: string) => (e === "analise" || e === "contrato" ? regras.prazoAnaliseHoras / 24 : 0);
  const atrasado = (f: FunilLocacao) => prazoDe(f.etapa) > 0 && diasEntre(f.desde, hoje()) >= prazoDe(f.etapa);
  // as certidões são cobradas pelo dossiê, não por um clique
  const doss = ed ? dados.dossies.find((d) => d.origem === "locacao" && d.origemId === ed.id) : undefined;
  const cert = cobrarCertidoes(doss);
  const check = ed ? comCertidoes(ed.checklist, "certidoes", cert) : {};
  const auto = { certidoes: autoCertidoes(cert, doss?.id) };
  const abaixo = ed && ed.aluguel > 0 && ed.aluguel < regras.locacaoMinimo;
  const total = ETAPAS_FUNIL.reduce((a, e) => a + e.itens.length, 0);
  // o checklist não prende o card numa coluna; ele só trava o contrato
  const falta = ed
    ? [
        ...(ed.proprietario.nome.trim() ? [] : ["Nome do proprietário"]),
        ...(ed.interessado.nome.trim() ? [] : ["Nome do interessado"]),
        ...(ed.aluguel > 0 ? [] : ["Valor do aluguel"]),
        ...itensAbertos(ETAPAS_FUNIL, check),
      ]
    : [];
  const existe = !!ed && dados.funil.some((f) => f.id === ed.id);

  const mover = (f: FunilLocacao, etapa: string) => {
    const n = { ...f, etapa, desde: hoje() };
    salvar("funil", n);
    if (ed?.id === f.id) setEd({ ...ed, etapa, desde: n.desde });
    registrar("Locação", `${f.imovel} foi para ${colunas.find((c) => c.id === etapa)?.nome.toLowerCase() ?? etapa}`);
  };

  const ativar = () => {
    if (!ed) return;
    const feito = acao().feito();
    salvar("contratos", {
      id: novoId(),
      codigo: `L${String(dados.contratos.length + 1).padStart(3, "0")}`,
      imovel: ed.imovel,
      endereco: ed.imovel,
      bairro: ed.bairro,
      proprietario: { ...ed.proprietario, pix: "" },
      inquilino: ed.interessado,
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
      garantia: "",
      garantiaVence: "",
      seguroVence: maisMeses(hoje(), 12),
      imoveisDoDono: 1 + dados.contratos.filter((c) => c.proprietario.nome === ed.proprietario.nome).length,
      multaPct: regras.multaPadrao,
      jurosMes: regras.jurosPadrao,
      status: "ativo",
      checklist: { documentos: feito, vistoria: feito, seguro: feito },
      saida: {},
      obs: ed.obs,
    });
    remover("funil", ed.id);
    registrar("Locação", `ativou o contrato de ${ed.imovel}`);
    avisar("Contrato criado em Contratos. Confira prazo, índice e garantia.");
    setEd(null);
  };

  const dossie = () => {
    if (!ed) return;
    const ja = dados.dossies.find((d) => d.origem === "locacao" && d.origemId === ed.id);
    if (ja) return window.location.assign(`/certidoes?d=${ja.id}`);
    const p: Parte = {
      id: novoId(),
      papel: "Inquilino",
      tipo: ed.interessado.doc.length > 11 ? "PJ" : "PF",
      nome: ed.interessado.nome,
      doc: ed.interessado.doc,
      nascimento: "",
      mae: "",
      matricula: "",
      inscricao: "",
    };
    const id = novoId();
    salvar("funil", ed);
    salvar("dossies", {
      id,
      titulo: `Pré-análise: ${ed.interessado.nome}`,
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
        area="LOCAÇÃO FUNIL"
        titulo="Funil de locação"
        texto={`Da qualificação ao contrato ativo. Aluguel mínimo de ${brl(regras.locacaoMinimo, false)}; análise e contrato em ${regras.prazoAnaliseHoras}h cada.`}
      >
        <Botao tom="cheio" onClick={() => setEd(novo(colunas[0]?.id ?? ""))}>
          <Plus size={16} /> Novo imóvel
        </Botao>
      </Cabecalho>
      {dados.funil.length === 0 && <Vazio>Nenhum imóvel no funil.</Vazio>}
      <Kanban
        quadro="locacao"
        // o card de um registro incompleto ganha os campos vazios em vez de derrubar a tela
        itens={dados.funil.map((f) => ({ ...novo(""), ...f }))}
        chave={(f) => f.id}
        coluna={(f) => f.etapa}
        rotulo={(f) => `${f.imovel}, ${colunas.find((c) => c.id === colunaDoCard(colunas, f.etapa))?.nome ?? ""}`}
        onMover={mover}
        onAbrir={setEd}
      >
        {(f) => (
          <>
            <span className="block font-medium leading-snug">{f.imovel}</span>
            <span className="block text-[12px] text-cinza">{f.interessado.nome || f.proprietario.nome}</span>
            <span className="mt-1.5 block tabular-nums">{brl(f.aluguel, false)}</span>
            <span className="mt-1.5 flex flex-wrap gap-1">
              {atrasado(f) && <Selo tom="erro">Fora do prazo</Selo>}
              {f.aluguel > 0 && f.aluguel < regras.locacaoMinimo && <Selo tom="alerta">Abaixo do mínimo</Selo>}
            </span>
          </>
        )}
      </Kanban>

      <Gaveta
        aberta={!!ed}
        titulo={ed?.imovel || "Novo imóvel"}
        sub={ed && colunas.find((c) => c.id === colunaDoCard(colunas, ed.etapa))?.nome}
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
                  salvar("funil", ed);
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
            <SeletorColuna quadro="locacao" valor={ed.etapa} onMuda={(etapa) => (existe ? mover(ed, etapa) : setEd({ ...ed, etapa }))} />
            {existe && <Finalizar quadro="locacao" coluna={ed.etapa} falta={falta} onFinalizar={ativar} texto="Tudo completo. O imóvel sai do funil e vira contrato." />}
            {abaixo && <Nota tom="alerta">Aluguel abaixo do mínimo de {brl(regras.locacaoMinimo, false)}. Pela regra de qualificação, este imóvel não entra.</Nota>}
            <Fita parte={total - itensAbertos(ETAPAS_FUNIL, check).length} total={total} rotulo="Checklist" />
            {ETAPAS_FUNIL.map((e) => (
              <div key={e.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide">{e.nome}</h3>
                  {e.id === "analise" && (
                    <span className="flex flex-wrap gap-2">
                      <Copiar
                        texto={`Olá, ${ed.interessado.nome.split(" ")[0]}. Para a pré-análise do imóvel ${ed.imovel}, preciso de: RG ou CNH, CPF, comprovante de endereço, comprovante de renda dos últimos 3 meses e certidão de estado civil.`}
                      >
                        Copiar pedido
                      </Copiar>
                      <Botao pequeno disabled={!ed.interessado.nome} onClick={dossie}>
                        Consultas e certidões
                      </Botao>
                    </span>
                  )}
                </div>
                <Itens itens={e.itens} check={check} auto={auto} onMuda={(checklist) => setEd({ ...ed, checklist })} />
              </div>
            ))}
            <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />
          </div>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Tirar este imóvel do funil?"
        texto="O cadastro desta locação será apagado."
        sim="Tirar do funil"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (ed) remover("funil", ed.id);
          setApaga(false);
          setEd(null);
        }}
      />
    </>
  );
}
