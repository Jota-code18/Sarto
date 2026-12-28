"use client";
import { ExternalLink, ImagePlus, Plus, Printer, Radar, Search, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FotoAnuncio } from "@/componentes/anuncio";
import { BotoesCaptar } from "@/componentes/captar";
import { CAMPOS_PESSOA, Formulario, type GrupoDef } from "@/componentes/formulario";
import { Finalizar, Kanban, SeletorColuna, useColunas } from "@/componentes/quadro";
import { AbaDossie } from "@/componentes/dossie";
import { Abas, autoCertidoes, Botao, Busca, Cabecalho, Confirmar, Copiar, cx, estiloBotao, Fita, Gaveta, Itens, Nota, Selo, Tabela, Vazio } from "@/componentes/ui";
import { useFotos, useParam } from "@/componentes/uso";
import { useBusca } from "@/componentes/busca";
import { apagar, apagarAnexos, guardar, reduzirFoto, conferir } from "@/lib/arquivos";
import { cobrarCertidoes, comCertidoes, montarDossie, parteDoNegocio } from "@/lib/certidoes";
import { ETAPAS_CAPTACAO, faltando, TIPOS_IMOVEL } from "@/lib/comercial";
import { br, hoje, prazo } from "@/lib/datas";
import { brl, novoId, num, semAcento } from "@/lib/formato";
import { linkSeguro } from "@/lib/protecao";
import { abertos, COLUNAS_PADRAO, colunaDoCard, colunasDe } from "@/lib/quadro";
import { pode, quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Captacao, Venda } from "@/lib/tipos";

const nova = (etapa: string): Captacao => ({
  id: novoId(),
  codigo: "",
  tipo: "condominio",
  finalidade: "venda",
  titulo: "",
  proprietario: { nome: "", doc: "", tel: "", email: "" },
  cep: "",
  endereco: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "Anápolis",
  condominioNome: "",
  valor: 0,
  valorCondominio: 0,
  iptu: 0,
  area: 0,
  terreno: 0,
  quartos: 0,
  suites: 0,
  banheiros: 0,
  vagas: 0,
  matricula: "",
  descricao: "",
  diferenciais: "",
  exclusividade: "",
  etapa,
  checklist: {},
  fotos: [],
  corretorId: "",
  origem: "Indicação",
  criadoEm: hoje(),
});

const casa = (v: Record<string, unknown>) => v.tipo !== "lote" && v.tipo !== "comercial";

function Fotos({ c, onMuda }: { c: Captacao; onMuda: (c: Captacao) => void }) {
  const { regras, perfil } = useSarto();
  const urls = useFotos(c.fotos);
  const [ocupado, setOcupado] = useState(false);
  const min = regras.fotosMin[c.tipo];
  const incluir = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setOcupado(true);
    const novas: string[] = [];
    let ruins = 0;
    let zap = 0;
    for (const f of Array.from(fs)) {
      try {
        if (/whatsapp/i.test(f.name)) zap++;
        if (await conferir(f, ["jpeg", "png", "webp", "heic"])) throw new Error("não é foto");
        novas.push(await guardar(await reduzirFoto(f), "foto"));
      } catch {
        ruins++;
      }
    }
    onMuda({ ...c, fotos: [...c.fotos, ...novas], fotosAprovadas: undefined });
    setOcupado(false);
    if (ruins) acao().avisar(`${ruins} arquivo(s) não são imagem`, "erro");
    else if (zap) acao().avisar(`${zap} foto(s) vieram do WhatsApp. Peça o arquivo original para não perder qualidade.`, "erro");
  };
  return (
    <div>
      <Fita parte={Math.min(c.fotos.length, min)} total={min} rotulo={`Mínimo para ${TIPOS_IMOVEL[c.tipo].toLowerCase()}`} />
      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {c.fotos.map((k) => (
          <div key={k} className="rounded-xl relative aspect-square bg-linho">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {urls[k] && <img src={urls[k]} alt="" className="size-full object-cover" />}
            <button
              type="button"
              aria-label="Remover foto"
              className="absolute right-1 top-1 grid size-7 place-items-center bg-carvao/85 text-papel"
              onClick={() => {
                apagar(k);
                onMuda({ ...c, fotos: c.fotos.filter((x) => x !== k), fotosAprovadas: undefined });
              }}
            >
              <X size={14} />
            </button>
          </div>
        ))}
        <label
          className={cx(
            "grid aspect-square cursor-pointer place-items-center border border-dashed border-nevoa text-center text-[13px] text-cinza hover:border-carvao",
            ocupado && "opacity-50",
          )}
        >
          <input type="file" accept="image/*" multiple className="sr-only" disabled={ocupado} onChange={(e) => incluir(e.target.files)} />
          <span>
            <ImagePlus className="mx-auto mb-1" size={20} />
            {ocupado ? "Salvando…" : "Incluir fotos"}
          </span>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {c.fotosAprovadas ? (
          <Selo tom="ok">Aprovadas por {c.fotosAprovadas.por}</Selo>
        ) : (
          <Botao
            tom="cheio"
            pequeno
            disabled={!pode(perfil, "fotos")}
            falta={c.fotos.length < min && `Faltam fotos: ${c.fotos.length} de ${min}.`}
            title={!pode(perfil, "fotos") ? `Quem aprova: ${quemPode("fotos")}` : undefined}
            onClick={() => {
              const f = acao().feito();
              onMuda({ ...c, fotosAprovadas: f, checklist: { ...c.checklist, fotos: c.checklist.fotos ?? f, fotos_ok: f } });
              acao().registrar("Captação", `aprovou as fotos de ${c.titulo || c.bairro}`);
            }}
          >
            Aprovar fotos
          </Botao>
        )}
        {c.fotos.length < min && <span className="text-[13px] text-cinza">Faltam {min - c.fotos.length} para liberar a aprovação.</span>}
      </div>
      <p className="mt-3 text-[12px] text-cinza">As fotos ficam só neste navegador, em tamanho reduzido. O original segue com o videomaker.</p>
    </div>
  );
}

export default function Pagina() {
  const { dados, regras } = useSarto();
  const { salvar, remover, avisar, registrar } = acao();
  const p = useParam("c");
  const [ed, setEd] = useState<Captacao | null>(() => dados.captacoes.find((c) => c.id === p) ?? null);
  const pAba = useParam("aba");
  const [aba, setAba] = useState<"andamento" | "dados" | "fotos" | "dossie">(pAba === "dossie" ? "dossie" : "andamento");
  const [apaga, setApaga] = useState(false);
  const [cep, setCep] = useState("");
  const [puxar, setPuxar] = useState(false);
  const [busca, setBusca] = useState("");
  const [vista, setVista] = useState<"quadro" | "registro">(() => (dados.captacoes.find((c) => c.id === p)?.finalizada ? "registro" : "quadro"));
  const [filtro, setFiltro] = useBusca("/captacao");
  const colunas = useColunas("captacao");
  // o card de um registro incompleto ganha os campos vazios em vez de derrubar a tela
  const noQuadro = dados.captacoes.filter((c) => !c.finalizada).map((c) => ({ ...nova(""), ...c }));
  const registradas = dados.captacoes
    .filter((c) => c.finalizada && (!filtro || semAcento(`${c.titulo} ${c.bairro} ${c.proprietario.nome} ${c.codigo}`).includes(semAcento(filtro))))
    .sort((x, y) => (y.finalizada?.em ?? "").localeCompare(x.finalizada?.em ?? ""));
  const nomeCor = (id: string) => dados.corretores.find((c) => c.id === id)?.nome ?? "";

  const abrir = (c: Captacao, a: typeof aba = "andamento") => {
    setEd(c);
    setAba(a);
  };
  const existe = ed && dados.captacoes.some((c) => c.id === ed.id);
  const falta = ed ? faltando(ed) : [];
  // certidões do proprietário e do imóvel: cobradas pelo dossiê, não por um clique
  const doss = ed ? dados.dossies.find((d) => d.origem === "captacao" && d.origemId === ed.id) : undefined;
  const cert = cobrarCertidoes(doss);
  const check = ed ? comCertidoes(ed.checklist, "certidoes", cert) : {};
  // o checklist não prende o card numa coluna; ele só trava o registro
  const pendente = ed ? [...(ed.proprietario.nome.trim() ? [] : ["Nome do proprietário"]), ...abertos(ETAPAS_CAPTACAO, check)] : [];
  const nomeDe = (c: Captacao) => c.titulo || c.bairro || "Sem título";

  const mover = (c: Captacao, etapa: string) => {
    salvar("captacoes", { ...c, etapa });
    if (ed?.id === c.id) setEd({ ...ed, etapa });
    registrar("Captação", `${nomeDe(c)} foi para ${colunas.find((x) => x.id === etapa)?.nome.toLowerCase() ?? etapa}`);
  };
  /** desfazer a mudança de coluna: o card volta inteiro, como estava */
  const voltar = (c: Captacao) => {
    salvar("captacoes", c);
    if (ed?.id === c.id) setEd({ ...ed, etapa: c.etapa });
    registrar("Captação", `desfez: ${nomeDe(c)} voltou para ${colunas.find((x) => x.id === c.etapa)?.nome.toLowerCase() ?? c.etapa}`);
  };

  /** Fim da captação: fica no registro e, se é para vender, abre o card no quadro de pós-captação */
  const registrarCaptacao = () => {
    if (!ed) return;
    salvar("captacoes", { ...ed, finalizada: acao().feito() });
    registrar("Captação", `registrou a captação de ${nomeDe(ed)}`);
    const cod = ed.codigo || ed.id;
    if (ed.finalidade === "venda" && !dados.vendas.some((v) => v.imovelCod === cod)) {
      const v: Venda = {
        id: novoId(),
        imovel: nomeDe(ed),
        imovelCod: cod,
        vendedor: ed.proprietario,
        comprador: { nome: "", doc: "", tel: "", email: "" },
        valor: 0,
        comissaoPct: regras.comissaoVenda,
        forma: "avista",
        financiado: 0,
        banco: "",
        sinal: 0,
        condicoes: "",
        corretorId: ed.corretorId,
        etapa: 1,
        coluna: colunasDe(dados.quadros, "vendas")[0]?.id ?? COLUNAS_PADRAO.vendas[0].id,
        desde: new Date().toISOString(),
        checklist: {},
        participantes: [],
        comissaoStatus: "calcular",
        avisos: [],
        obs: "",
        criadaEm: hoje(),
      };
      salvar("vendas", v);
      avisar("Captação registrada. O imóvel entrou no quadro de pós-captação.");
    } else avisar("Captação registrada");
    setEd(null);
  };

  const grupos: GrupoDef[] = [
    {
      grupo: "Imóvel",
      campos: [
        { k: "titulo", nome: "Título", col: 6, dica: "Ex.: Casa térrea com piscina" },
        { k: "tipo", nome: "Tipo", tipo: "opcoes", col: 2, opcoes: Object.entries(TIPOS_IMOVEL).map(([id, nome]) => ({ id, nome })) },
        {
          k: "exclusividade",
          nome: "Exclusividade",
          tipo: "opcoes",
          col: 2,
          opcoes: [
            { id: "", nome: "Definir" },
            { id: "sim", nome: "Com exclusividade" },
            { id: "nao", nome: "Sem exclusividade" },
          ],
        },
        { k: "valor", nome: "Valor", tipo: "dinheiro", col: 2 },
        { k: "valorCondominio", nome: "Condomínio por mês", tipo: "dinheiro", col: 2, se: (v) => v.tipo === "condominio" || v.tipo === "apartamento" || v.tipo === "comercial" },
        { k: "iptu", nome: "IPTU por ano", tipo: "dinheiro", col: 2 },
        { k: "area", nome: "Área construída (m²)", tipo: "numero", col: 2, se: (v) => v.tipo !== "lote" },
        { k: "terreno", nome: "Terreno (m²)", tipo: "numero", col: 2, se: (v) => v.tipo !== "apartamento" },
        { k: "quartos", nome: "Quartos", tipo: "numero", col: 1, se: casa },
        { k: "suites", nome: "Suítes", tipo: "numero", col: 1, se: casa },
        { k: "banheiros", nome: "Banheiros", tipo: "numero", col: 1, se: (v) => v.tipo !== "lote" },
        { k: "vagas", nome: "Vagas", tipo: "numero", col: 1, se: (v) => v.tipo !== "lote" },
        { k: "matricula", nome: "Matrícula", col: 2 },
      ],
    },
    { grupo: "Proprietário", campos: CAMPOS_PESSOA("proprietario") },
    {
      grupo: "Endereço",
      campos: [
        { k: "condominioNome", nome: "Condomínio ou edifício", col: 6, se: (v) => v.tipo === "condominio" || v.tipo === "apartamento" },
        { k: "endereco", nome: "Rua", col: 4 },
        { k: "numero", nome: "Número", col: 1 },
        { k: "complemento", nome: "Compl.", col: 1 },
        { k: "bairro", nome: "Bairro", col: 3 },
        { k: "cidade", nome: "Cidade", col: 3 },
      ],
    },
    {
      grupo: "Texto do PDF e do anúncio",
      campos: [
        { k: "descricao", nome: "Descrição", tipo: "area", col: 6, linhas: 5, dica: "Escreva como será lido. Mínimo de 80 letras; nos portais, o ideal é passar de 600." },
        { k: "diferenciais", nome: "Diferenciais, um por linha", tipo: "area", col: 6, linhas: 4 },
      ],
    },
    {
      grupo: "Interno",
      campos: [
        {
          k: "corretorId",
          nome: "Corretor captador",
          tipo: "opcoes",
          col: 2,
          opcoes: [{ id: "", nome: "Sem corretor" }, ...dados.corretores.map((c) => ({ id: c.id, nome: c.nome }))],
        },
        { k: "origem", nome: "Origem", tipo: "opcoes", col: 2, opcoes: ["Indicação", "Varredura", "Cliente da casa", "Placa", "Site", "Instagram", "Outro"] },
        { k: "anuncioUrl", nome: "Anúncio de origem", col: 4, se: (v) => !!v.anuncioUrl, dica: "Link do portal de onde a captação saiu" },
        { k: "codigo", nome: "Código no JetImob", col: 2 },
      ],
    },
  ];

  const buscarCep = async () => {
    const d = cep.replace(/\D/g, "");
    if (d.length !== 8 || !ed) return avisar("Digite os 8 números do CEP", "erro");
    try {
      const j = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json();
      if (j.erro) return avisar("CEP não encontrado", "erro");
      setEd({ ...ed, cep: d, endereco: j.logradouro || ed.endereco, bairro: j.bairro || ed.bairro, cidade: j.localidade || ed.cidade });
    } catch {
      avisar("O serviço de CEP não respondeu. Preencha na mão.", "erro");
    }
  };

  /** Abre o dossiê da captação com o proprietário e o imóvel, já com as certidões a emitir */
  const abrirDossie = () => {
    if (!ed || doss) return;
    const dono = parteDoNegocio("Proprietário", ed.proprietario, novoId());
    const im = { ...parteDoNegocio("Imóvel", { nome: ed.titulo || ed.endereco }, novoId()), matricula: ed.matricula };
    salvar("dossies", montarDossie({ titulo: ed.titulo || ed.bairro, origem: "captacao", origemId: ed.id, partes: [dono, im], comCondominio: !!ed.condominioNome }, novoId));
    registrar("Captação", `abriu dossiê de ${ed.titulo || ed.bairro}`);
  };

  return (
    <>
      <Cabecalho
        area="CAPTAÇÃO VENDA"
        titulo="Captação de venda"
        texto="Do primeiro contato à publicação, com o checklist do manual de captação. A captação de locação tem a tela dela."
      >
        <Botao onClick={() => setPuxar(true)}>
          <Radar size={16} /> Puxar da varredura
        </Botao>
        <Botao tom="cheio" onClick={() => abrir(nova(colunas[0]?.id ?? ""), "dados")}>
          <Plus size={16} /> Nova captação
        </Botao>
      </Cabecalho>

      <Abas
        atual={vista}
        onMuda={setVista}
        itens={[
          { id: "quadro", nome: "Quadro", n: noQuadro.length },
          { id: "registro", nome: "Registradas", n: dados.captacoes.length - noQuadro.length },
        ]}
      />
      {vista === "quadro" && noQuadro.length === 0 && (
        <Vazio
          acao={
            <Botao onClick={() => abrir(nova(colunas[0]?.id ?? ""), "dados")} icone={Plus}>
              Cadastrar imóvel
            </Botao>
          }
        >
          Nenhum imóvel em captação.
        </Vazio>
      )}
      {vista === "quadro" && (
        <Kanban
          quadro="captacao"
          itens={noQuadro}
          chave={(c) => c.id}
          coluna={(c) => c.etapa}
          rotulo={(c) => `${nomeDe(c)}, ${colunas.find((x) => x.id === colunaDoCard(colunas, c.etapa))?.nome ?? ""}`}
          onMover={mover}
          onVoltar={voltar}
          onAbrir={(c) => abrir(c)}
        >
          {(c) => {
            const f = faltando(c).length;
            return (
              <>
                <span className="block font-medium leading-snug">{nomeDe(c)}</span>
                <span className="mt-0.5 block text-[12px] text-cinza">
                  {TIPOS_IMOVEL[c.tipo]}, {c.bairro || "sem bairro"}
                </span>
                <span className="mt-1.5 block tabular-nums">{c.valor ? brl(c.valor, false) : "sem valor"}</span>
                <span className="mt-2 flex flex-wrap gap-1">
                  {c.exclusividade === "sim" && <Selo tom="forte">Exclusivo</Selo>}
                  {f > 0 && <Selo tom="alerta">{f} a preencher</Selo>}
                </span>
                <span className="mt-1.5 block text-[12px] text-cinza">{prazo(c.criadoEm)}</span>
              </>
            );
          }}
        </Kanban>
      )}
      {vista === "registro" && (
        <>
          <p className="mb-3 max-w-2xl text-pretty text-cinza">Captações finalizadas, só para registro: o imóvel segue no JetImob.</p>
          <div className="mb-3">
            <Busca valor={filtro} onMuda={setFiltro} placeholder="Buscar captação registrada" />
          </div>
          {registradas.length === 0 ? (
            <Vazio>{filtro ? "Nenhuma captação registrada com essa busca." : "Nenhuma captação registrada. Ela entra aqui quando é finalizada na última coluna do quadro."}</Vazio>
          ) : (
            <Tabela>
              <thead>
                <tr>
                  <th>Imóvel</th>
                  <th>Proprietário</th>
                  <th>Corretor</th>
                  <th>JetImob</th>
                  <th className="n">Valor</th>
                  <th>Registrada</th>
                </tr>
              </thead>
              <tbody>
                {registradas.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <button type="button" className="min-h-11 text-left font-medium underline-offset-4 hover:underline" onClick={() => abrir(c)}>
                        {nomeDe(c)}
                      </button>
                      <span className="block text-[12px] text-cinza">
                        {TIPOS_IMOVEL[c.tipo]}, {c.finalidade === "venda" ? "venda" : "locação"}
                      </span>
                    </td>
                    <td>{c.proprietario.nome}</td>
                    <td>{nomeCor(c.corretorId)}</td>
                    <td>{c.codigo}</td>
                    <td className="n">{c.valor ? brl(c.valor, false) : ""}</td>
                    <td>
                      {c.finalizada && br(c.finalizada.em.slice(0, 10))}
                      <span className="block text-[12px] text-cinza">{c.finalizada?.por}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </>
      )}

      <Gaveta
        larga
        aberta={!!ed}
        titulo={ed?.titulo || "Nova captação"}
        sub={ed && [TIPOS_IMOVEL[ed.tipo], ed.bairro, ed.proprietario.nome].filter(Boolean).join(", ")}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {existe && (
                <Botao tom="texto" onClick={() => setApaga(true)} icone={Trash2}>
                  Excluir
                </Botao>
              )}
              {existe && (
                <Link className={estiloBotao()} href={`/imprimir?tipo=imovel&id=${ed.id}`} target="_blank" aria-disabled={falta.length > 0}>
                  <Printer size={16} /> PDF padrão
                </Link>
              )}
              <Botao
                tom="cheio"
                onClick={() => {
                  salvar("captacoes", ed);
                  avisar("Captação salva");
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
          <>
            <Abas
              atual={aba}
              onMuda={setAba}
              itens={[
                { id: "andamento", nome: "Andamento" },
                { id: "dados", nome: "Dados do imóvel", n: falta.length || undefined },
                { id: "fotos", nome: "Fotos", n: ed.fotos.length },
                { id: "dossie", nome: "Dossiê" },
              ]}
            />
            {aba === "dossie" && (
              <AbaDossie
                ds={doss}
                podeAbrir={!!existe && !!ed.proprietario.nome}
                aviso={!existe ? "Salve o card antes de abrir o dossiê." : "Preencha o nome do proprietário para abrir o dossiê."}
                onAbrir={abrirDossie}
                onLigar={(d) => {
                  salvar("dossies", { ...d, origem: "captacao", origemId: ed.id });
                  avisar("Dossiê ligado a esta captação");
                }}
              />
            )}
            {aba === "andamento" && (
              <div className="space-y-6">
                {ed.finalizada ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <Selo tom="ok">
                      Registrada em {br(ed.finalizada.em.slice(0, 10))} por {ed.finalizada.por}
                    </Selo>
                    <Botao
                      pequeno
                      onClick={() => {
                        const c = { ...ed, finalizada: undefined };
                        salvar("captacoes", c);
                        setEd(c);
                        registrar("Captação", `voltou ${nomeDe(ed)} para o quadro`);
                      }}
                    >
                      Voltar ao quadro
                    </Botao>
                  </div>
                ) : (
                  <>
                    <SeletorColuna quadro="captacao" valor={ed.etapa} onMuda={(etapa) => (existe ? mover(ed, etapa) : setEd({ ...ed, etapa }))} />
                    {existe && (
                      <Finalizar
                        quadro="captacao"
                        coluna={ed.etapa}
                        falta={pendente}
                        onFinalizar={registrarCaptacao}
                        texto="Tudo completo. A captação sai do quadro e fica em Registradas."
                      />
                    )}
                  </>
                )}
                <Fita parte={Object.keys(check).length} total={ETAPAS_CAPTACAO.reduce((a, e) => a + e.itens.length, 0)} rotulo="Checklist" />
                {falta.length > 0 && <Nota tom="alerta">Para o PDF padrão falta: {falta.join(", ")}.</Nota>}
                {ETAPAS_CAPTACAO.map((e, i) => (
                  <div key={e.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[13px] font-semibold uppercase tracking-wide">
                        {i + 1}. {e.nome}
                      </h3>
                      {e.id === "juridico" && (
                        <Botao pequeno onClick={() => setAba("dossie")} falta={!existe && "Salve o card antes de abrir o dossiê."}>
                          Dossiê de certidões
                        </Botao>
                      )}
                      {e.id === "autorizacao" && (
                        <Copiar
                          texto={`Olá, ${ed.proprietario.nome.split(" ")[0]}. Para a Sarto anunciar o seu imóvel, preciso da autorização assinada${ed.exclusividade === "sim" ? " com exclusividade" : ""}. Vou te enviar o link.`}
                        >
                          Copiar mensagem
                        </Copiar>
                      )}
                    </div>
                    <Itens
                      itens={e.itens}
                      check={check}
                      pasta="captdoc"
                      anexos={ed.anexos}
                      onAnexos={(anexos, c) => setEd({ ...ed, anexos, checklist: c })}
                      auto={{ certidoes: autoCertidoes(cert) }}
                      onMuda={(c) => setEd({ ...ed, checklist: c })}
                    />
                  </div>
                ))}
              </div>
            )}
            {aba === "dados" && (
              <>
                <div className="mb-6 flex items-end gap-2">
                  <label className="text-[12px] font-medium">
                    Preencher pelo CEP
                    <input
                      className="campo mt-1 w-40"
                      inputMode="numeric"
                      value={cep}
                      onChange={(e) => setCep(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && buscarCep()}
                    />
                  </label>
                  <Botao onClick={buscarCep} icone={Search}>
                    Buscar
                  </Botao>
                </div>
                <Formulario grupos={grupos} valor={ed} onMuda={setEd} />
              </>
            )}
            {aba === "fotos" && <Fotos c={ed} onMuda={setEd} />}
          </>
        )}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo="Excluir esta captação?"
        texto="O cadastro e as fotos guardadas neste navegador serão apagados."
        sim="Excluir captação"
        onNao={() => setApaga(false)}
        onSim={() => {
          if (ed) {
            for (const f of ed.fotos) apagar(f);
            apagarAnexos(ed.anexos);
            remover("captacoes", ed.id);
          }
          setApaga(false);
          setEd(null);
        }}
      />
      <Gaveta larga aberta={puxar} titulo="Puxar da varredura" sub="Imóveis dos portais. A captação já entra com os dados do anúncio." onFecha={() => setPuxar(false)}>
        <input
          type="search"
          className="campo mb-4"
          placeholder="Bairro, empreendimento, anunciante ou título"
          aria-label="Buscar na varredura"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        {dados.anuncios.length === 0 ? (
          <Vazio>
            A varredura ainda não trouxe anúncios.{" "}
            <Link href="/varredura" className="underline underline-offset-4">
              Abrir a varredura
            </Link>
          </Vazio>
        ) : (
          <ul className="divide-y divide-linha">
            {dados.anuncios
              .filter((a) => a.status !== "descartado" && (!busca || semAcento(`${a.titulo} ${a.bairro} ${a.empreendimento ?? ""} ${a.anunciante}`).includes(semAcento(busca))))
              .sort((x, y) => Number(y.particular) - Number(x.particular) || y.vistoEm.localeCompare(x.vistoEm))
              .slice(0, 40)
              .map((a) => {
                const u = linkSeguro(a.url);
                const ja = dados.captacoes.find((c) => c.anuncioUrl && c.anuncioUrl === a.url);
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <FotoAnuncio foto={a.foto} className="h-16 w-20 rounded-lg" />
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-medium leading-snug">{a.titulo}</p>
                      <p className="text-[13px] text-cinza">
                        {[
                          a.negocio === "aluguel" ? "Aluguel" : "Venda",
                          a.empreendimento || a.bairro,
                          brl(a.preco, false),
                          a.area ? `${num(a.area)} m²` : "",
                          a.particular ? "do dono" : a.anunciante,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {u && (
                        <a href={u} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-8 items-center gap-1 text-[12px] underline underline-offset-4">
                          Ver no {a.portal} <ExternalLink size={12} aria-hidden />
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ja ? (
                        <Botao
                          pequeno
                          onClick={() => {
                            setPuxar(false);
                            abrir(ja);
                          }}
                        >
                          Já em captação: abrir
                        </Botao>
                      ) : (
                        <BotoesCaptar
                          soVenda
                          a={a}
                          onCaptou={(c) => {
                            avisar(`Na captação de ${c.finalidade === "venda" ? "venda" : "locação"}`);
                            setPuxar(false);
                            abrir(c, "dados");
                          }}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </Gaveta>
    </>
  );
}
