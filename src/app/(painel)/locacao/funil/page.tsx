"use client";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePosso } from "@/componentes/ficha";
import { CAMPOS_PESSOA, Formulario, type GrupoDef } from "@/componentes/formulario";
import { Finalizar, Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { useBusca } from "@/componentes/busca";
import { Abas, Botao, Busca, Cabecalho, Confirmar, Fita, Gaveta, Itens, Nota, Selo, Tabela, Vazio } from "@/componentes/ui";
import { useCarteira, useParam } from "@/componentes/uso";
import { agora, br, hoje } from "@/lib/datas";
import { brl, novoId } from "@/lib/formato";
import { ETAPAS_FUNIL, publicadosNoSite } from "@/lib/locacao";
import { abertos as itensAbertos, colunaDoCard } from "@/lib/quadro";
import { acao, useSarto } from "@/lib/store";
import type { ContratacaoLocacao, FunilLocacao } from "@/lib/tipos";
import { bate, daPessoa } from "@/lib/busca";

const GRUPOS: GrupoDef[] = [
  {
    grupo: "Imóvel",
    campos: [
      { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true },
      { k: "bairro", nome: "Bairro", col: 2 },
      { k: "aluguel", nome: "Aluguel", tipo: "dinheiro", col: 2 },
      { k: "codigo", nome: "Código no site", col: 2, dica: "Quando o imóvel aparece no site com este código, o card vai sozinho para No ar." },
    ],
  },
  { grupo: "Proprietário", campos: CAMPOS_PESSOA("proprietario") },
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

/** Captação de locação: do primeiro contato com o proprietário ao imóvel no ar */
export default function CaptacaoLocacao() {
  const { dados, regras } = useSarto();
  const { salvar, remover, avisar, registrar, feito } = acao();
  const pc = useParam("c");
  const [ed, setEd] = useState<FunilLocacao | null>(() => dados.funil.find((f) => f.id === pc) ?? null);
  const [aba, setAba] = useState<"quadro" | "noar">("quadro");
  const [apaga, setApaga] = useState(false);
  const colunas = useColunas("captacaoLocacao");
  const cards = dados.funil.map((f) => ({ ...novo(""), ...f }));
  const [q, setQ] = useBusca("/locacao/funil");
  const vistos = cards.filter((f) => bate(q, f.imovel, f.codigo, f.bairro, f.obs, ...daPessoa(f.proprietario), ...daPessoa(f.interessado)));
  const noQuadro = vistos.filter((f) => !f.noAr);
  const noAr = vistos.filter((f) => f.noAr).sort((a, b) => (b.noAr?.em ?? "").localeCompare(a.noAr?.em ?? ""));
  const emContrato = (f: FunilLocacao) => dados.contratacoes.find((c) => c.captacaoId === f.id);
  const abaixo = ed && ed.aluguel > 0 && ed.aluguel < regras.locacaoMinimo;
  const total = ETAPAS_FUNIL.reduce((a, e) => a + e.itens.length, 0);
  const falta = ed
    ? [...(ed.proprietario.nome.trim() ? [] : ["Nome do proprietário"]), ...(ed.aluguel > 0 ? [] : ["Valor do aluguel"]), ...itensAbertos(ETAPAS_FUNIL, ed.checklist)]
    : [];
  const existe = !!ed && dados.funil.some((f) => f.id === ed.id);
  const { carteira } = useCarteira();
  const gravaFunil = usePosso("funil", true);
  // publicado no site da Sarto: o card sai do quadro sozinho
  useEffect(() => {
    if (!gravaFunil || !carteira.length) return;
    const ids = publicadosNoSite(dados.funil, carteira);
    if (!ids.length) return;
    const em = agora();
    for (const f of dados.funil.filter((x) => ids.includes(x.id))) {
      salvar("funil", { ...f, noAr: { em, por: "Site da Sarto" } });
      registrar("Locação", `${f.imovel} apareceu no site com o código ${f.codigo}: foi para No ar`);
    }
    avisar(ids.length === 1 ? "1 imóvel já está no site e foi para No ar" : `${ids.length} imóveis já estão no site e foram para No ar`);
  }, [carteira, dados.funil, gravaFunil, salvar, registrar, avisar]);

  const mover = (f: FunilLocacao, etapa: string) => {
    const n = { ...f, etapa, desde: hoje() };
    salvar("funil", n);
    if (ed?.id === f.id) setEd({ ...ed, etapa, desde: n.desde });
    registrar("Locação", `${f.imovel} foi para ${colunas.find((c) => c.id === etapa)?.nome.toLowerCase() ?? etapa}`);
  };
  /** desfazer a mudança de coluna: o card volta inteiro, com a data em que tinha entrado na etapa */
  const voltar = (f: FunilLocacao) => {
    salvar("funil", f);
    if (ed?.id === f.id) setEd({ ...ed, etapa: f.etapa, desde: f.desde });
    registrar("Locação", `desfez: ${f.imovel} voltou para ${colunas.find((c) => c.id === f.etapa)?.nome.toLowerCase() ?? f.etapa}`);
  };

  const noArAgora = () => {
    if (!ed) return;
    salvar("funil", { ...ed, noAr: feito() });
    registrar("Locação", `captou ${ed.imovel}: imóvel no ar`);
    avisar("Imóvel no ar. Quando a proposta fechar, abra o contrato na aba No ar.");
    setEd(null);
  };

  /** A proposta fechou: nasce o card do funil de contrato com o imóvel e o proprietário */
  const propostaFechada = (f: FunilLocacao) => {
    const c: ContratacaoLocacao = {
      id: novoId(),
      imovel: f.imovel,
      bairro: f.bairro,
      codigo: f.codigo ?? "",
      proprietario: f.proprietario,
      inquilino: vazia,
      aluguel: f.aluguel,
      garantia: "",
      coluna: "proposta",
      entrouEm: agora(),
      checklist: {},
      drive: "",
      pareceres: [],
      captacaoId: f.id,
      docsSelecao: {},
      obs: "",
      criadoEm: hoje(),
    };
    salvar("contratacoes", c);
    registrar("Locação", `proposta fechada em ${f.imovel}: abriu o funil de contrato`);
    window.location.assign(`/locacao/contratacao?c=${encodeURIComponent(c.id)}`);
  };

  return (
    <>
      <Cabecalho
        area="LOCAÇÃO CAPTAÇÃO"
        titulo="Captação de locação"
        texto={`Do primeiro contato com o proprietário ao imóvel no ar. Aluguel mínimo de ${brl(regras.locacaoMinimo, false)}. A proposta fechada segue no funil de contrato.`}
      >
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/locacao/contratacao">
          Funil de contrato
        </Link>
        <Botao tom="cheio" onClick={() => setEd(novo(colunas[0]?.id ?? ""))}>
          <Plus size={16} /> Novo imóvel
        </Botao>
      </Cabecalho>
      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "quadro", nome: "Quadro", n: noQuadro.length },
          { id: "noar", nome: "No ar", n: noAr.length },
        ]}
      />
      {cards.length > 0 && (
        <div className="mb-4">
          <Busca valor={q} onMuda={setQ} placeholder="Imóvel, código, bairro ou proprietário" />
        </div>
      )}
      {aba === "quadro" && (
        <>
          {noQuadro.length === 0 && <Vazio>{q ? `Nenhum imóvel com “${q}” no quadro.` : "Nenhum imóvel em captação. Use Novo imóvel quando um proprietário quiser alugar."}</Vazio>}
          <Kanban
            quadro="captacaoLocacao"
            itens={noQuadro}
            chave={(f) => f.id}
            coluna={(f) => f.etapa}
            rotulo={(f) => `${f.imovel}, ${colunas.find((c) => c.id === colunaDoCard(colunas, f.etapa))?.nome ?? ""}`}
            onMover={mover}
            onVoltar={voltar}
            onAbrir={setEd}
          >
            {(f) => (
              <>
                <span className="block font-medium leading-snug">{f.imovel}</span>
                <span className="block text-[12px] text-cinza">{f.proprietario.nome}</span>
                <span className="mt-1.5 block tabular-nums">{brl(f.aluguel, false)}</span>
                {f.aluguel > 0 && f.aluguel < regras.locacaoMinimo && (
                  <span className="mt-1.5 flex">
                    <Selo tom="alerta">Abaixo do mínimo</Selo>
                  </span>
                )}
              </>
            )}
          </Kanban>
        </>
      )}
      {aba === "noar" &&
        (noAr.length === 0 ? (
          <Vazio>{q ? `Nenhum imóvel no ar com “${q}”.` : "Nenhum imóvel no ar. Ele chega aqui quando a captação termina na última coluna do quadro."}</Vazio>
        ) : (
          <Tabela className="md:min-w-[640px]">
            <thead>
              <tr>
                <th>Imóvel</th>
                <th>Proprietário</th>
                <th className="n">Aluguel</th>
                <th>No ar desde</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {noAr.map((f) => {
                const c = emContrato(f);
                return (
                  <tr key={f.id}>
                    <td>
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setEd(f)}>
                        {f.imovel}
                      </button>
                    </td>
                    <td>{f.proprietario.nome}</td>
                    <td className="n">{brl(f.aluguel, false)}</td>
                    <td>{br(f.noAr?.em)}</td>
                    <td className="text-right">
                      {c ? (
                        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={`/locacao/contratacao?c=${encodeURIComponent(c.id)}`}>
                          No funil de contrato
                        </Link>
                      ) : (
                        <Botao pequeno tom="cheio" onClick={() => propostaFechada(f)}>
                          Proposta fechada
                        </Botao>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tabela>
        ))}

      <Gaveta
        aberta={!!ed}
        titulo={ed?.imovel || "Novo imóvel"}
        sub={ed && (ed.noAr ? "No ar" : colunas.find((c) => c.id === colunaDoCard(colunas, ed.etapa))?.nome)}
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
                falta={[!ed.imovel && "imóvel"]}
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
            {!ed.noAr && (
              <>
                <SeletorColuna quadro="captacaoLocacao" valor={ed.etapa} onMuda={(etapa) => (existe ? mover(ed, etapa) : setEd({ ...ed, etapa }))} />
                {existe && <Finalizar quadro="captacaoLocacao" coluna={ed.etapa} falta={falta} onFinalizar={noArAgora} texto="Captação completa. O imóvel vai para a aba No ar." />}
              </>
            )}
            {ed.noAr && (
              <Nota tom="ok">
                No ar desde {br(ed.noAr.em)}, por {ed.noAr.por}.
              </Nota>
            )}
            {abaixo && <Nota tom="alerta">Aluguel abaixo do mínimo de {brl(regras.locacaoMinimo, false)}. Pela regra de qualificação, este imóvel não entra.</Nota>}
            <Fita parte={total - itensAbertos(ETAPAS_FUNIL, ed.checklist).length} total={total} rotulo="Checklist" />
            {ETAPAS_FUNIL.map((e) => (
              <div key={e.id}>
                <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">{e.nome}</h3>
                <Itens itens={e.itens} check={ed.checklist} onMuda={(checklist) => setEd({ ...ed, checklist })} />
              </div>
            ))}
            <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />
          </div>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Tirar este imóvel da captação?"
        texto="O cadastro desta captação será apagado."
        sim="Tirar da captação"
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
