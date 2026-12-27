"use client";
import { Download, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Contato, FotoAnuncio, LinkPortal } from "@/componentes/anuncio";
import { BotoesCaptar } from "@/componentes/captar";
import { useColeta, VarrerPortais } from "@/componentes/coleta";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import {
  Abas,
  Barras,
  Botao,
  Busca,
  Cabecalho,
  Cartao,
  Confirmar,
  Copiar,
  cx,
  Escolha,
  estiloBotao,
  Gaveta,
  ListaInfo,
  Nota,
  Numero,
  Numeros,
  Selo,
  Vazio,
  Tabela,
} from "@/componentes/ui";
import { useCarteira } from "@/componentes/uso";
import { useBusca } from "@/componentes/busca";
import { br, diasEntre, hoje, prazo, segundaDe } from "@/lib/datas";
import { baixarArquivo, brl, csv, linkWhats, mascaraTel, num, semAcento } from "@/lib/formato";
import { linkSeguro } from "@/lib/protecao";
import { acao, useSarto } from "@/lib/store";
import type { Anuncio, Captacao } from "@/lib/tipos";
import { EMPREENDIMENTOS } from "@/lib/empreendimentos";
import { type Grupo, MODELOS, melhorContato, montarGrupos, PORTAIS_BUSCA, type PedidoBusca, type PortalBusca, precoM2 } from "@/lib/varredura";

const PORTAIS = ["ZAP Imóveis", "Viva Real", "OLX", "62imóveis"];
const STATUS: Record<Anuncio["status"], string> = { abordar: "Abordar", contatado: "Contatado", captado: "Captado", descartado: "Descartado" };
type Aba = "varredura" | "sarto";
type Sinal = "" | "ultima" | "novo" | "dono" | "baixou" | "parado" | "estranho";
/** as rodadas da última busca ficam no aparelho: voltar à tela ainda mostra o que ela trouxe */
const CHAVE_ULTIMA = "sarto-varredura-ultima";

const GRUPOS: GrupoDef[] = [
  {
    grupo: "",
    campos: [
      { k: "portal", nome: "Portal", tipo: "opcoes", opcoes: PORTAIS, col: 3 },
      { k: "tipo", nome: "Tipo", tipo: "opcoes", opcoes: ["Casa", "Casa em condomínio", "Sobrado", "Apartamento", "Cobertura", "Lote", "Comercial", "Rural"], col: 3 },
      { k: "url", nome: "Link do anúncio", col: 6 },
      { k: "titulo", nome: "Título", col: 6, obrigatorio: true },
      { k: "bairro", nome: "Bairro ou condomínio", col: 4 },
      { k: "cidade", nome: "Cidade", col: 2 },
      { k: "preco", nome: "Preço", tipo: "dinheiro", col: 3 },
      { k: "precoAnterior", nome: "Preço anterior", tipo: "dinheiro", col: 3 },
      { k: "area", nome: "Área (m²)", tipo: "numero", col: 2 },
      { k: "quartos", nome: "Quartos", tipo: "numero", col: 2 },
      { k: "publicadoEm", nome: "Publicado em", tipo: "data", col: 2 },
      { k: "anunciante", nome: "Anunciante", col: 4 },
      { k: "particular", nome: "É o dono", tipo: "sim", col: 2 },
      { k: "telefone", nome: "Telefone", tipo: "tel", col: 3 },
    ],
  },
];

export default function Varredura() {
  const { dados, regras } = useSarto();
  const { salvar, avisar, mudar, registrar, remover } = acao();
  const { carteira } = useCarteira();
  const [aba, setAba] = useState<Aba>("varredura");
  const [filtro, setFiltro] = useState<Sinal>("");
  const [ultimas, setUltimas] = useState<string[]>([]);
  const [portal, setPortal] = useState<"" | PortalBusca>("");
  const [bairro, setBairro] = useState("");
  const [areaMax, setAreaMax] = useState("");
  const [q, setQ] = useBusca("/varredura");
  const [tipo, setTipo] = useState("");
  const [emp, setEmp] = useState("");
  const [negocio, setNegocio] = useState<"" | "venda" | "aluguel">("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [quartos, setQuartos] = useState("");
  const [areaMin, setAreaMin] = useState("");
  const [ver, setVer] = useState<string | null>(null);
  const [ed, setEd] = useState<Anuncio | null>(null);
  const [limpa, setLimpa] = useState(false);
  const [lim, setLim] = useState(50);

  useEffect(() => {
    try {
      const l: unknown = JSON.parse(localStorage.getItem(CHAVE_ULTIMA) ?? "[]");
      const ids: unknown = Array.isArray(l) ? l : (l as { ids?: unknown })?.ids;
      if (Array.isArray(ids)) setUltimas(ids.filter((x): x is string => typeof x === "string"));
    } catch {
      // sem a lista, o filtro "chegaram na última busca" fica vazio
    }
  }, []);
  // a busca trouxe imóveis novos: a tela mostra só eles, sem repetir o que já tinha vindo.
  // As rodadas da mesma varredura terminam em horas diferentes: o que chega em até 3 horas soma.
  const chegaram = useCallback((novas: string[]) => {
    let antes: { ids?: string[]; em?: number } = {};
    try {
      antes = JSON.parse(localStorage.getItem(CHAVE_ULTIMA) ?? "{}");
    } catch {
      // lista estragada: começa de novo
    }
    const ids = Array.isArray(antes.ids) && Date.now() - (antes.em ?? 0) < 3 * 36e5 ? [...new Set([...antes.ids, ...novas])] : novas;
    localStorage.setItem(CHAVE_ULTIMA, JSON.stringify({ ids, em: Date.now() }));
    setUltimas(ids);
    setFiltro("ultima");
    setAba("varredura");
  }, []);
  const coleta = useColeta(chegaram);
  const grupos = useMemo(() => montarGrupos(dados.anuncios, carteira, regras), [dados.anuncios, carteira, regras]);
  const st = (g: Grupo) => [g.principal, ...g.outros].find((a) => a.status !== "abordar")?.status ?? "abordar";
  // varredura aberta: tudo o que veio, ordenado pela chance de captar; quem usa filtra. O que já é da Sarto fica à parte
  const daVarredura = grupos.filter((g) => !g.sarto);
  const por: Record<Aba, Grupo[]> = { varredura: daVarredura, sarto: grupos.filter((g) => g.sarto) };
  const numero = (x: string) => Number(x.replace(/\D/g, "")) || 0;
  const [vMin, vMax, qMin, aMin, aMax] = [numero(min), numero(max), numero(quartos), numero(areaMin), numero(areaMax)];
  const t = semAcento(q);
  const b = semAcento(bairro.trim());
  const daUltima = new Set(ultimas);
  const nomePortal = PORTAIS_BUSCA.find((x) => x.id === portal)?.nome;
  const lista = por[aba]
    .filter((g) =>
      filtro === "ultima"
        ? [g.principal, ...g.outros].some((a) => a.rodada && daUltima.has(a.rodada))
        : filtro === "novo"
          ? g.novo
          : filtro === "dono"
            ? g.particular
            : filtro === "baixou"
              ? g.baixou > 0
              : filtro === "parado"
                ? g.parado >= 90
                : filtro === "estranho"
                  ? g.precoEstranho
                  : true,
    )
    .filter((g) => !tipo || g.principal.tipo === tipo)
    .filter((g) => !emp || g.empreendimento === emp)
    .filter((g) => !negocio || (g.principal.negocio ?? "venda") === negocio)
    .filter((g) => (!vMin || g.principal.preco >= vMin) && (!vMax || g.principal.preco <= vMax))
    .filter((g) => (!qMin || g.principal.quartos >= qMin) && (!aMin || g.principal.area >= aMin) && (!aMax || (g.principal.area > 0 && g.principal.area <= aMax)))
    .filter((g) => !nomePortal || [g.principal, ...g.outros].some((a) => a.portal === nomePortal))
    .filter((g) => !b || semAcento(`${g.principal.bairro} ${g.empreendimento}`).includes(b))
    .filter((g) => !t || semAcento([g.principal, ...g.outros].map((a) => `${a.titulo} ${a.bairro} ${a.anunciante}`).join(" ")).includes(t));
  const tipos = [...new Set([...MODELOS, ...dados.anuncios.map((a) => a.tipo).filter(Boolean)])].sort();
  const abordar = lista.filter((g) => st(g) === "abordar");
  /** os mesmos filtros viram uma busca nos portais */
  const pedido: PedidoBusca = {
    negocio: negocio || "venda",
    ...(tipo ? { modelo: tipo } : {}),
    ...(emp ? { empreendimento: emp } : {}),
    ...(bairro.trim() ? { bairro: bairro.trim() } : {}),
    ...(vMin ? { min: vMin } : {}),
    ...(vMax ? { max: vMax } : {}),
    ...(qMin ? { quartos: Math.min(qMin, 4) } : {}),
    ...(aMin ? { areaMin: aMin } : {}),
    ...(aMax ? { areaMax: aMax } : {}),
    ...(portal ? { portais: [portal] } : {}),
  };
  const bairrosConhecidos = useMemo(() => [...new Set(dados.anuncios.map((a) => a.bairro.trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt-BR")), [dados.anuncios]);
  const contar = (l: Grupo[], chave: (g: Grupo) => string) =>
    [...l.reduce((m, g) => m.set(chave(g), (m.get(chave(g)) ?? 0) + 1), new Map<string, number>())].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  const bairros = contar(lista, (g) => g.principal.bairro || "Sem bairro");
  const contagemEmp = new Map(contar(grupos, (g) => g.empreendimento).map((x) => [x.nome, x.valor]));
  const ultima = dados.anuncios
    .map((a) => a.vistoEm)
    .sort()
    .at(-1);
  const g = grupos.find((x) => x.id === ver);

  const marcar = (gr: Grupo, status: Anuncio["status"]) => {
    for (const a of [gr.principal, ...gr.outros]) mudar("anuncios", a.id, { status });
    registrar("Varredura", `marcou "${gr.principal.titulo}" como ${STATUS[status].toLowerCase()}`);
  };
  const captar = (gr: Grupo, c: Captacao) => {
    marcar(gr, "captado");
    avisar(`Na captação de ${c.finalidade === "venda" ? "venda" : "locação"}. Abrindo o checklist.`);
    setVer(null);
    window.location.assign(`/captacao?c=${c.id}`);
  };
  const linha = (x: Grupo, i: number) => {
    const a = x.principal;
    return `${i + 1}. ${a.titulo}${a.bairro ? `, ${a.bairro}` : ""}, ${brl(a.preco, false)}${x.motivos.length ? ` (${x.motivos.join(", ")})` : ""}${a.url ? `\n${a.url}` : ""}`;
  };
  const resumo = [
    `Varredura de ${br(segundaDe(hoje()))}: ${abordar.length} imóveis fora da carteira, ${abordar.filter((x) => x.novo).length} novos na semana.`,
    "",
    ...abordar.slice(0, 15).map(linha),
  ].join("\n");

  return (
    <>
      <Cabecalho
        area="COMERCIAL VARREDURA"
        titulo="Varredura dos portais"
        texto="Tudo o que a varredura pegou na cidade, uma linha por imóvel, primeiro o que tem mais chance de captar. Use os filtros para achar o que procura ou para varrer os portais na hora, com a estimativa de gasto antes. O que já é da Sarto fica à parte."
      >
        <Copiar texto={resumo} pequeno={false}>
          Copiar lista do Igor
        </Copiar>
      </Cabecalho>

      <Numeros>
        <Numero
          valor={num(lista.length)}
          nome={lista.length === por[aba].length ? "Imóveis" : "Com esses filtros"}
          nota={ultima ? `última coleta ${prazo(ultima)}` : "nenhuma coleta"}
        />
        <Numero valor={lista.filter((x) => x.novo).length} nome="Novos na semana" />
        <Numero valor={lista.filter((x) => x.particular).length} nome="Do próprio dono" />
        <Numero valor={lista.filter((x) => x.baixou > 0).length} nome="Baixaram de preço" />
      </Numeros>

      <VarrerPortais c={coleta} pedido={pedido} />

      <Abas
        atual={aba}
        onMuda={(a) => {
          setAba(a);
          setLim(50);
        }}
        itens={[
          { id: "varredura", nome: "Da varredura", n: por.varredura.length },
          { id: "sarto", nome: "Já é da Sarto", n: por.sarto.length },
        ]}
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <Busca valor={q} onMuda={setQ} placeholder="Bairro, condomínio ou anunciante" />
        <Escolha
          rotulo="Sinal"
          valor={filtro}
          onMuda={setFiltro}
          opcoes={[
            { id: "", nome: "Todos os sinais" },
            ...(ultimas.length ? [{ id: "ultima" as Sinal, nome: "Chegaram na última busca" }] : []),
            { id: "novo", nome: "Novos na semana" },
            { id: "dono", nome: "Do próprio dono" },
            { id: "baixou", nome: "Baixaram de preço" },
            { id: "parado", nome: "Parados há 90 dias" },
            { id: "estranho", nome: "Preço a conferir" },
          ]}
        />
        <Escolha
          rotulo="Negócio"
          valor={negocio}
          onMuda={setNegocio}
          opcoes={[
            { id: "", nome: "Venda e aluguel" },
            { id: "venda", nome: "Só venda" },
            { id: "aluguel", nome: "Só aluguel" },
          ]}
        />
        <Escolha
          rotulo="Empreendimento"
          valor={emp}
          onMuda={setEmp}
          opcoes={[
            { id: "", nome: "Todos os empreendimentos" },
            ...[...new Set([...EMPREENDIMENTOS.map((e) => e.nome), ...contagemEmp.keys()])]
              .filter(Boolean)
              .sort((a, b) => a.localeCompare(b, "pt-BR"))
              .map((x) => ({ id: x, nome: contagemEmp.get(x) ? `${x} (${contagemEmp.get(x)})` : x })),
          ]}
        />
        <Escolha rotulo="Modelo de imóvel" valor={tipo} onMuda={setTipo} opcoes={[{ id: "", nome: "Todos os modelos" }, ...tipos.map((x) => ({ id: x, nome: x }))]} />
        <Escolha rotulo="Portal" valor={portal} onMuda={setPortal} opcoes={[{ id: "" as "" | PortalBusca, nome: "Todos os portais" }, ...PORTAIS_BUSCA]} />
        <input
          className="campo max-sm:min-w-[44%] max-sm:flex-1 sm:w-44"
          aria-label="Bairro"
          placeholder="Bairro"
          list="bairros-varredura"
          value={bairro}
          onChange={(e) => setBairro(e.target.value)}
        />
        <datalist id="bairros-varredura">
          {bairrosConhecidos.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <input
          className="campo max-sm:min-w-[44%] max-sm:flex-1 sm:w-36"
          inputMode="numeric"
          aria-label="Valor mínimo"
          placeholder="Valor mín."
          value={min}
          onChange={(e) => setMin(e.target.value)}
        />
        <input
          className="campo max-sm:min-w-[44%] max-sm:flex-1 sm:w-36"
          inputMode="numeric"
          aria-label="Valor máximo"
          placeholder="Valor máx."
          value={max}
          onChange={(e) => setMax(e.target.value)}
        />
        <Escolha
          rotulo="Quartos"
          valor={quartos}
          onMuda={setQuartos}
          opcoes={[{ id: "", nome: "Quartos" }, ...["1", "2", "3", "4"].map((x) => ({ id: x, nome: `${x}+ quartos` }))]}
        />
        <input
          className="campo max-sm:min-w-[44%] max-sm:flex-1 sm:w-32"
          inputMode="numeric"
          aria-label="Área mínima em m²"
          placeholder="Área mín. m²"
          value={areaMin}
          onChange={(e) => setAreaMin(e.target.value)}
        />
        <input
          className="campo max-sm:min-w-[44%] max-sm:flex-1 sm:w-32"
          inputMode="numeric"
          aria-label="Área máxima em m²"
          placeholder="Área máx. m²"
          value={areaMax}
          onChange={(e) => setAreaMax(e.target.value)}
        />
        {lista.length > 0 && (
          <Botao
            onClick={() =>
              baixarArquivo(
                `varredura-${hoje()}.csv`,
                csv([
                  ["Título", "Bairro", "Cidade", "Tipo", "Preço", "Preço anterior", "Área", "Preço por m²", "Quartos", "Anunciantes", "Telefone", "Sinais", "Situação", "Link"],
                  ...lista.map((x) => [
                    x.principal.titulo,
                    x.principal.bairro,
                    x.principal.cidade,
                    x.principal.tipo,
                    x.principal.preco,
                    x.principal.precoAnterior || "",
                    x.principal.area || "",
                    Math.round(precoM2(x.principal)) || "",
                    x.principal.quartos || "",
                    [x.principal, ...x.outros]
                      .map((a) => a.anunciante)
                      .filter(Boolean)
                      .join("; "),
                    mascaraTel(melhorContato(x).telefone ?? ""),
                    x.motivos.join("; "),
                    STATUS[st(x)],
                    x.principal.url,
                  ]),
                ]),
                "text/csv;charset=utf-8",
              )
            }
            icone={Download}
          >
            Exportar
          </Botao>
        )}
      </div>

      <div className={cx("grid gap-6", aba === "varredura" && bairros.length > 2 && "2xl:grid-cols-[1fr_250px]")}>
        <div className="min-w-0">
          {lista.length === 0 ? (
            <Vazio>
              {filtro === "ultima"
                ? "A última busca não trouxe imóvel novo com esses filtros."
                : dados.anuncios.length
                  ? "Nada com esse filtro. Em Varrer os portais, logo acima, traga dos portais com esses filtros."
                  : "Nenhuma varredura ainda. Use Varrer os portais, logo acima, para trazer a cidade inteira ou só o que bate com os filtros."}
            </Vazio>
          ) : (
            <Tabela>
              <thead>
                <tr>
                  <th>Imóvel</th>
                  <th className="n">Preço e área</th>
                  <th>Contato</th>
                  <th>{aba === "sarto" ? "Na Sarto" : "Sinais"}</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {lista.slice(0, lim).map((x) => {
                  const a = x.principal;
                  return (
                    <Fragment key={x.id}>
                      <tr className="clica">
                        <td>
                          <span className="flex gap-2 xl:gap-3">
                            <FotoAnuncio foto={[a, ...x.outros].find((y) => y.foto)?.foto} className="h-12 w-16 shrink-0 xl:h-16 xl:w-20" />
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <button type="button" className="text-left font-medium hover:underline" onClick={() => setVer(x.id)}>
                                  {a.titulo}
                                </button>
                                <LinkPortal a={a} />
                              </span>
                              <span className="block text-[13px] text-cinza">{[x.empreendimento || a.bairro, a.anunciante].filter(Boolean).join(", ")}</span>
                            </span>
                          </span>
                        </td>
                        <td className="n">
                          {brl(a.preco, false)}
                          {a.precoAnterior > a.preco && <span className="block text-[12px] text-cinza line-through">{brl(a.precoAnterior, false)}</span>}
                          <span className="block text-[12px] text-cinza">
                            {[a.area ? `${num(a.area)} m²` : "", precoM2(a) > 0 ? `${brl(precoM2(a), false)}/m²` : ""].filter(Boolean).join(" · ") || "sem área"}
                          </span>
                        </td>
                        <td>
                          <Contato a={melhorContato(x)} />
                        </td>
                        <td>
                          {aba === "sarto" ? (
                            typeof x.sarto === "object" && x.sarto ? (
                              <a href={linkSeguro(x.sarto.url)} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                                cód. {x.sarto.cod}
                              </a>
                            ) : (
                              "anúncio da Sarto"
                            )
                          ) : (
                            <span className="flex flex-wrap gap-1">
                              {x.novo && <Selo tom="forte">Novo</Selo>}
                              {x.motivos.map((m) => (
                                <Selo key={m} tom={m === "do próprio dono" ? "forte" : m === "preço a conferir" ? "alerta" : "neutro"}>
                                  {m}
                                </Selo>
                              ))}
                              {!x.novo && !x.motivos.length && <span className="text-cinza">—</span>}
                            </span>
                          )}
                        </td>
                        <td>
                          <select className="campo min-h-9 w-28 py-1 xl:w-36" aria-label="Situação" value={st(x)} onChange={(e) => marcar(x, e.target.value as Anuncio["status"])}>
                            {Object.entries(STATUS).map(([id, nome]) => (
                              <option key={id} value={id}>
                                {nome}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </Tabela>
          )}
          {lista.length > lim && (
            <div className="mt-4 text-center">
              <Botao onClick={() => setLim(lim + 100)}>Mostrar mais ({lista.length - lim})</Botao>
            </div>
          )}
        </div>
        {aba === "varredura" && bairros.length > 2 && (
          <Cartao titulo="Por bairro" className="self-start">
            <Barras dados={bairros.slice(0, 16)} />
          </Cartao>
        )}
      </div>

      {dados.anuncios.length > 0 && (
        <p className="mt-6 text-[13px] text-cinza">
          {num(dados.anuncios.length)} anúncios acompanhados.{" "}
          <button type="button" className="underline" onClick={() => setLimpa(true)}>
            Limpar os que sumiram há mais de 60 dias
          </button>
        </p>
      )}

      <Gaveta
        larga
        aberta={!!g}
        titulo={g?.principal.titulo ?? ""}
        sub={g && [g.principal.bairro, g.principal.cidade].filter(Boolean).join(", ")}
        onFecha={() => setVer(null)}
        rodape={
          g && (
            <>
              <Botao tom="texto" onClick={() => setEd(g.principal)} icone={Pencil}>
                Editar dados
              </Botao>
              <Botao onClick={() => marcar(g, "contatado")}>Marcar contatado</Botao>
              <BotoesCaptar a={g.principal} onCaptou={(c) => captar(g, c)} />
            </>
          )
        }
      >
        {g && (
          <div className="space-y-7">
            <FotoAnuncio foto={[g.principal, ...g.outros].find((y) => y.foto)?.foto} className="aspect-[4/3] w-full max-w-sm" />
            <div className="flex flex-wrap items-end justify-between gap-3">
              <p className="text-[34px] font-light leading-none tabular-nums">{brl(g.principal.preco, false)}</p>
              <span className="flex flex-wrap gap-1">
                {g.novo && <Selo tom="forte">Novo</Selo>}
                {g.motivos.map((m) => (
                  <Selo key={m}>{m}</Selo>
                ))}
              </span>
            </div>
            {g.sarto && (
              <Nota tom="alerta">{typeof g.sarto === "object" ? `Parece ser o código ${g.sarto.cod} da Sarto.` : "Anúncio da própria Sarto."} Confira antes de abordar.</Nota>
            )}
            <ListaInfo
              itens={[
                ["Empreendimento", g.empreendimento],
                ["Tipo", g.principal.tipo],
                ["Área", g.principal.area ? `${num(g.principal.area)} m²` : ""],
                ["Quartos", g.principal.quartos || ""],
                ["Publicado", g.principal.publicadoEm ? `${br(g.principal.publicadoEm)} (${prazo(g.principal.publicadoEm)})` : ""],
                ["Visto pela primeira vez", br(g.principal.primeiraVez)],
                ["Preço por m²", precoM2(g.principal) ? brl(precoM2(g.principal), false) : ""],
              ]}
            />
            <div>
              <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">{g.outros.length ? `Em ${g.outros.length + 1} anúncios` : "Anúncio"}</h3>
              <ul className="divide-y divide-linha border-y border-linha">
                {[g.principal, ...g.outros].map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <span>
                      <span className="block font-medium">
                        {a.anunciante || "Anunciante não informado"} {a.particular && <Selo tom="forte">Dono</Selo>}
                      </span>
                      <span className="text-[13px] text-cinza">
                        {a.portal}, {brl(a.preco, false)}
                        {a.telefone && `, ${mascaraTel(a.telefone)}${a.telefoneDeOutro ? " (de outro anúncio dele)" : ""}`}
                        {diasEntre(a.vistoEm, hoje()) > 21 && ", não aparece há mais de 3 semanas"}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <LinkPortal a={a} />
                      <Contato a={a} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap gap-2">
              <Copiar
                texto={`Olá. Vi o seu anúncio do imóvel em ${g.principal.bairro || "Anápolis"} e gostaria de conversar. Sou da Sarto Imóveis, trabalhamos com alto padrão em Anápolis.`}
              >
                Copiar abordagem
              </Copiar>
              <a className={estiloBotao("linha", true)} href={linkWhats("", `Varredura: ${linha(g, 0)}`)} target="_blank" rel="noreferrer">
                <MessageCircle size={14} /> Enviar a um corretor
              </a>
            </div>
            <label className="block text-[12px] font-medium">
              Observações do contato
              <textarea
                className="campo mt-1"
                rows={3}
                defaultValue={g.principal.obs}
                key={g.id}
                onBlur={(e) => e.target.value !== g.principal.obs && mudar("anuncios", g.principal.id, { obs: e.target.value })}
              />
            </label>
          </div>
        )}
      </Gaveta>
      <Gaveta
        aberta={!!ed}
        titulo={ed?.titulo || "Editar anúncio"}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {dados.anuncios.some((a) => a.id === ed.id) && (
                <Botao
                  tom="texto"
                  onClick={() => {
                    remover("anuncios", ed.id);
                    setEd(null);
                    setVer(null);
                  }}
                  icone={Trash2}
                >
                  Excluir
                </Botao>
              )}
              <Botao
                tom="cheio"
                falta={[!ed.titulo && "título", !ed.preco && "preço"]}
                onClick={() => {
                  salvar("anuncios", ed);
                  avisar("Anúncio salvo");
                  setEd(null);
                }}
              >
                Salvar anúncio
              </Botao>
            </>
          )
        }
      >
        {ed && <Formulario grupos={GRUPOS} valor={ed} onMuda={setEd} />}
      </Gaveta>
      <Confirmar
        aberta={limpa}
        titulo="Limpar anúncios que sumiram?"
        texto="Saem os que não aparecem em nenhuma coleta há mais de 60 dias e que ninguém abordou. Os contatados, captados e descartados ficam."
        sim="Limpar"
        onNao={() => setLimpa(false)}
        onSim={() => {
          const s = useSarto.getState();
          const fica = s.dados.anuncios.filter((a) => a.status !== "abordar" || diasEntre(a.vistoEm, hoje()) <= 60);
          useSarto.setState({ dados: { ...s.dados, anuncios: fica } });
          avisar(`${s.dados.anuncios.length - fica.length} anúncios removidos`);
          setLimpa(false);
        }}
      />
    </>
  );
}
