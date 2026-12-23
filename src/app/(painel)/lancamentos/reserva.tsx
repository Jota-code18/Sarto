"use client";
import { Trash2, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { useRascunho } from "@/componentes/rascunho";
import { Botao, Confirmar, cx, Gaveta, ListaInfo, Nota } from "@/componentes/ui";
import { apagarAnexos } from "@/lib/arquivos";
import { agora, br } from "@/lib/datas";
import { condicoesDaReserva } from "@/lib/contratoReserva";
import { condicoesComDesconto, pctTexto } from "@/lib/descontos";
import { type SituacaoAoVivo, situacaoDa } from "@/lib/espelho";
import { brl, num } from "@/lib/formato";
import {
  avisosDaReserva,
  colunaDaOpcao,
  comValores,
  donaDa,
  faltaNaReserva,
  filaDa,
  mesmaVaga,
  novaReserva,
  ocupa,
  opcoesDaReserva,
  valorDeTabela,
  valoresDaTabela,
  valorFinal,
} from "@/lib/reservas";
import { type SiteDoLancamento, vagasLivres } from "@/lib/siteLancamento";
import { acao, useSarto } from "@/lib/store";
import type { Empreendimento, ReservaLancamento } from "@/lib/tipos";
import { Andamento, DocumentosDaReserva, gravarReserva } from "./andamento";
import { ComissaoDaReserva } from "./comissao";
import { ContratoDaReserva } from "./contrato";
import { PlantaMarcada } from "./planta";

const dinheiro = (v: number) => brl(v, !Number.isInteger(v));

const CIVIL = ["solteiro(a)", "casado(a)", "divorciado(a)", "viúvo(a)", "em união estável"];

/** O que se digita na ficha; situação, documentos e valores ficam fora, para gravar um não mexer no outro */
type Ficha = Pick<
  ReservaLancamento,
  | "id"
  | "empreendimento"
  | "unidade"
  | "cliente"
  | "cpf"
  | "rg"
  | "nacionalidade"
  | "estadoCivil"
  | "profissao"
  | "telefone"
  | "email"
  | "endereco"
  | "conta"
  | "vaga"
  | "opcao"
  | "entradaVezes"
  | "corretorId"
  | "obs"
  | "criadoEm"
>;
const fichaDe = (r: ReservaLancamento): Ficha => ({
  id: r.id,
  empreendimento: r.empreendimento,
  unidade: r.unidade,
  cliente: r.cliente,
  cpf: r.cpf,
  rg: r.rg,
  nacionalidade: r.nacionalidade,
  estadoCivil: r.estadoCivil,
  profissao: r.profissao,
  telefone: r.telefone,
  email: r.email,
  endereco: r.endereco,
  conta: r.conta,
  vaga: r.vaga,
  opcao: r.opcao,
  entradaVezes: r.entradaVezes,
  corretorId: r.corretorId,
  obs: r.obs,
  criadoEm: r.criadoEm,
});

/**
 * A reserva que a Sarto fez para um cliente, como uma linha da planilha: dados do cliente, unidade, vaga,
 * opção e observações. Pavimento, tipologia, área, vista e valores vêm da tabela; com vaga, do bloco com vaga.
 */
export function GavetaReserva({
  e,
  aoVivo,
  site,
  reserva,
  instante,
  onFecha,
}: {
  e: Empreendimento;
  aoVivo: SituacaoAoVivo | null;
  /** o que a incorporadora publica no tour: as vagas viram lista, com o lugar de cada uma na planta */
  site: SiteDoLancamento | null;
  reserva: ReservaLancamento | null;
  /** a hora de agora, para o bloqueio vencer com a tela aberta */
  instante: string;
  onFecha: () => void;
}) {
  const { remover, avisar } = acao();
  const { reservas: todas, minutas, assinaturas, corretores } = useSarto().dados;
  const fichas = useMemo(() => todas.map(fichaDe), [todas]);
  const [ed, setEd] = useState<Ficha | null>(null);
  const [apaga, setApaga] = useState(false);
  /** a reserva que acabou de ser criada: a tela segue aberta e vai para os documentos */
  const [criada, setCriada] = useState("");
  const docs = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: abre de novo só quando muda a reserva
  useEffect(() => setEd(reserva && fichaDe(reserva)), [reserva?.id]);
  useEffect(() => {
    if (!criada) return;
    docs.current?.scrollIntoView({ block: "start" });
    docs.current?.focus({ preventScroll: true });
    setCriada("");
  }, [criada]);
  // um rascunho por lançamento: a reserva nova de um não aparece para recuperar no outro
  const avisoRascunho = useRascunho(`reserva-${e.id}`, ed, setEd, fichas);

  const antes = ed ? todas.find((x) => x.id === ed.id) : undefined;
  const opcoes = opcoesDaReserva(e, antes && ed?.opcao === antes.opcao ? antes : undefined);
  const deOutras = todas.filter((x) => x.empreendimento === e.id && x.id !== ed?.id && ocupa(x) && x.vaga).map((x) => x.vaga);
  const livres = ed && site?.vagas.length ? vagasLivres(site.vagas, [...(aoVivo?.vagasOcupadas ?? []), ...deOutras], ed.vaga) : [];
  const vagaNaPlanta = ed?.vaga ? site?.vagas.find((v) => mesmaVaga(v.n, ed.vaga)) : undefined;
  const plantaDaVaga = vagaNaPlanta && site?.plantas.find((p) => p.i === vagaNaPlanta.planta);
  const unidades = useMemo(() => e.tabela?.unidades.map((u) => u.n) ?? [], [e.tabela]);
  const grupos: GrupoDef[] = [
    {
      grupo: "Cliente",
      campos: [
        { k: "cliente", nome: "Nome", obrigatorio: true, col: 6 },
        { k: "cpf", nome: "CPF", tipo: "doc", obrigatorio: true, col: 2 },
        { k: "telefone", nome: "Telefone", tipo: "tel", col: 2 },
        { k: "email", nome: "E-mail", tipo: "email", col: 2 },
        { k: "rg", nome: "RG e órgão emissor", col: 2 },
        { k: "nacionalidade", nome: "Nacionalidade", col: 2, sugestoes: ["brasileira", "brasileiro"] },
        { k: "estadoCivil", nome: "Estado civil", col: 2, sugestoes: CIVIL },
        { k: "profissao", nome: "Profissão", col: 2 },
        { k: "endereco", nome: "Endereço completo", col: 4, dica: "Rua, número, bairro, cidade, UF e CEP, como sai no contrato." },
        { k: "conta", nome: "Conta ou Pix para devolução", col: 6, dica: "Banco, agência e conta, ou a chave Pix. É para onde a incorporadora devolve se houver desistência." },
      ],
    },
    {
      grupo: "Unidade e pagamento",
      descricao: "Pavimento, tipologia e valores vêm da tabela. Com nº de vaga, os valores são os com vaga.",
      campos: [
        { k: "unidade", nome: "Unidade", obrigatorio: true, col: 2, sugestoes: unidades },
        livres.length
          ? {
              k: "vaga",
              nome: "Vaga nº",
              tipo: "opcoes",
              col: 2,
              // a vaga da própria reserva fica como foi escrita, mesmo que o site use "048" e ela "48"
              opcoes: [{ id: "", nome: "Sem vaga" }, ...livres.map((v) => ({ id: mesmaVaga(v.n, ed?.vaga ?? "") ? (ed?.vaga ?? v.n) : v.n, nome: `${v.n} · ${v.lugar}` }))],
              dica: aoVivo ? "Só as livres no site e nas reservas da Sarto." : "A situação das vagas ainda não foi lida: confirme com a incorporadora.",
            }
          : { k: "vaga", nome: "Vaga nº", col: 2, dica: "Em branco, a reserva é sem vaga." },
        ...(opcoes.length
          ? [
              {
                k: "opcao",
                nome: "Opção escolhida",
                tipo: "opcoes" as const,
                col: 2 as const,
                opcoes: [{ id: "", nome: "A escolher" }, ...opcoes.map((o) => ({ id: o, nome: o }))],
              },
            ]
          : []),
        // na condição com desconto não há entrada da tabela para parcelar
        ...(condicoesComDesconto(e.descontos).some((c) => c.nome === ed?.opcao)
          ? []
          : [{ k: "entradaVezes", nome: "Entrada em quantas vezes", tipo: "numero" as const, col: 2 as const, dica: "Em branco, o saldo da entrada é pago de uma vez." }]),
        {
          k: "corretorId",
          nome: "Corretor da venda",
          tipo: "opcoes",
          col: 4,
          opcoes: [
            { id: "", nome: "A escolher" },
            // quem saiu da Sarto só aparece na reserva que já era dele
            ...corretores.filter((c) => c.status !== "inativo" || c.id === ed?.corretorId).map((c) => ({ id: c.id, nome: c.nome })),
          ],
        },
        { k: "obs", nome: "Observações", tipo: "area", col: 6 },
      ],
    },
  ];

  const inteira = ed ? { ...(antes ?? novaReserva(e.id, ed.criadoEm)), ...ed } : null;
  const pronta = inteira ? comValores(inteira, antes, e, instante) : null;
  // reserva nova numa unidade que já é de outro cliente da Sarto entra na fila
  const dona = pronta && !antes ? donaDa(pronta, todas) : undefined;
  const tomada =
    !!pronta && !antes && !dona && !!e.tabela?.unidades.some((x) => x.n === pronta.unidade) && ["reservada", "indisponivel"].includes(situacaoDa(e, pronta.unidade, aoVivo));
  const naFila = pronta ? filaDa(e.id, pronta.unidade, todas).length : 0;
  const u = pronta ? e.tabela?.unidades.find((x) => x.n === pronta.unidade) : undefined;
  const deHoje = pronta && antes ? valoresDaTabela(e, pronta.unidade, pronta.vaga) : null;
  const tabelaMudou = !!deHoje && !!pronta && (deHoje.versao !== pronta.versao || deHoje.valores.join() !== pronta.valores.join());
  const avisos = pronta ? avisosDaReserva(pronta, e, aoVivo) : [];
  const manual = !e.fonteSituacao;
  const naoSalva = !!antes && JSON.stringify(ed) !== JSON.stringify(fichaDe(antes));

  const gravar = (fila: boolean) => {
    if (!inteira) return;
    const quando = agora();
    const nova = comValores(fila ? { ...inteira, filaEm: quando } : inteira, antes, e, quando);
    const falta = faltaNaReserva(nova, e, todas);
    if (falta) return avisar(falta, "erro");
    gravarReserva(e, nova, antes);
    if (fila || antes) {
      avisar(fila ? `${nova.cliente} entrou na fila da unidade ${nova.unidade}.` : `Reserva da unidade ${nova.unidade} salva.`, "ok");
      return onFecha();
    }
    // reserva nova: a mesma tela passa a ser a da reserva salva, para anexar os documentos sem procurar por ela
    avisar(`Reserva da unidade ${nova.unidade} salva. Anexe os documentos do cliente.`, "ok");
    setEd(fichaDe(nova));
    setCriada(nova.id);
  };
  const pedirExclusao = () => {
    // contrato enviado ou assinado é prova do que foi combinado: não sai do painel por engano
    if (assinaturas.some((a) => a.reservaId === antes?.id)) return avisar("Esta reserva tem contrato no ClickSign. Encerre a reserva em vez de excluir.", "erro");
    if (antes?.docs?.contrato) return avisar("Esta reserva tem o contrato anexado. Encerre a reserva em vez de excluir, ou tire o anexo antes.", "erro");
    if (antes?.comissaoEm) return avisar("A comissão desta reserva está no financeiro. Encerre a reserva em vez de excluir.", "erro");
    setApaga(true);
  };
  const excluir = () => {
    if (!antes) return;
    apagarAnexos(antes.docs);
    for (const m of minutas) if (m.reservaId === antes.id) remover("minutas", m.id);
    remover("reservas", antes.id);
    gravarReserva(e, null, antes);
    avisar(`Reserva da unidade ${antes.unidade} excluída.`, "ok");
    setApaga(false);
    onFecha();
  };

  return (
    <>
      <Gaveta
        aberta={!!ed}
        larga
        titulo={antes ? `Reserva de ${antes.cliente}` : "Nova reserva"}
        sub={`${e.nome}${antes ? ` · feita em ${br(antes.criadoEm)}` : ""}`}
        onFecha={onFecha}
        rodape={
          <>
            {antes && (
              <Botao tom="texto" icone={Trash2} onClick={pedirExclusao}>
                Excluir
              </Botao>
            )}
            {(dona || tomada) && (
              <Botao tom={dona ? "cheio" : "linha"} icone={Users} onClick={() => gravar(true)}>
                Pôr na fila
              </Botao>
            )}
            {!dona && (
              <Botao tom="cheio" onClick={() => gravar(false)}>
                Salvar reserva
              </Botao>
            )}
          </>
        }
      >
        {avisoRascunho}
        {ed && pronta && (
          <div className="space-y-6">
            {antes && <Andamento e={e} r={antes} instante={instante} />}
            <Formulario
              grupos={grupos}
              valor={ed}
              onMuda={setEd}
              depois={{
                // junto dos dados do cliente, e não no fim da tela
                conta: (
                  <section aria-label="Documentos do cliente" className="border-t border-linha pt-4">
                    <h3 ref={docs} tabIndex={-1} className="mb-1 scroll-mt-4 text-[13px] font-semibold uppercase tracking-wide outline-none">
                      Documentos do cliente
                    </h3>
                    {antes ? (
                      <DocumentosDaReserva e={e} r={antes} />
                    ) : (
                      <p className="text-[13px] text-cinza">
                        Salve a reserva para anexar aqui: documento com foto e CPF, certidão, comprovante de residência e o do pagamento. O contrato entra mais abaixo.
                      </p>
                    )}
                  </section>
                ),
              }}
            />
            {dona && (
              <Nota tom="alerta">
                A unidade {pronta.unidade} já tem reserva da Sarto, de {dona.cliente}. Este cliente entra na fila, em {naFila + 1}º.
              </Nota>
            )}
            {tomada && (
              <Nota tom="alerta">A unidade {pronta.unidade} não aparece livre. Se a reserva já é deste cliente, salve. Se é de outra pessoa, ponha este cliente na fila.</Nota>
            )}
            {avisos.map((a) => (
              <Nota key={a} tom="alerta">
                {a}
              </Nota>
            ))}
            {antes ? (
              <>
                <ContratoDaReserva e={e} r={antes} instante={instante} naoSalva={naoSalva} />
                <ComissaoDaReserva key={antes.id} e={e} r={antes} naoSalva={naoSalva} />
              </>
            ) : (
              <p className="text-[13px] text-cinza">
                {dona
                  ? "Na fila, a unidade não fica bloqueada e o preço só é guardado quando chegar a vez deste cliente."
                  : "Ao salvar, a unidade fica bloqueada por 24 h até a incorporadora confirmar, e esta tela continua aberta para anexar os documentos e o contrato."}
              </p>
            )}
            {vagaNaPlanta && plantaDaVaga && (
              <section aria-label="Lugar da vaga">
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Vaga {vagaNaPlanta.n}</h3>
                <PlantaMarcada key={vagaNaPlanta.n} id={e.id} planta={plantaDaVaga} x={vagaNaPlanta.x} y={vagaNaPlanta.y} rotulo={`a vaga ${vagaNaPlanta.n}`} />
              </section>
            )}
            {u && (
              <section>
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide">Unidade {u.n}</h3>
                <ListaInfo
                  itens={[
                    ["Pavimento", u.pavimento ? `${u.pavimento}º` : "Térreo"],
                    ["Tipologia", u.tipologia],
                    ["Área privativa", u.area ? `${num(u.area, 2)} m²` : ""],
                    ["Vista", u.vista],
                  ]}
                />
              </section>
            )}
            {pronta.colunas.length > 0 && (
              <section>
                <h3 className="text-[13px] font-semibold uppercase tracking-wide">Valores · {pronta.bloco}</h3>
                <p className="mb-2 text-[12px] text-cinza">
                  Tabela {pronta.versao || "sem versão"}
                  {antes?.filaEm
                    ? ", de hoje: na fila, o preço ainda não fica guardado."
                    : antes
                      ? ", guardados no dia da reserva."
                      : dona
                        ? ", de hoje."
                        : ", guardados ao salvar."}
                  {pronta.opcao && !pronta.desconto ? ` Em destaque, o que vale para a ${pronta.opcao}.` : ""}
                </p>
                {pronta.desconto && (
                  <div className="mb-3 rounded-[var(--radius-campo)] bg-linho px-3 py-3 text-[14px]">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span>
                        {pronta.desconto.nome}, com {pctTexto(pronta.desconto.pct)} de desconto
                      </span>
                      <span className="tabular-nums">
                        <s className="text-[13px] text-cinza">{dinheiro(valorDeTabela(pronta))}</s> <b className="font-semibold">{dinheiro(valorFinal(pronta))}</b>
                      </span>
                    </p>
                    <p className="mt-1 text-[13px] text-cinza">Como o cliente paga: {condicoesDaReserva(pronta)}.</p>
                  </div>
                )}
                <dl className="divide-y divide-linha rounded-[var(--radius-campo)] border border-linha">
                  {pronta.colunas.map((c, i) => {
                    const destaque = !pronta.desconto && colunaDaOpcao(c, pronta.opcao);
                    return (
                      <div key={c + String(i)} className={cx("flex items-baseline justify-between gap-3 px-3 py-2 text-[14px]", destaque && "bg-linho font-semibold")}>
                        <dt>{c}</dt>
                        <dd className="tabular-nums">{dinheiro(pronta.valores[i] ?? 0)}</dd>
                      </div>
                    );
                  })}
                </dl>
                {tabelaMudou && deHoje && (
                  <p className="mt-2 text-[12px] text-cinza">
                    A tabela atual ({deHoje.versao || "sem versão"}) dá {dinheiro(deHoje.valores[0] ?? 0)} para esta unidade. A reserva mantém o preço do dia em que foi feita.
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </Gaveta>

      <Confirmar
        aberta={apaga}
        titulo="Excluir a reserva?"
        texto={`Os dados, os documentos e o contrato do cliente saem do painel e não voltam. Se ele só desistiu, prefira encerrar.${manual && antes && !antes.filaEm && !antes.encerrada ? ` A unidade ${antes?.unidade ?? ""} volta a aparecer livre.` : ""}`}
        sim="Excluir"
        onSim={excluir}
        onNao={() => setApaga(false)}
      />
    </>
  );
}
