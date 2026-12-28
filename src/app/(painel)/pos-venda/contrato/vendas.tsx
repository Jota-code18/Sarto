"use client";
import { FinanceiroLigado } from "@/componentes/financeiroLigado";
import { apagarAnexos } from "@/lib/arquivos";
import { MessageCircle, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FimDoContrato, Pareceres, PastaDrive } from "@/componentes/contrato";
import { AbaDossie } from "@/componentes/dossie";
import { CAMPOS_PESSOA, Formulario, type GrupoDef } from "@/componentes/formulario";
import { Finalizar, Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { useBusca } from "@/componentes/busca";
import {
  Abas,
  autoCertidoes,
  Botao,
  Busca,
  Cabecalho,
  Confirmar,
  Copiar,
  cx,
  estiloBotao,
  Fita,
  Gaveta,
  Itens,
  Nota,
  Numero,
  Numeros,
  Selo,
  Vazio,
  Tabela,
} from "@/componentes/ui";
import { useParam } from "@/componentes/uso";
import { cobrarCertidoes, comCertidoes, montarDossie, parteDoNegocio, resumoDossie } from "@/lib/certidoes";
import { agora, br, brHora, competencia, hoje } from "@/lib/datas";
import { nomeConta, TIPOS_VENDA, tipoDe } from "@/lib/financeiro";
import { atraso, COLUNA_ASSINATURA, checklistDoCard, darParecer, driveValido, ITENS_AUTOMATICOS, parecerAtual, pedidoDeDocumentos, podeFinalizar } from "@/lib/contratacao";
import { brl, linkWhats, novoId, num } from "@/lib/formato";
import {
  camposDaVenda,
  dividirComissao,
  ETAPAS_VENDA,
  emContrato,
  etapaDaVenda,
  faltaParaFechar,
  itensDaVenda,
  itensDoGrupo,
  pendenciasVenda,
  prazoPix,
  resumoNegociacao,
} from "@/lib/juridico";
import { colunaDoCard } from "@/lib/quadro";
import { pode, quemPode } from "@/lib/regras";
import { contasDaVenda } from "@/lib/repasses";
import { acao, useSarto } from "@/lib/store";
import type { ItemAuto } from "@/componentes/ui";
import type { Venda } from "@/lib/tipos";
import { bate, daPessoa } from "@/lib/busca";

const vazia = { nome: "", doc: "", tel: "", email: "" };

/**
 * Pós-captação (do anúncio à proposta) e funil de contrato de venda (da venda fechada ao
 * cartório): o mesmo card de venda, em dois quadros. A venda fechada na pós-captação passa
 * para o funil de contrato; a venda finaliza na assinatura e vai para Imóveis vendidos.
 */
export function PainelVendas({ fase }: { fase: "pos" | "contrato" }) {
  const { dados, regras, perfil } = useSarto();
  const { salvar, remover, avisar, registrar, varios, feito } = acao();
  const pv = useParam("v");
  const [ed, setEd] = useState<Venda | null>(() => dados.vendas.find((v) => v.id === pv) ?? null);
  const pAba = useParam("aba");
  const [aba, setAba] = useState<"etapas" | "dados" | "comissao" | "avisos" | "dossie">(pAba === "dossie" ? "dossie" : "etapas");
  const [apaga, setApaga] = useState(false);
  const colunasPos = useColunas("vendas");
  const colunasCon = useColunas("contratoVenda");
  const doQuadro = (v: Venda) => (emContrato(v) ? colunasCon : colunasPos);
  const colunaDe = (v: Venda) => colunaDoCard(doQuadro(v), emContrato(v) ? v.colunaContrato : v.coluna);
  const nomeColuna = (v: Venda) => doQuadro(v).find((c) => c.id === colunaDe(v))?.nome ?? "";

  const base = (): Venda => ({
    id: novoId(),
    imovel: "",
    imovelCod: "",
    vendedor: vazia,
    comprador: vazia,
    valor: 0,
    comissaoPct: regras.comissaoVenda,
    forma: "avista",
    financiado: 0,
    banco: "",
    sinal: 0,
    condicoes: "",
    corretorId: "",
    etapa: 1,
    desde: agora(),
    checklist: {},
    participantes: [],
    comissaoStatus: "calcular",
    avisos: [],
    obs: "",
    criadaEm: hoje(),
  });
  // venda nova na pós-captação entra no anúncio; no funil de contrato, já fechada
  const nova = (): Venda => (fase === "pos" ? { ...base(), coluna: colunasPos[0]?.id } : { ...base(), contrato: feito(), colunaContrato: colunasCon[0]?.id, entrouEm: agora() });
  const nomeCor = (id: string) => dados.corretores.find((c) => c.id === id)?.nome ?? "";
  const corTel = (id: string) => dados.corretores.find((c) => c.id === id)?.tel ?? "";
  const existe = !!ed && dados.vendas.some((v) => v.id === ed.id);
  const dossieDe = (id: string) => dados.dossies.find((d) => d.origem === "venda" && d.origemId === id);
  const dossie = ed ? dossieDe(ed.id) : undefined;
  // o item de certidões é marcado pelo dossiê: PDF guardado e dentro da validade
  const cert = cobrarCertidoes(dossie);
  const check = ed ? comCertidoes(checklistDoCard(ed), "certidoes", cert) : {};
  const parecer = ed ? parecerAtual(ed) : undefined;
  const auto: Record<string, ItemAuto> = {
    certidoes: autoCertidoes(cert),
    drive: {
      texto: driveValido(ed?.drive) ? "Pasta ligada ao card" : "Cole o link da pasta do Drive abaixo",
      regra: "O painel marca este item quando o card tem o link da pasta do Drive.",
    },
    parecer: {
      texto: parecer ? (parecer.aceita ? `Aceita por ${parecer.por}` : `Recusada por ${parecer.por}`) : "Parecer do jurídico pendente",
      regra: `O jurídico (${quemPode("parecer")}) aceita ou recusa a documentação no card.`,
      ...(parecer ? {} : { aviso: `Falta o parecer. Quem aceita ou recusa é o jurídico (${quemPode("parecer")}).` }),
    },
  };
  const minutas = ed ? dados.minutas.filter((m) => m.vendaId === ed.id) : [];
  // o checklist não prende o card numa coluna; ele só trava o fim
  const falta = ed
    ? pendenciasVenda(
        ed,
        dossie,
        minutas.some((m) => m.status === "liberada"),
      )
    : [];
  const fim = ed ? podeFinalizar(colunasCon, colunaDe(ed), falta) : { mostra: false, pode: false };
  const div = ed ? dividirComissao(ed, regras, nomeCor(ed.corretorId)) : null;
  /** a etapa é o andamento do checklist: o primeiro grupo com item aberto */
  const gravar = (v: Venda) => {
    const n = { ...v, etapa: etapaDaVenda(v, comCertidoes(checklistDoCard(v), "certidoes", cobrarCertidoes(dossieDe(v.id)))) };
    setEd(n);
    salvar("vendas", n);
  };

  const grupos: GrupoDef[] = [
    {
      grupo: "Negócio",
      campos: [
        { k: "imovel", nome: "Imóvel", col: 4, obrigatorio: true },
        { k: "imovelCod", nome: "Código", col: 2 },
        { k: "valor", nome: "Valor da venda", tipo: "dinheiro", col: 2, obrigatorio: true },
        { k: "comissaoPct", nome: "Comissão (%)", tipo: "numero", col: 2 },
        { k: "tipoVenda", nome: "Tipo de venda", tipo: "opcoes", col: 2, opcoes: TIPOS_VENDA },
        { k: "sinal", nome: "Sinal", tipo: "dinheiro", col: 2 },
        {
          k: "forma",
          nome: "Pagamento",
          tipo: "opcoes",
          col: 2,
          opcoes: [
            { id: "avista", nome: "À vista" },
            { id: "financiado", nome: "Financiado" },
            { id: "permuta", nome: "Com permuta" },
          ],
        },
        { k: "financiado", nome: "Valor financiado", tipo: "dinheiro", col: 2, se: (v) => v.forma === "financiado" },
        { k: "banco", nome: "Banco", col: 2, se: (v) => v.forma === "financiado" },
        { k: "corretorId", nome: "Corretor", tipo: "opcoes", col: 3, opcoes: [{ id: "", nome: "Escolha" }, ...dados.corretores.map((c) => ({ id: c.id, nome: c.nome }))] },
        { k: "criadaEm", nome: "Fechada em", tipo: "data", col: 3 },
        { k: "condicoes", nome: "Condições combinadas", tipo: "area", col: 6, dica: "Posse, móveis que ficam, prazo de chaves, permuta, o que foi prometido" },
      ],
    },
    { grupo: "Vendedor", campos: CAMPOS_PESSOA("vendedor", "Nome", true) },
    { grupo: "Comprador", campos: CAMPOS_PESSOA("comprador", "Nome", true) },
  ];

  const mover = (v: Venda, coluna: string) => {
    const nome = doQuadro(v).find((c) => c.id === coluna)?.nome ?? "";
    const onde = emContrato(v) ? { colunaContrato: coluna, entrouEm: agora() } : { coluna };
    const n = { ...v, ...onde, desde: agora(), avisos: [{ em: agora(), para: "Quadro", texto: `${v.imovel}: foi para ${nome}.` }, ...v.avisos] };
    salvar("vendas", n);
    if (ed?.id === v.id) setEd({ ...ed, ...onde, desde: n.desde, avisos: n.avisos });
    registrar(emContrato(v) ? "Contrato de venda" : "Pós-captação", `${v.imovel} foi para ${nome.toLowerCase()}`);
  };
  /** desfazer a mudança de coluna: o card volta inteiro, sem o aviso "foi para" que a mudança criou */
  const voltar = (v: Venda) => {
    salvar("vendas", v);
    if (ed?.id === v.id) setEd(v);
    const col = emContrato(v) ? v.colunaContrato : v.coluna;
    registrar(emContrato(v) ? "Contrato de venda" : "Pós-captação", `desfez: ${v.imovel} voltou para ${(doQuadro(v).find((c) => c.id === col)?.nome ?? "").toLowerCase()}`);
  };

  /** Proposta aceita: o card sai da pós-captação e entra no funil de contrato de venda */
  const fecharVenda = () => {
    if (!ed) return;
    gravar({ ...ed, contrato: feito(), colunaContrato: colunasCon[0]?.id, entrouEm: agora(), desde: agora() });
    registrar("Pós-captação", `fechou a venda de ${ed.imovel}: abriu o funil de contrato`);
    window.location.assign(`/pos-venda/contrato?v=${encodeURIComponent(ed.id)}`);
  };

  const finalizar = () => {
    if (!ed || !fim.pode) return;
    gravar({ ...ed, finalizada: feito() });
    registrar("Contrato de venda", `finalizou a venda de ${ed.imovel}`);
    avisar("Venda finalizada. Está em Imóveis vendidos; pagamento, comissão e cartório seguem no card.");
    setEd(null);
  };

  const parecerDo = (aceita: boolean, obs: string) => {
    if (!ed) return false;
    const n = darParecer(ed, aceita, obs, feito());
    if (!n) {
      avisar("Para recusar, escreva o que precisa ser feito.", "erro");
      return false;
    }
    gravar(n);
    const p = parecerAtual(n);
    registrar("Jurídico", `${aceita ? "aceitou" : "recusou"} a documentação da venda de ${ed.imovel}${aceita ? "" : `: ${p?.obs}`}`);
    avisar(aceita ? "Documentação aceita" : "Documentação recusada. O card mostra o que precisa ser feito.");
    return true;
  };

  /** Abre o dossiê da venda com o vendedor e o imóvel, já com as certidões a emitir */
  const abrirDossie = () => {
    if (!ed || dossie) return;
    const partes = [parteDoNegocio("Vendedor", ed.vendedor, novoId()), parteDoNegocio("Imóvel", { nome: ed.imovel }, novoId())];
    salvar("dossies", montarDossie({ titulo: ed.imovel, origem: "venda", origemId: ed.id, partes }, novoId));
    registrar("Certidões", `abriu dossiê de ${ed.imovel}`);
  };

  const gerarMinuta = () => {
    if (!ed) return;
    const modelo = ed.forma === "financiado" ? "mod_cv_financiado" : "mod_cv_avista";
    const m = dados.modelos.find((x) => x.id === modelo) ?? dados.modelos[0];
    if (!m) return avisar("Nenhum modelo cadastrado", "erro");
    const id = novoId();
    salvar("minutas", {
      id,
      titulo: `${m.nome}: ${ed.imovel}`,
      modeloId: m.id,
      vendaId: ed.id,
      campos: camposDaVenda(ed),
      texto: "",
      status: "rascunho",
      criadaEm: agora(),
      prazo: new Date(Date.now() + regras.prazoMinutaHoras * 36e5).toISOString(),
      notas: "",
    });
    window.location.assign(`/minutas?m=${id}`);
  };

  // o card de um registro incompleto ganha os campos vazios em vez de derrubar a tela
  const todas = dados.vendas.filter((v) => !v.finalizada).map((v) => ({ ...base(), ...v }));
  const abertas = todas.filter((v) => emContrato(v) === (fase === "contrato"));
  const [q, setQ] = useBusca(fase === "pos" ? "/pos-venda" : "/pos-venda/contrato");
  const vistas = abertas.filter((v) => bate(q, v.imovel, v.imovelCod, v.banco, v.obs, nomeCor(v.corretorId), ...daPessoa(v.vendedor), ...daPessoa(v.comprador)));
  const mes = dados.vendas.filter((v) => v.criadaEm.startsWith(competencia(hoje())));
  const textoAvisos = ed
    ? `${ed.imovel}: está em ${nomeColuna(ed)}.${ed.finalizada ? "" : ` No checklist, a vez é de ${ETAPAS_VENDA[ed.etapa - 1].quem}: ${ETAPAS_VENDA[ed.etapa - 1].nome.toLowerCase()}.`}`
    : "";

  return (
    <>
      <Cabecalho
        area={fase === "pos" ? "JURÍDICO PÓSCAPTAÇÃO" : "JURÍDICO CONTRATO DE VENDA"}
        titulo={fase === "pos" ? "Pós-captação" : "Funil de contrato de venda"}
        texto={
          fase === "pos"
            ? "Do imóvel anunciado à proposta. Quando a proposta é aceita, a venda segue no funil de contrato de venda."
            : `Da venda fechada ao cartório. Análise jurídica e minuta em ${regras.prazoAnaliseHoras}h cada. A venda finaliza na assinatura e vai para Imóveis vendidos.`
        }
      >
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={fase === "pos" ? "/pos-venda/contrato" : "/pos-venda"}>
          {fase === "pos" ? "Funil de contrato de venda" : "Pós-captação"}
        </Link>
        <Link className={estiloBotao()} href="/vendidos">
          Imóveis vendidos
        </Link>
        <Botao
          tom="cheio"
          onClick={() => {
            setEd(nova());
            setAba("dados");
          }}
        >
          <Plus size={16} /> {fase === "pos" ? "Novo imóvel" : "Nova venda fechada"}
        </Botao>
      </Cabecalho>
      <Numeros>
        <Numero valor={abertas.length} nome="Em andamento" />
        <Numero
          valor={brl(
            mes.reduce((a, v) => a + v.valor, 0),
            false,
          )}
          nome="VGV do mês"
          nota={`${mes.length} ${mes.length === 1 ? "venda" : "vendas"}`}
        />
        <Numero
          valor={brl(
            todas.filter((v) => v.comissaoStatus !== "lancada").reduce((a, v) => a + (v.valor * v.comissaoPct) / 100, 0),
            false,
          )}
          nome="Comissão a lançar"
        />
        <Numero valor={dados.vendas.filter((v) => prazoPix(v, regras)).length} nome="Pix pendente" nota={`prazo de ${regras.prazoPixHoras}h`} />
      </Numeros>

      {abertas.length === 0 && (
        <Vazio>
          {fase === "pos"
            ? "Nenhum imóvel no quadro. Ele entra quando a captação de venda é registrada ou pelo botão Novo imóvel."
            : "Nenhuma venda fechada. O card chega aqui quando a proposta é aceita na pós-captação."}
        </Vazio>
      )}
      {abertas.length > 0 && (
        <div className="mb-4">
          <Busca valor={q} onMuda={setQ} placeholder="Imóvel, código, comprador, vendedor ou corretor" />
        </div>
      )}
      {abertas.length > 0 && vistas.length === 0 && <Vazio>Nenhum card com “{q}”.</Vazio>}
      <Kanban
        quadro={fase === "pos" ? "vendas" : "contratoVenda"}
        itens={vistas}
        chave={(v) => v.id}
        coluna={colunaDe}
        rotulo={(v) => `${v.imovel}, ${nomeColuna(v)}`}
        onMover={mover}
        onVoltar={voltar}
        onAbrir={(v) => {
          setEd(v);
          setAba("etapas");
        }}
      >
        {(v) => {
          const its = itensDaVenda(v);
          const ck = comCertidoes(checklistDoCard(v), "certidoes", cobrarCertidoes(dossieDe(v.id)));
          const px = prazoPix(v, regras);
          const parada = Math.round((Date.now() - new Date(v.desde).getTime()) / 864e5);
          const h = fase === "contrato" ? atraso({ coluna: colunaDe(v), entrouEm: v.entrouEm }, regras.prazoAnaliseHoras, Date.now(), ETAPAS_VENDA) : null;
          const p = parecerAtual(v);
          return (
            <>
              <span className="block font-medium leading-snug">{v.imovel}</span>
              <span className="block text-[12px] text-cinza">{nomeCor(v.corretorId)}</span>
              <span className="my-1.5 block tabular-nums">{v.valor ? brl(v.valor, false) : "sem valor"}</span>
              {fase === "contrato" && <Fita parte={its.filter((i) => ck[i.id]).length} total={its.length} />}
              <span className="mt-1.5 flex flex-wrap gap-1">
                {h !== null && <Selo tom="erro">Passou {regras.prazoAnaliseHoras}h</Selo>}
                {p && !p.aceita && <Selo tom="erro">Recusada pelo jurídico</Selo>}
                {px && <Selo tom={px.vencido ? "erro" : "alerta"}>{px.vencido ? "Pix atrasado" : `Pix em ${px.horas}h`}</Selo>}
                {parada >= 7 && <Selo tom="erro">{parada} dias parada</Selo>}
                {v.comissaoStatus === "enviada" && <Selo tom="alerta">Espera OK</Selo>}
              </span>
            </>
          );
        }}
      </Kanban>

      <Gaveta
        larga
        aberta={!!ed}
        titulo={ed?.imovel || (fase === "pos" ? "Novo imóvel" : "Nova venda fechada")}
        sub={ed && [ed.valor ? brl(ed.valor) : "", nomeCor(ed.corretorId)].filter(Boolean).join(", ")}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {existe && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              {(aba === "dados" || !existe) && (
                <Botao
                  tom="cheio"
                  falta={[!ed.imovel && "imóvel"]}
                  onClick={() => {
                    if (!existe) registrar(emContrato(ed) ? "Contrato de venda" : "Pós-captação", `incluiu ${ed.imovel} no quadro`);
                    gravar(ed);
                    avisar("Salvo");
                    setAba("etapas");
                  }}
                >
                  Salvar
                </Botao>
              )}
            </>
          )
        }
      >
        {ed && (
          <>
            <Abas
              atual={aba}
              onMuda={setAba}
              itens={[
                { id: "etapas", nome: "Andamento" },
                { id: "dados", nome: "Negociação" },
                { id: "comissao", nome: "Comissão" },
                { id: "avisos", nome: "Avisos", n: ed.avisos.length || undefined },
                { id: "dossie", nome: "Dossiê" },
              ]}
            />
            {aba === "dossie" && (
              <AbaDossie
                ds={dossie}
                podeAbrir={!!existe && !!ed.vendedor.nome}
                aviso={!existe ? "Salve a negociação antes de abrir o dossiê." : "Preencha o nome do vendedor para abrir o dossiê."}
                onAbrir={abrirDossie}
                onLigar={(d) => {
                  salvar("dossies", { ...d, origem: "venda", origemId: ed.id });
                  avisar("Dossiê ligado a esta venda");
                }}
              />
            )}
            {aba === "etapas" && !existe && <Nota>Salve a negociação para começar o checklist.</Nota>}
            {aba === "etapas" && existe && !emContrato(ed) && !ed.finalizada && (
              <div className="space-y-5">
                <SeletorColuna quadro="vendas" valor={colunaDe(ed)} onMuda={(c) => mover(ed, c)} />
                <Finalizar
                  quadro="vendas"
                  coluna={colunaDe(ed)}
                  falta={faltaParaFechar(ed)}
                  onFinalizar={fecharVenda}
                  texto="Proposta aceita. A venda vai para o funil de contrato de venda, onde começa o checklist do contrato."
                />
                <Nota>O checklist do contrato (documentos, Drive, análise jurídica, minuta e assinatura) começa quando a venda fecha.</Nota>
              </div>
            )}
            {aba === "etapas" && existe && (emContrato(ed) || ed.finalizada) && (
              <div className="space-y-7">
                {ed.finalizada ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Selo tom="ok">
                      Finalizada em {br(ed.finalizada.em.slice(0, 10))} por {ed.finalizada.por}
                    </Selo>
                    <Botao
                      pequeno
                      onClick={() => {
                        gravar({ ...ed, finalizada: undefined });
                        registrar("Contrato de venda", `voltou ${ed.imovel} para o quadro`);
                      }}
                    >
                      Voltar ao quadro
                    </Botao>
                  </div>
                ) : (
                  <>
                    <SeletorColuna quadro="contratoVenda" valor={colunaDe(ed)} onMuda={(c) => mover(ed, c)} />
                    {atraso({ coluna: colunaDe(ed), entrouEm: ed.entrouEm }, regras.prazoAnaliseHoras, Date.now(), ETAPAS_VENDA) !== null && (
                      <Nota tom="erro">
                        {nomeColuna(ed)} passou do prazo de {regras.prazoAnaliseHoras}h (entrou em {brHora(ed.entrouEm ?? "")}).
                      </Nota>
                    )}
                    <FimDoContrato
                      {...fim}
                      falta={falta}
                      acao="Finalizar venda"
                      coluna={colunasCon.find((c) => c.id === COLUNA_ASSINATURA)?.nome ?? ""}
                      pronto="Contrato assinado. A venda vai para Imóveis vendidos; pagamento, comissão e cartório seguem no card."
                      onFinalizar={finalizar}
                    />
                  </>
                )}
                <ol className="flex gap-1" aria-label="Andamento do checklist">
                  {ETAPAS_VENDA.map((e) => (
                    <li
                      key={e.id}
                      className={cx("h-2 flex-1", itensDoGrupo(ed, e).every((i) => check[i.id]) ? "bg-carvao" : e.n === ed.etapa ? "bg-nevoa" : "bg-linha")}
                      title={e.nome}
                    />
                  ))}
                </ol>
                {ETAPAS_VENDA.map((e) => (
                  <div key={e.id}>
                    <h3 className="text-[13px] font-semibold uppercase tracking-wide">
                      {e.n}. {e.nome} <span className="font-normal normal-case tracking-normal text-cinza">com {e.quem}</span>
                    </h3>
                    <Itens
                      itens={itensDoGrupo(ed, e)}
                      check={check}
                      auto={auto}
                      pasta="venda"
                      anexos={ed.anexos}
                      onAnexos={(anexos, checklist) => gravar({ ...ed, anexos, checklist })}
                      onMuda={(n) => {
                        const checklist = Object.fromEntries(Object.entries(n).filter(([k]) => !ITENS_AUTOMATICOS.includes(k)));
                        const f = { ...ed, checklist };
                        if (checklist.assinado && !ed.assinadoEm) f.assinadoEm = agora();
                        if (!checklist.assinado) f.assinadoEm = undefined;
                        if (checklist.pix && !ed.pixEm) f.pixEm = agora();
                        if (!checklist.pix) f.pixEm = undefined;
                        gravar(f);
                      }}
                    />
                    <div className="mt-2 flex flex-wrap gap-2">
                      {e.id === "fechada" && (
                        <>
                          <Copiar texto={resumoNegociacao(ed, nomeCor(ed.corretorId))}>Copiar resumo</Copiar>
                          <a className={estiloBotao("linha", true)} href={`/imprimir?tipo=resumo&id=${ed.id}`} target="_blank" rel="noreferrer">
                            Abrir para imprimir
                          </a>
                        </>
                      )}
                      {e.id === "documentacao" && (
                        <>
                          <Copiar texto={pedidoDeDocumentos("vendedor", ed.vendedor.nome, ed.imovel)}>Copiar pedido ao vendedor</Copiar>
                          <Copiar texto={pedidoDeDocumentos("comprador", ed.comprador.nome, ed.imovel)}>Copiar pedido ao comprador</Copiar>
                        </>
                      )}
                      {e.id === "completa" && (
                        <Botao pequeno onClick={() => setAba("dossie")}>
                          Dossiê de certidões
                        </Botao>
                      )}
                      {e.id === "minuta" && (
                        <Botao pequeno onClick={gerarMinuta}>
                          Gerar minuta
                        </Botao>
                      )}
                      {e.id === "pagamento" && (
                        <Botao pequeno onClick={() => setAba("comissao")}>
                          Ver comissão
                        </Botao>
                      )}
                    </div>
                    {e.id === "drive" && <PastaDrive link={ed.drive} onLigar={(drive) => gravar({ ...ed, drive, driveEm: feito() })} />}
                    {e.id === "analise" && <Pareceres origem="venda" pareceres={ed.pareceres} onParecer={parecerDo} />}
                    {e.id === "pagamento" && prazoPix(ed, regras) && (
                      <p className={cx("mt-2", prazoPix(ed, regras)?.vencido ? "text-erro" : "text-alerta")}>
                        {prazoPix(ed, regras)?.vencido ? `Pix atrasado há ${-(prazoPix(ed, regras)?.horas ?? 0)}h.` : `Pix deve entrar em até ${prazoPix(ed, regras)?.horas}h.`}
                      </p>
                    )}
                  </div>
                ))}
                {dossie && (
                  <div className="rounded-[var(--radius-cartao)] bg-linho p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">
                        Certidões: {resumoDossie(dossie.certidoes).prontas} de {resumoDossie(dossie.certidoes).total}
                      </p>
                      <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => setAba("dossie")}>
                        Abrir dossiê
                      </button>
                    </div>
                    <p className="text-[13px] text-cinza">
                      Parecer: {{ a_analisar: "a analisar", liberado: "liberado", com_ressalva: "com ressalva", travado: "travado" }[dossie.risco]}
                      {dossie.revisao && ` por ${dossie.revisao.por}`}
                    </p>
                  </div>
                )}
                {minutas.length > 0 && (
                  <div className="rounded-[var(--radius-cartao)] bg-linho p-4">
                    {minutas.map((m) => (
                      <p key={m.id} className="flex flex-wrap justify-between gap-2">
                        <span>{m.titulo}</span>
                        <Link href={`/minutas?m=${m.id}`} className="underline underline-offset-4">
                          {{ rascunho: "Rascunho", em_revisao: "Com a Gabi", ajustar: "Ajustar", liberada: "Liberada" }[m.status]}
                        </Link>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
            {aba === "dados" && <Formulario grupos={grupos} valor={ed} onMuda={setEd} />}
            {aba === "comissao" && existe && <FinanceiroLigado por="vendaId" id={ed.id} />}
            {aba === "comissao" && div && (
              <div className="space-y-5">
                <p className="text-[28px] font-light tabular-nums">{brl(div.total)}</p>
                <Tabela>
                  <thead>
                    <tr>
                      <th>Quem</th>
                      <th>Papel</th>
                      <th className="n">%</th>
                      <th className="n">Valor</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {div.linhas.map((l) => {
                      const i = ed.participantes.findIndex((p) => !l.fixo && p.nome === l.nome && p.papel === l.papel);
                      return (
                        <tr key={l.nome + l.papel + l.pct}>
                          <td className="font-medium">{l.nome}</td>
                          <td>{l.papel}</td>
                          <td className="n">{num(l.pct, 2)}</td>
                          <td className="n">{brl(l.valor)}</td>
                          <td className="w-10">
                            {i >= 0 && (
                              <button type="button" aria-label={`Remover ${l.nome}`} onClick={() => gravar({ ...ed, participantes: ed.participantes.filter((_, j) => j !== i) })}>
                                <Trash2 size={15} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Tabela>
                {!div.valido && <Nota tom="erro">A soma passa de 100%. Reveja os participantes.</Nota>}
                {dados.contasPagar.some((c) => c.vendaId === ed.id) && (
                  <section>
                    <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">No financeiro</h3>
                    <ul className="divide-y divide-linha text-[14px]">
                      {dados.contasPagar
                        .filter((c) => c.vendaId === ed.id)
                        .map((c) => (
                          <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                            <span>
                              {tipoDe(c) === "pagar" ? "A pagar" : "A receber"}: {nomeConta(c)}
                              {c.formaReceber && <span className="text-cinza"> · {c.formaReceber}</span>}
                            </span>
                            <span className="tabular-nums">
                              {brl(c.valor)} {c.pagoEm ? <Selo tom="ok">{tipoDe(c) === "pagar" ? "Paga" : "Recebida"}</Selo> : <Selo>Em aberto</Selo>}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
                <NovoParticipante onIncluir={(p) => gravar({ ...ed, participantes: [...ed.participantes, p] })} />
                <div className="flex flex-wrap items-center gap-2 border-t border-linha pt-4">
                  {ed.comissaoStatus === "calcular" && (
                    <Botao
                      tom="cheio"
                      falta={existe ? !div.valido && "A soma passa de 100%. Reveja os participantes." : "Salve a venda antes de enviar o relatório."}
                      onClick={() => {
                        gravar({ ...ed, comissaoStatus: "enviada", checklist: { ...ed.checklist, relatorio: feito() } });
                        registrar("Comissão", `enviou relatório de ${brl(div.total)} (${ed.imovel})`);
                        avisar("Relatório enviado para o OK do Pedro");
                      }}
                    >
                      Enviar relatório ao Pedro
                    </Botao>
                  )}
                  {ed.comissaoStatus === "enviada" && (
                    <>
                      <Selo tom="alerta">Espera OK do Pedro</Selo>
                      <Botao
                        tom="cheio"
                        disabled={!pode(perfil, "comissao")}
                        title={pode(perfil, "comissao") ? undefined : `Quem aprova: ${quemPode("comissao")}`}
                        onClick={() => {
                          const f = feito();
                          gravar({ ...ed, comissaoStatus: "aprovada", comissaoAprovada: f, checklist: { ...ed.checklist, ok: f } });
                          registrar("Comissão", `aprovou ${brl(div.total)} (${ed.imovel})`);
                        }}
                      >
                        Dar OK
                      </Botao>
                    </>
                  )}
                  {ed.comissaoStatus === "aprovada" && (
                    <>
                      <Selo tom="ok">OK de {ed.comissaoAprovada?.por}</Selo>
                      <Botao
                        tom="cheio"
                        disabled={perfil !== "locacao" && perfil !== "socios"}
                        onClick={() => {
                          gravar({ ...ed, comissaoStatus: "lancada", checklist: { ...ed.checklist, lancada: feito() } });
                          // a comissão inteira a receber, ligada à venda, e o repasse de cada um a pagar
                          const { receber, repasses } = contasDaVenda(ed, regras, nomeCor(ed.corretorId), hoje());
                          varios("contasPagar", [receber, ...repasses]);
                          registrar("Comissão", `lançou a comissão de ${ed.imovel} no financeiro (vendas)`);
                          avisar(`Lançada no financeiro: ${brl(receber.valor)} a receber e ${repasses.length} repasses a pagar`);
                        }}
                      >
                        Lançar no financeiro
                      </Botao>
                    </>
                  )}
                  {ed.comissaoStatus === "lancada" && <Selo tom="ok">Lançada</Selo>}
                  {ed.comissaoStatus === "lancada" && (
                    <Link className="inline-flex min-h-11 items-center text-[13px] underline underline-offset-4" href="/financeiro">
                      Ver no financeiro
                    </Link>
                  )}
                  {existe && (
                    <a className={estiloBotao()} href={`/imprimir?tipo=comissao&id=${ed.id}`} target="_blank" rel="noreferrer">
                      Relatório
                    </a>
                  )}
                </div>
              </div>
            )}
            {aba === "avisos" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    { n: "Corretor", t: corTel(ed.corretorId) },
                    { n: "Vendedor", t: ed.vendedor.tel },
                    { n: "Comprador", t: ed.comprador.tel },
                  ].map((x) => (
                    <a
                      key={x.n}
                      className={cx(estiloBotao("linha", true), !x.t && "pointer-events-none opacity-45")}
                      href={linkWhats(x.t, textoAvisos)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => gravar({ ...ed, avisos: [{ em: agora(), para: x.n, texto: textoAvisos }, ...ed.avisos] })}
                    >
                      <MessageCircle size={15} /> Avisar {x.n.toLowerCase()}
                    </a>
                  ))}
                </div>
                {ed.avisos.length === 0 ? (
                  <Vazio>Os avisos e as mudanças de coluna ficam registrados aqui.</Vazio>
                ) : (
                  <ul className="divide-y divide-linha">
                    {ed.avisos.map((a) => (
                      <li key={a.em + a.para} className="flex gap-4 py-2">
                        <span className="shrink-0 tabular-nums text-cinza">{brHora(a.em)}</span>
                        <span>
                          <b className="font-medium">{a.para}:</b> {a.texto}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir esta venda?"
        texto="O andamento e a comissão desta venda serão apagados. O dossiê de certidões continua."
        sim="Excluir venda"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (ed) {
            apagarAnexos(ed.anexos);
            remover("vendas", ed.id);
          }
          setApaga(false);
          setEd(null);
        }}
      />
    </>
  );
}

function NovoParticipante({ onIncluir }: { onIncluir: (p: { nome: string; papel: string; pct: number }) => void }) {
  const [p, setP] = useState({ nome: "", papel: "", pct: 0 });
  return (
    <div className="rounded-[var(--radius-cartao)] bg-linho p-4">
      <Formulario
        grupos={[
          {
            grupo: "Outro participante",
            campos: [
              { k: "nome", nome: "Nome", col: 2 },
              { k: "papel", nome: "Papel", col: 2, dica: "Ex.: indicação, parceria" },
              { k: "pct", nome: "% da comissão", tipo: "numero", col: 2 },
            ],
          },
        ]}
        valor={p}
        onMuda={setP}
      />
      <Botao
        className="mt-3"
        pequeno
        falta={[!p.nome && "nome", !p.pct && "% da comissão"]}
        onClick={() => {
          onIncluir(p);
          setP({ nome: "", papel: "", pct: 0 });
        }}
      >
        Incluir
      </Botao>
    </div>
  );
}
