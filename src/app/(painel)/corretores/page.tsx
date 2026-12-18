"use client";
import { useRascunho } from "@/componentes/rascunho";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FichaRH, fichaVazia, usePosso } from "@/componentes/ficha";
import { Formulario, type GrupoDef, obrigatoriosVazios } from "@/componentes/formulario";
import { useBusca } from "@/componentes/busca";
import { Abas, Botao, Busca, Cabecalho, Confirmar, Copiar, Esqueleto, Fita, Gaveta, Itens, Nota, Numero, Numeros, Selo, Vazio } from "@/componentes/ui";
import { apagarAnexos } from "@/lib/arquivos";
import { CHECK_CORRETOR, TOTAL_CHECK_CORRETOR } from "@/lib/comercial";
import { br, diasEntre, hoje } from "@/lib/datas";
import { brl, mascaraTel, novoId } from "@/lib/formato";
import { acharNoJetimob, type CorretorJetimob, corretoresParaTrazer, type ImovelJetimob, soNumeros } from "@/lib/jetimob";
import { acao, useSarto } from "@/lib/store";
import type { Corretor, Ficha } from "@/lib/tipos";
import { bate } from "@/lib/busca";

const GRUPOS: GrupoDef[] = [
  {
    grupo: "Cadastro",
    campos: [
      { k: "nome", nome: "Nome", col: 6, obrigatorio: true },
      { k: "tel", nome: "WhatsApp", tipo: "tel", col: 3 },
      { k: "email", nome: "E-mail", tipo: "email", col: 3 },
      { k: "creci", nome: "CRECI", col: 2, obrigatorio: true, dica: "Número; a cópia vai no checklist" },
      { k: "nascimento", nome: "Nascimento", tipo: "data", col: 2 },
      { k: "gestor", nome: "Gestor", col: 2 },
      { k: "comissao", nome: "Comissão (%)", tipo: "numero", col: 2, dica: "Só se fugir da regra da Sarto." },
      { k: "redes", nome: "Instagram e redes", col: 2 },
      { k: "entrada", nome: "Entrada", tipo: "data", col: 2 },
      { k: "saida", nome: "Saída", tipo: "data", col: 2, se: (v) => v.status === "inativo" },
      {
        k: "status",
        nome: "Situação",
        tipo: "opcoes",
        col: 6,
        opcoes: [
          { id: "entrando", nome: "Em cadastro" },
          { id: "ativo", nome: "Ativo" },
          { id: "inativo", nome: "Inativo" },
        ],
      },
      { k: "obs", nome: "Observações", tipo: "area", col: 6, linhas: 3, dica: "CPF, endereço, banco e documentos vão na ficha de RH, que só o RH vê." },
    ],
  },
];
const novo = (): Corretor => ({ id: novoId(), nome: "", tel: "", email: "", creci: "", entrada: hoje(), status: "entrando", checklist: {}, obs: "" });

type Jetimob = { corretores: CorretorJetimob[]; imoveis: ImovelJetimob[] } | { erro: string } | null;
let guardado: Jetimob = null;
/** Corretores e imóveis do JetImob, pela rota do servidor (a chave não sai de lá) */
function useJetimob() {
  const [j, setJ] = useState<Jetimob>(guardado);
  useEffect(() => {
    if (guardado && !("erro" in guardado)) return;
    let vivo = true;
    fetch("/api/jetimob", { cache: "no-store" })
      .then(async (r) => {
        const x = await r.json().catch(() => ({}));
        return r.ok ? x : { erro: x.erro ?? "Não consegui ler o JetImob" };
      })
      .catch(() => ({ erro: "Sem conexão com o servidor" }))
      .then((x) => {
        guardado = x;
        if (vivo) setJ(x);
      });
    return () => {
      vivo = false;
    };
  }, []);
  return j;
}

const valorImovel = (i: ImovelJetimob) => [i.venda && `venda ${brl(i.venda, false)}`, i.locacao && `aluguel ${brl(i.locacao, false)}`].filter(Boolean).join(", ");

function DoJetimob({ ed, onMuda, jet, usados }: { ed: Corretor; onMuda: (c: Corretor) => void; jet: Jetimob; usados: Set<string> }) {
  if (!jet) return <Esqueleto linhas={2} cartao={false} />;
  if ("erro" in jet) return <Nota>{jet.erro}. Os imóveis de cada corretor aparecem aqui quando o JetImob responder.</Nota>;
  const achado = acharNoJetimob(ed, jet.corretores);
  const ligado = ed.jetimobId ? jet.corretores.find((c) => c.id === ed.jetimobId) : undefined;
  const imoveis = ligado ? jet.imoveis.filter((i) => i.corretorId === ligado.id) : [];
  const livres = jet.corretores.filter((c) => !usados.has(c.id) || c.id === ed.jetimobId);
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[13px] font-medium">Corretor no JetImob</span>
        <select className="campo" value={ed.jetimobId ?? ""} onChange={(e) => onMuda({ ...ed, jetimobId: e.target.value || undefined })}>
          <option value="">Não ligado</option>
          {livres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
              {c.email ? ` (${c.email})` : ""}
            </option>
          ))}
        </select>
      </label>
      {!ligado && achado && !usados.has(achado.id) && (
        <Botao pequeno onClick={() => onMuda({ ...ed, jetimobId: achado.id })}>
          Ligar a {achado.nome}, do JetImob
        </Botao>
      )}
      {ligado && (!ed.tel || !ed.email || !ed.creci) && (
        <Botao pequeno onClick={() => onMuda({ ...ed, tel: ed.tel || ligado.tel, email: ed.email || ligado.email, creci: ed.creci || ligado.creci, nome: ed.nome || ligado.nome })}>
          Completar com os dados do JetImob
        </Botao>
      )}
      {ligado && (
        <div>
          <p className="mb-2 text-[13px] text-cinza">
            {imoveis.length === 0
              ? "Nenhum imóvel captado por ele no JetImob."
              : `${imoveis.length} ${imoveis.length === 1 ? "imóvel captado" : "imóveis captados"} por ele no JetImob.`}
          </p>
          {imoveis.length > 0 && (
            <ul className="max-h-72 divide-y divide-linha overflow-y-auto rounded-[var(--radius-cartao)] border border-linha">
              {imoveis.map((i) => (
                <li key={i.id} className="px-3 py-2 text-[13px]">
                  <span className="block font-medium">
                    {i.codigo && `${i.codigo}: `}
                    {i.titulo || i.tipo || "Imóvel"}
                  </span>
                  <span className="block text-cinza">{[i.bairro, i.contrato, valorImovel(i)].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default function Corretores() {
  const { dados } = useSarto();
  const { salvar, remover, avisar, registrar, varios } = acao();
  const [ed, setEd] = useState<Corretor | null>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const veRH = usePosso("fichas", true);
  const jet = useJetimob();
  const usados = new Set(dados.corretores.flatMap((c) => (c.jetimobId && c.id !== ed?.id ? [c.jetimobId] : [])));
  const abrir = (c: Corretor | null) => {
    setEd(c);
    setFicha(c && veRH ? (dados.fichas.find((f) => f.id === c.id) ?? fichaVazia(c.id)) : null);
  };
  const imoveisDe = (c: Corretor) => (jet && "imoveis" in jet && c.jetimobId ? jet.imoveis.filter((i) => i.corretorId === c.jetimobId).length : null);
  const semPainel = jet && "corretores" in jet ? jet.corretores.filter((j) => !dados.corretores.some((c) => c.jetimobId === j.id || acharNoJetimob(c, [j]))) : [];
  const paraTrazer = jet && "corretores" in jet ? corretoresParaTrazer(jet.corretores, dados.corretores) : [];
  const trazerTodos = () => {
    varios(
      "corretores",
      paraTrazer.map((j) => ({ ...novo(), nome: j.nome, email: j.email, tel: soNumeros(j.tel), creci: j.creci, jetimobId: j.id, status: "ativo" as const })),
    );
    registrar("Corretores", `trouxe ${paraTrazer.length} corretores do JetImob`);
    avisar(`${paraTrazer.length === 1 ? "1 corretor trazido" : `${paraTrazer.length} corretores trazidos`} do JetImob`);
    setAba("ativo");
  };
  const [aba, setAba] = useState<"entrando" | "ativo" | "inativo">("entrando");
  const [apaga, setApaga] = useState(false);
  const por = (s: Corretor["status"]) => dados.corretores.filter((c) => c.status === s);
  const [q, setQ] = useBusca("/corretores");
  const daAba = por(aba).filter((c) => bate(q, c.nome, c.creci, c.tel, c.email, c.gestor, c.obs));
  const todos = CHECK_CORRETOR.flatMap((g) => g.itens);
  const pedido = (c: Corretor) =>
    `Olá, ${c.nome.split(" ")[0]}. Seja bem-vindo(a) à Sarto. Para concluir a sua entrada preciso de: documento com foto, comprovante de endereço, dados bancários, ${c.creci ? `cópia do CRECI ${c.creci}` : "número e cópia do CRECI"} e uma foto para os perfis.`;

  const avisoRascunho = useRascunho("corretor", ed, setEd, dados.corretores);
  return (
    <>
      <Cabecalho area="COMERCIAL CORRETORES" titulo="Corretores" texto="Entrada de corretor com um responsável para cada item.">
        <Botao tom="cheio" onClick={() => abrir(novo())}>
          <Plus size={16} /> Novo corretor
        </Botao>
      </Cabecalho>
      {semPainel.length > 0 && (
        <Nota>
          {semPainel.length === 1 ? "1 corretor do JetImob ainda não está" : `${semPainel.length} corretores do JetImob ainda não estão`} no painel:{" "}
          {semPainel.map((j, i) => (
            <span key={j.id}>
              {i > 0 && ", "}
              <button
                type="button"
                className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
                onClick={() => abrir({ ...novo(), nome: j.nome, email: j.email, tel: j.tel, creci: j.creci, jetimobId: j.id, status: "ativo" })}
              >
                {j.nome}
              </button>
            </span>
          ))}
          .
          {paraTrazer.length > 0 && (
            <span className="mt-2 block">
              <Botao pequeno onClick={trazerTodos}>
                Trazer {paraTrazer.length === 1 ? "o corretor" : `os ${paraTrazer.length} corretores`} do JetImob
              </Botao>
            </span>
          )}
        </Nota>
      )}
      <Numeros>
        <Numero valor={por("ativo").length} nome="Ativos" />
        <Numero valor={por("entrando").length} nome="Em cadastro" />
        <Numero valor={por("entrando").reduce((a, c) => a + todos.filter((i) => !c.checklist[i.id] && i.quem === "Igor").length, 0)} nome="Itens com o Igor" />
        <Numero valor={por("entrando").reduce((a, c) => a + todos.filter((i) => !c.checklist[i.id] && i.quem === "Yan").length, 0)} nome="Itens com o marketing" />
      </Numeros>
      <Abas
        atual={aba}
        onMuda={setAba}
        itens={[
          { id: "entrando", nome: "Em cadastro", n: por("entrando").length },
          { id: "ativo", nome: "Ativos", n: por("ativo").length },
          { id: "inativo", nome: "Inativos", n: por("inativo").length },
        ]}
      />
      <div className="mb-4">
        <Busca valor={q} onMuda={setQ} placeholder="Nome, CRECI, telefone ou e-mail" />
      </div>
      {daAba.length === 0 ? (
        <Vazio>{q ? `Ninguém com “${q}” nesta aba.` : "Ninguém aqui."}</Vazio>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {daAba.map((c) => {
            const n = todos.filter((i) => c.checklist[i.id]).length;
            const leads = dados.leads.filter((l) => l.corretorId === c.id);
            return (
              <button key={c.id} type="button" onClick={() => abrir(c)} className="rounded-[var(--radius-cartao)] bg-linho p-5 text-left hover:bg-linha">
                <span className="flex items-start justify-between gap-3">
                  <span className="text-[16px] font-semibold">{c.nome}</span>
                  {aba === "entrando" && diasEntre(c.entrada, hoje()) > 10 && <Selo tom="erro">{diasEntre(c.entrada, hoje())} dias</Selo>}
                </span>
                <span className="mb-3 block text-[13px] text-cinza">{[c.creci && `CRECI ${c.creci}`, mascaraTel(c.tel)].filter(Boolean).join(", ") || "Sem contato"}</span>
                {aba === "ativo" ? (
                  <span className="grid grid-cols-4 gap-2 text-[13px]">
                    <span>
                      <b className="block text-[20px] font-light">{leads.length}</b>leads
                    </span>
                    <span>
                      <b className="block text-[20px] font-light">{dados.captacoes.filter((x) => x.corretorId === c.id).length}</b>captações
                    </span>
                    <span>
                      <b className="block text-[20px] font-light">{dados.vendas.filter((x) => x.corretorId === c.id).length}</b>vendas
                    </span>
                    <span>
                      <b className="block text-[20px] font-light">{imoveisDe(c) ?? "–"}</b>no JetImob
                    </span>
                  </span>
                ) : (
                  <Fita parte={n} total={TOTAL_CHECK_CORRETOR} rotulo="Entrada" />
                )}
              </button>
            );
          })}
        </div>
      )}

      <Gaveta
        aberta={!!ed}
        titulo={ed?.nome || "Novo corretor"}
        sub={ed && `Entrada em ${br(ed.entrada)}`}
        onFecha={() => abrir(null)}
        rodape={
          ed && (
            <>
              {dados.corretores.some((c) => c.id === ed.id) && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              <Copiar texto={pedido(ed)} pequeno={false}>
                Copiar pedido de documentos
              </Copiar>
              <Botao
                tom="cheio"
                disabled={!ed.nome}
                onClick={() => {
                  const falta = obrigatoriosVazios(
                    GRUPOS.flatMap((g) => g.campos),
                    ed,
                  );
                  if (falta.length) return avisar(`Falta: ${falta.join(", ")}`, "erro");
                  const antes = dados.corretores.find((c) => c.id === ed.id);
                  const completo = todos.every((i) => ed.checklist[i.id]);
                  const status = ed.status === "entrando" && completo ? "ativo" : ed.status;
                  salvar("corretores", { ...ed, status });
                  if (ficha && veRH) salvar("fichas", ficha);
                  if (!antes) registrar("Corretores", `cadastrou ${ed.nome}`);
                  if (status === "ativo" && antes?.status === "entrando") registrar("Corretores", `concluiu a entrada de ${ed.nome}`);
                  avisar(status !== ed.status ? "Entrada concluída: corretor ativo" : "Corretor salvo");
                  abrir(null);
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
          <div className="space-y-7">
            <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />
            <Fita parte={todos.filter((i) => ed.checklist[i.id]).length} total={TOTAL_CHECK_CORRETOR} rotulo="Checklist de entrada" />
            {CHECK_CORRETOR.map((g) => (
              <div key={g.grupo}>
                <h3 className="text-[13px] font-semibold uppercase tracking-wide">{g.grupo}</h3>
                <Itens
                  itens={g.itens}
                  check={ed.checklist}
                  onMuda={(checklist) => setEd({ ...ed, checklist })}
                  pasta="doc"
                  anexos={ficha?.anexos}
                  onAnexos={
                    ficha
                      ? (anexos, checklist) => {
                          setFicha({ ...ficha, anexos });
                          setEd({ ...ed, checklist });
                        }
                      : undefined
                  }
                />
              </div>
            ))}
            {ficha && <FichaRH valor={ficha} onMuda={setFicha} />}
            <section>
              <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Imóveis do JetImob</h3>
              <DoJetimob ed={ed} onMuda={setEd} jet={jet} usados={usados} />
            </section>
          </div>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir este corretor?"
        texto="Se ele só saiu da equipe, prefira mudar a situação para Inativo: assim o histórico de leads e vendas continua com nome."
        sim="Excluir corretor"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (ed) {
            remover("corretores", ed.id);
            const f = dados.fichas.find((x) => x.id === ed.id);
            // apagar é apagar: a ficha e os arquivos dela saem junto
            if (f && veRH) {
              apagarAnexos(f.anexos);
              remover("fichas", f.id);
            }
          }
          setApaga(false);
          abrir(null);
        }}
      />
    </>
  );
}
