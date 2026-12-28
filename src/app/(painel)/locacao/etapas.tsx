"use client";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { BuscarCep } from "@/componentes/cep";
import { AluguelEscalonado } from "@/componentes/condicoes";
import { ContasPagamento } from "@/componentes/contasPagamento";
import { type ComDossieNovo, comDossieNovo } from "@/componentes/escolhaDoContrato";
import { BarraDaEscolha } from "@/componentes/escolhas";
import { EscolherCertidoes } from "@/componentes/escolherCertidoes";
import { EscolherDocumentos } from "@/componentes/escolherDocumentos";
import { ReguaDoContrato } from "@/componentes/emails";
import { Formulario, type GrupoDef, obrigatoriosVazios } from "@/componentes/formulario";
import { usePosso } from "@/componentes/ficha";
import { type LigacaoEmail, useLigacao } from "@/componentes/ligacoes";
import { Coproprietarios, OutrosFiadores, QuemMaisAluga } from "@/componentes/partesDoContrato";
import { Botao, cx, ListaInfo, Nota } from "@/componentes/ui";
import { prazoDaAdministracao, trocarModalidade } from "@/lib/administracao";
import { certidoesPorEscolher, resumoDossie } from "@/lib/certidoes";
import { faltaNasFaixas } from "@/lib/condicoes";
import { comContas, contasDe, faltaNasContas } from "@/lib/contasPagamento";
import { procuradorDe } from "@/lib/contatos";
import { br } from "@/lib/datas";
import { concluirEscolha, faltaEscolher, resumoDocumentos, situacaoDocumentos } from "@/lib/documentos";
import { coproprietariosDe, donosDe, faltaNosDonos, faltaNosOcupantes, ocupantesDe } from "@/lib/donos";
import { nomePasso, reguaDe } from "@/lib/emails";
import { encargosNoBoletoDoMes } from "@/lib/encargos";
import { brl, num } from "@/lib/formato";
import { emLocacao, intermediacao, NOMES_FINALIDADE, NOMES_GARANTIA, semInquilino, taxaAdm, tipoGarantia } from "@/lib/locacao";
import { emFrase, faltaNaQualificacao, faltaNasOutrasPartes, fiadoresDe, outrosInquilinosDe } from "@/lib/partes";
import { chaveRascunho, guardarRascunho, lerRascunho } from "@/lib/rascunho";
import { acao, useSarto } from "@/lib/store";
import type { Contrato, Pessoa } from "@/lib/tipos";
import { GRUPOS, gruposDe } from "./campos";

const CHAVE = chaveRascunho("contrato-etapa", "novo");
/** A etapa em que o cadastro parou neste aparelho */
export const etapaGuardada = () => {
  const n = lerRascunho<number>(localStorage, CHAVE, Date.now())?.valor;
  return typeof n === "number" && n >= 0 && n < ETAPAS.length ? n : 0;
};

/** Os campos de uma seção do formulário completo, na ordem pedida; sem lista, todos */
function secao(nome: string, ks?: string[]): GrupoDef {
  const g = GRUPOS.find((x) => x.grupo === nome);
  if (!g) throw new Error(`seção ${nome} não existe`);
  return ks ? { ...g, campos: ks.flatMap((k) => g.campos.filter((c) => c.k === k)) } : g;
}

/** O contrato em cadastro, com o dossiê que nasce junto dele */
export type ContratoNovo = ComDossieNovo<Contrato>;

interface Etapa {
  id: string;
  nome: string;
  grupos: GrupoDef[];
  /** sem isto o contrato não é salvo */
  falta?: (k: Contrato) => string[];
  /** ainda por fazer nesta etapa, sem segurar o contrato */
  aberto?: (k: ContratoNovo) => boolean;
}
const ETAPAS: Etapa[] = [
  {
    id: "imovel",
    nome: "Imóvel",
    grupos: [
      secao("Imóvel", [
        "modalidade",
        "finalidade",
        "honorarios",
        "cep",
        "endereco",
        "bairro",
        "cidade",
        "uf",
        "matricula",
        "cartorio",
        "codigos.iptu",
        "imovel",
        "codigo",
        "mobilia",
        "moveis",
        "regrasDono",
      ]),
    ],
  },
  {
    id: "inquilino",
    nome: "Inquilino",
    grupos: [secao("Inquilino"), secao("Garantia e seguro")],
    falta: (k) => (semInquilino(k) ? [] : [...faltaNasOutrasPartes(k), ...faltaNosOcupantes(k.ocupantes)]),
  },
  {
    id: "valores",
    nome: "Valores",
    grupos: [secao("Prazo e reajuste", ["inicio", "fim", "indice"]), secao("Aluguel e encargos"), secao("Multas")],
    falta: (k) => (semInquilino(k) ? [] : faltaNasFaixas(k.faixas)),
  },
  { id: "mensagens", nome: "Mensagens", grupos: [] },
  {
    id: "repasse",
    nome: "Repasse",
    grupos: [secao("Proprietário"), secao("Procurador do proprietário"), secao("Taxas e repasse"), secao("Contrato de administração")],
    falta: (k) => [...faltaNosDonos(k.coproprietarios), ...(intermediacao(k) ? [] : faltaNasContas(k))],
  },
  // depois das partes e da garantia: são elas que dizem o que a lista sugere
  { id: "documentos", nome: "Documentos", grupos: [], aberto: faltaEscolher },
  { id: "certidoes", nome: "Certidões", grupos: [], aberto: (k) => !k.dossieNovo || certidoesPorEscolher(k.dossieNovo) },
  { id: "conferir", nome: "Conferir", grupos: [] },
];
/** Sem cobrança não há mensagem a mandar; no imóvel ainda sem inquilino, some também a etapa dele */
const etapasDe = (k: Contrato, comDossie: boolean) => {
  // quem não monta dossiê não vê a etapa das certidões
  const lista = comDossie ? ETAPAS : ETAPAS.filter((e) => e.id !== "certidoes");
  if (emLocacao(k)) return lista;
  return lista.filter((e) => e.id !== "mensagens" && !(semInquilino(k) && e.id === "inquilino")).map((e) => (e.id === "repasse" ? { ...e, nome: "Proprietário" } : e));
};
/** As duas escolhas ocupam a tela: sem texto sobrando, para caber sem rolar */
const DE_ESCOLHA: Record<string, string> = {
  documentos: "Já vem marcado pelo caso: garantia, mobília e pessoa física ou empresa. Desmarque o que não vai pedir.",
  certidoes: "Já vêm marcadas as de uso comum. Desmarque o que não vai pedir. Sem nenhuma, o contrato nasce sem dossiê.",
};
/** A escolha dos documentos e a das certidões pedem a tela inteira, sem o modo ao lado */
export const etapaDeEscolha = (k: Contrato, etapa: number, comDossie: boolean) => {
  const etapas = etapasDe(k, comDossie);
  return !!DE_ESCOLHA[etapas[Math.min(etapa, etapas.length - 1)].id];
};
const faltaNa = (e: Etapa, k: Contrato) => [
  ...obrigatoriosVazios(
    e.grupos.flatMap((g) => g.campos),
    k,
  ),
  ...(e.falta?.(k) ?? []),
];
const completa = (e: Etapa, k: ContratoNovo) => !faltaNa(e, k).length && !e.aberto?.(k);

function Mensagens({ k, onMuda }: { k: Contrato; onMuda: (k: Contrato) => void }) {
  const cfg = useLigacao<LigacaoEmail>("/api/emails");
  const auto = useSarto((s) => s.regras.emailAuto);
  return (
    <div className="space-y-5">
      <Formulario
        grupos={[
          {
            grupo: "Mensagens ao inquilino",
            descricao: "O aviso leva o valor do dia, com multa e juros se atrasou, e o Pix do boleto quando ele existir.",
            campos: secao("Inquilino").campos.filter((c) => c.k === "inquilino.email" || c.k === "inquilino.tel"),
          },
        ]}
        valor={k}
        onMuda={onMuda}
      />
      <ReguaDoContrato k={k} onMuda={(regua) => onMuda({ ...k, regua })} />
      {cfg && !cfg.ligado && <Nota>O envio de e-mail ainda não está ligado ao painel. A escolha fica guardada e vale quando ele for ligado.</Nota>}
      {cfg?.ligado && !auto && <Nota>Os avisos automáticos estão desligados em Configurações. Por enquanto, eles saem só pelo botão em Cobranças.</Nota>}
    </div>
  );
}

const nomes = (l: { nome: string }[]) => l.map((x) => x.nome).join(", ");
/** O que falta de cada pessoa para o contrato: não impede de salvar, mas a minuta espera */
const qualificacoes = (ps: Pessoa[]) =>
  ps
    .filter((p) => p.nome.trim())
    .flatMap((p) => (faltaNaQualificacao(p).length ? [`${p.nome}: falta ${emFrase(faltaNaQualificacao(p))}`] : []))
    .join("; ") || "completa";

function Conferir({ k, etapas, onIr, resumoDoQueFalta }: { k: ContratoNovo; etapas: Etapa[]; onIr: (i: number) => void; resumoDoQueFalta: RefObject<HTMLElement | null> }) {
  const regras = useSarto((s) => s.regras);
  const documentos = useSarto((s) => s.dados.documentos);
  const s = situacaoDocumentos({ ...k, contratoId: k.id }, documentos);
  const docs = resumoDocumentos(s.filter((x) => !x.item.dado));
  const adm = !intermediacao(k);
  const vago = semInquilino(k);
  const garantia = tipoGarantia(k);
  const regua = reguaDe(k, regras);
  const donos = donosDe(k);
  const resumo: Record<string, [string, ReactNode][]> = {
    imovel: [
      ["Imóvel", k.imovel],
      ["Endereço", [k.endereco, k.bairro, k.cidade, k.uf].filter(Boolean).join(", ")],
      ["Matrícula", [k.matricula, k.cartorio].filter(Boolean).join(", ") || "a informar"],
      ["Finalidade", k.finalidade ? NOMES_FINALIDADE[k.finalidade] : "a definir"],
      ["A Sarto", vago ? "administra, ainda sem inquilino" : adm ? "administra: cobra e repassa" : "só intermediou a locação"],
    ],
    inquilino: [
      ["Inquilino", k.inquilino.nome],
      ...(outrosInquilinosDe(k).length ? ([["Outros inquilinos", nomes(outrosInquilinosDe(k))]] as [string, string][]) : []),
      ["Ocupantes", nomes(ocupantesDe(k)) || "nenhum"],
      ["Garantia", [garantia ? NOMES_GARANTIA[garantia] : "a definir", nomes(fiadoresDe(k))].filter(Boolean).join(": ")],
      ["Qualificação", qualificacoes([k.inquilino, ...outrosInquilinosDe(k), ...fiadoresDe(k)])],
    ],
    valores: vago
      ? [
          ["Aluguel pretendido", k.aluguel ? brl(k.aluguel) : "a combinar"],
          ["Condomínio", k.condominio ? brl(k.condominio) : "não informado"],
          ["IPTU por mês", k.iptuMensal ? brl(k.iptuMensal) : "não informado"],
        ]
      : [
          ["Aluguel", brl(k.aluguel)],
          ["Boleto do mês", brl(k.aluguel + encargosNoBoletoDoMes(k))],
          ["Vigência", `${br(k.inicio)} a ${br(k.fim)}`],
          ["Vencimento", `dia ${k.diaVencimento}`],
        ],
    mensagens: [["Avisos por e-mail", regua.length ? regua.map((p) => nomePasso(p).toLowerCase()).join(", ") : "não manda"]],
    repasse: [
      ["Proprietário", k.proprietario.nome],
      ...(coproprietariosDe(k).length ? ([["Coproprietários", nomes(coproprietariosDe(k))]] as [string, string][]) : []),
      ["Qualificação", qualificacoes([k.proprietario, ...(procuradorDe(k.proprietario) ? [procuradorDe(k.proprietario) as Pessoa] : []), ...coproprietariosDe(k)])],
      ...(adm
        ? ([
            ["Taxa da Sarto", `${num(taxaAdm(k, regras))}%`],
            ["Repasse", donos.map((d) => `${d.nome}: ${num(d.parte)}%, ${[d.pix && `Pix ${d.pix}`, d.conta].filter(Boolean).join(", ") || "sem conta nem Pix"}`).join("; ")],
          ] as [string, string][])
        : []),
      ...(vago ? ([["Contrato de administração", prazoDaAdministracao(k, regras) || "sem data de assinatura"]] as [string, string][]) : []),
    ],
    documentos: [
      ...(faltaEscolher(k) ? ([["Escolha", "a concluir; o contrato pode ser salvo antes dela"]] as [string, string][]) : []),
      ["A obter", String(docs.faltam)],
      ["Já no painel", String(docs.ok)],
      ["Fora da seleção", String(s.filter((x) => x.estado === "dispensado" || x.estado === "opcional").length)],
    ],
    certidoes: k.dossieNovo?.certidoes.length
      ? [
          ...(certidoesPorEscolher(k.dossieNovo) ? ([["Escolha", "a concluir; o contrato pode ser salvo antes dela"]] as [string, string][]) : []),
          ["A emitir", String(resumoDossie(k.dossieNovo.certidoes).pendentes)],
          ["De quem", nomes(k.dossieNovo.partes)],
        ]
      : [["Dossiê", k.dossieNovo ? "nenhuma certidão marcada: o contrato nasce sem dossiê" : "a escolher; dá para abrir depois, na aba Dossiê"]],
  };
  const presas = etapas.flatMap((e, i) => (faltaNa(e, k).length ? [{ i, nome: e.nome, falta: faltaNa(e, k) }] : []));
  return (
    <div className="space-y-6">
      {presas.length > 0 && (
        <section ref={resumoDoQueFalta} tabIndex={-1} aria-label="Falta para salvar" className="rounded-[var(--radius-cartao)] bg-linho p-4 outline-none">
          <h3 className="text-[15px] font-semibold">Falta para salvar</h3>
          <ul className="mt-1">
            {presas.map((x) => (
              <li key={x.nome}>
                <button type="button" className="min-h-11 py-1 text-left text-[13px] underline underline-offset-4" onClick={() => onIr(x.i)}>
                  {x.nome}: {x.falta.join(", ")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {etapas.slice(0, -1).map((e, i) => {
        const falta = faltaNa(e, k);
        return (
          <section key={e.id} aria-label={e.nome} className="border-b border-linha pb-5 last:border-0">
            <div className="mb-1 flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-semibold">{e.nome}</h3>
              <Botao pequeno tom="texto" onClick={() => onIr(i)}>
                Mudar
              </Botao>
            </div>
            <ListaInfo itens={resumo[e.id]} />
            {falta.length > 0 && <p className="mt-2 text-[13px] text-erro">Falta: {falta.join(", ")}.</p>}
          </section>
        );
      })}
      <p className="text-[13px] text-cinza">
        {vago
          ? "Depois de salvar, o imóvel abre em Checklist e documentos. Os códigos das contas ficam em Dados do contrato."
          : "Depois de salvar, o contrato abre em Checklist e documentos. Códigos das contas, DIMOB e condições especiais ficam em Dados do contrato."}
      </p>
    </div>
  );
}

/**
 * Contrato novo, uma decisão de cada vez e em qualquer ordem: só o salvar exige os campos necessários,
 * e diz em que etapa cada um está. O que foi digitado e a etapa ficam no aparelho até salvar.
 */
export function CadastroEmEtapas({
  k,
  etapa,
  onEtapa,
  onMuda,
  onInteiro,
  onSalvar,
}: {
  k: ContratoNovo;
  etapa: number;
  onEtapa: (n: number) => void;
  onMuda: (k: ContratoNovo) => void;
  onInteiro: () => void;
  onSalvar: () => void;
}) {
  const topo = useRef<HTMLHeadingElement>(null);
  const lista = useRef<HTMLOListElement>(null);
  const resumoDoQueFalta = useRef<HTMLElement>(null);
  const etapas = etapasDe(k, usePosso("dossies", true));
  const n = Math.min(etapa, etapas.length - 1);
  const e = etapas[n];
  const ultima = n === etapas.length - 1;
  const falta = ultima ? etapas.flatMap((x) => faltaNa(x, k)) : faltaNa(e, k);
  const primeira = useRef(true);
  // etapa nova começa do topo, e o leitor de tela ouve o nome dela
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda quando a etapa muda
  useEffect(() => {
    // no celular a lista rola de lado: a etapa da vez não pode ficar escondida
    const l = lista.current;
    const b = l?.querySelector<HTMLElement>('[aria-current="step"]');
    if (l && b && (b.offsetLeft < l.scrollLeft || b.offsetLeft + b.offsetWidth > l.scrollLeft + l.clientWidth)) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    topo.current?.focus();
    topo.current?.scrollIntoView({ block: "start" });
  }, [n]);
  const ir = (i: number, base: ContratoNovo = k) => {
    guardarRascunho(localStorage, CHAVE, i, Date.now());
    // o rascunho do dossiê acompanha quem está no contrato agora
    const n = etapas[i].id === "certidoes" ? comDossieNovo(base, { ...base, contratoId: base.id }) : base;
    if (n !== k) onMuda(n);
    onEtapa(i);
  };
  const seguir = () => {
    if (ultima) {
      if (!falta.length) return onSalvar();
      resumoDoQueFalta.current?.focus();
      resumoDoQueFalta.current?.scrollIntoView({ block: "center" });
      return acao().avisar(`Falta: ${falta.join(", ")}`, "erro");
    }
    // nas duas escolhas, seguir é concluir
    const feita = acao().feito();
    if (e.id === "documentos") return ir(n + 1, { ...k, ...concluirEscolha(k, feita) });
    if (e.id === "certidoes" && k.dossieNovo) return ir(n + 1, { ...k, dossieNovo: { ...k.dossieNovo, selecao: { feita } } });
    ir(n + 1);
  };
  const deEscolha = DE_ESCOLHA[e.id]?.replace("garantia, ", semInquilino(k) ? "" : "garantia, ");
  const quemTemCertidao = semInquilino(k) ? { etapa: "repasse", nome: "proprietário" } : { etapa: "inquilino", nome: "inquilino" };
  const botoes = (
    <>
      {n > 0 && (
        <Botao icone={ArrowLeft} onClick={() => ir(n - 1)}>
          <span className={cx(deEscolha && "max-sm:sr-only")}>Voltar</span>
        </Botao>
      )}
      <Botao tom="cheio" className={cx(deEscolha && "max-sm:flex-1")} icone={ultima ? Check : ArrowRight} onClick={seguir}>
        {ultima ? "Salvar contrato" : `Continuar para ${etapas[n + 1].nome.toLowerCase()}`}
      </Botao>
    </>
  );
  return (
    <div>
      <nav aria-label="Etapas do contrato" className="sticky -top-6 z-10 -mx-5 -mt-6 mb-4 border-b border-linha bg-papel px-5 py-2 sm:-mx-7 sm:px-7">
        <ol ref={lista} className="relative -mx-1 flex gap-1 overflow-x-auto">
          {etapas.map((x, i) => (
            <li key={x.id} className="shrink-0">
              <button
                type="button"
                aria-current={i === n ? "step" : undefined}
                className={cx("toque inline-flex items-center gap-1.5 rounded-full px-3 text-[13px] hover:bg-linho", i === n ? "bg-linho font-medium" : "text-cinza")}
                onClick={() => ir(i)}
              >
                {x.nome}
                {i < etapas.length - 1 &&
                  (completa(x, k) ? (
                    <Check role="img" aria-label="completa" className="size-3.5" />
                  ) : (
                    <span role="img" aria-label="a preencher" className="size-1.5 rounded-full border border-cinza" />
                  ))}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className={cx("flex flex-wrap items-baseline justify-between gap-x-4", deEscolha ? "mb-3" : "mb-6")}>
        <h3 ref={topo} tabIndex={-1} className="scroll-mt-20 text-[20px] font-medium outline-none">
          {e.nome}
        </h3>
        {deEscolha && <p className="text-[13px] text-cinza max-lg:order-last max-lg:w-full lg:flex-1">{deEscolha}</p>}
        <span className="text-[13px] text-cinza">
          Etapa {n + 1} de {etapas.length}
        </span>
      </div>

      {e.id === "mensagens" ? (
        <Mensagens k={k} onMuda={onMuda} />
      ) : e.id === "conferir" ? (
        <Conferir k={k} etapas={etapas} onIr={ir} resumoDoQueFalta={resumoDoQueFalta} />
      ) : e.id === "documentos" ? (
        <EscolherDocumentos partes={{ ...k, contratoId: k.id }} onMuda={(x) => onMuda({ ...k, ...x })} />
      ) : e.id === "certidoes" ? (
        k.dossieNovo ? (
          <EscolherCertidoes ds={k.dossieNovo} onMuda={(dossieNovo) => onMuda({ ...k, dossieNovo })} />
        ) : (
          <Nota>
            As certidões são {semInquilino(k) ? "de quem é dono do imóvel" : "de quem aluga e de quem garante"}.{" "}
            <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => ir(etapas.findIndex((x) => x.id === quemTemCertidao.etapa))}>
              Preencha o nome do {quemTemCertidao.nome}
            </button>{" "}
            para escolher.
          </Nota>
        )
      ) : (
        <Formulario
          key={e.id}
          grupos={gruposDe(e.grupos, k)}
          valor={k}
          onMuda={(n) => onMuda(trocarModalidade(k, n))}
          depois={{
            cep: <BuscarCep sozinho cep={k.cep ?? ""} onAchou={(x) => onMuda({ ...k, ...x })} />,
            ...(semInquilino(k) ? {} : { iptuMensal: <AluguelEscalonado k={k} onMuda={(m) => onMuda({ ...k, ...m })} /> }),
            inquilino: <QuemMaisAluga k={k} onMuda={onMuda} />,
            fiador: <OutrosFiadores lista={k.outrosFiadores} onMuda={(outrosFiadores) => onMuda({ ...k, outrosFiadores })} />,
            ...(intermediacao(k)
              ? {}
              : {
                  "proprietario.email": (
                    <ContasPagamento contas={contasDe(k.proprietario)} onMuda={(contas) => onMuda({ ...k, proprietario: comContas(k.proprietario, contas) })} />
                  ),
                }),
            "proprietario.temProcurador": (
              <Coproprietarios
                lista={k.coproprietarios}
                principal={k.proprietario.nome}
                comRepasse={!intermediacao(k)}
                onMuda={(coproprietarios) => onMuda({ ...k, coproprietarios })}
              />
            ),
          }}
        />
      )}

      {deEscolha ? (
        <BarraDaEscolha>{botoes}</BarraDaEscolha>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-linha pt-5">
            {botoes}
            {falta.length > 0 && !ultima && <span className="text-[13px] text-cinza">Falta aqui, para salvar: {falta.join(", ")}.</span>}
            <Botao tom="texto" className="ml-auto" onClick={onInteiro}>
              Ver o formulário completo
            </Botao>
          </div>
          <p className="mt-2 text-[12px] text-cinza">
            Preencha na ordem que quiser: só o salvar exige os campos necessários. Se a tela fechar, ao voltar em Novo contrato você recupera o que digitou, nesta mesma etapa.
          </p>
        </>
      )}
    </div>
  );
}
