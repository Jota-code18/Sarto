"use client";
import { Plus, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { type Assinante, assinantesDoCard, type DocDoCard, faltaNoAssinante, faltaNosAssinantes, NOMES_DOC, NOMES_PAPEL } from "@/lib/assinaturas";
import { AGUARDA_MINUTA } from "@/lib/contratacao";
import type { SituacaoContrato } from "@/lib/contratoReserva";
import { brHora } from "@/lib/datas";
import { novoDocumento } from "@/lib/documentos";
import { novoId } from "@/lib/formato";
import { acao, enviar, useSarto } from "@/lib/store";
import type { Assinatura, ContratacaoLocacao, PapelAssinante } from "@/lib/tipos";
import { Anexar, Botao, Nota, Selo, type Tom } from "./ui";

/** A cor de cada situação de um texto que passa pela Gabi e vai para assinatura */
export const TOM_CONTRATO: Record<SituacaoContrato, Tom> = {
  sem: "neutro",
  anexado: "ok",
  rascunho: "neutro",
  em_revisao: "alerta",
  ajustar: "erro",
  liberada: "ok",
  enviado: "alerta",
  assinado: "ok",
  cancelado: "erro",
};

type Config = { ligado: boolean; webhook: boolean };
let config: Promise<Config> | null = null;
const lerConfig = () => {
  config ??= fetch("/api/clicksign", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<Config>) : { ligado: false, webhook: false }))
    .catch(() => ({ ligado: false, webhook: false }));
  return config;
};

const SITUACAO: Record<Assinatura["status"], [string, "ok" | "alerta" | "erro"]> = {
  enviado: ["Assinaturas pendentes", "alerta"],
  assinado: ["Assinado por todos", "ok"],
  cancelado: ["Cancelado ou recusado", "erro"],
};
const PAPEIS_LOCACAO: PapelAssinante[] = ["proprietario", "coproprietario", "procurador", "inquilino", "fiador", "testemunha", "sarto", "vistoriador", "outro"];
type Linha = Assinante & { k: string };
export const comChave = (a: Assinante): Linha => ({ ...a, k: novoId() });
const vazio = (papel: PapelAssinante): Linha => comChave({ nome: "", email: "", tel: "", cpf: "", papel, canal: "email" });

/** Se o ClickSign está ligado; null enquanto a resposta não chega */
export function useClicksign() {
  const [cfg, setCfg] = useState<Config | null>(null);
  useEffect(() => {
    void lerConfig().then(setCfg);
  }, []);
  return cfg;
}

/** Manda para assinatura e diz o que aconteceu. Devolve se o pedido entrou no ClickSign */
export async function mandarAoClicksign(corpo: Record<string, unknown>): Promise<boolean> {
  const { avisar, feito, conectar } = acao();
  const r = await fetch("/api/clicksign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...corpo, acao: "enviar", quem: feito().por }),
  }).catch(() => null);
  // sem resposta, o pedido pode ter entrado: relê o banco antes de deixar mandar de novo
  if (!r) {
    avisar("A conexão caiu no envio. Confira aqui se o contrato já consta como enviado antes de repetir.", "erro");
    await conectar();
    return false;
  }
  const j = (await r.json().catch(() => ({}))) as { erro?: string; semAviso?: boolean; naoGuardou?: boolean };
  if (!r.ok) {
    avisar(j.erro ?? "Não consegui enviar ao ClickSign", "erro");
    return false;
  }
  avisar(
    j.naoGuardou
      ? "Enviado ao ClickSign, mas o painel não guardou o envio. Confira no ClickSign."
      : j.semAviso
        ? "Enviado. O ClickSign não avisou os assinantes: reenvie o aviso por lá."
        : "Enviado. Cada assinante recebe o pedido pelo canal escolhido.",
    j.naoGuardou || j.semAviso ? "erro" : "ok",
  );
  await conectar();
  return true;
}

/** Pergunta ao ClickSign como estão os envios pendentes de um card ou de uma reserva */
export async function conferirNoClicksign(corpo: Record<string, unknown>, assinado: string) {
  const { avisar, conectar } = acao();
  const r = await fetch("/api/clicksign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...corpo, acao: "conferir" }),
  }).catch(() => null);
  const j = ((await r?.json().catch(() => ({}))) ?? {}) as { erro?: string; assinados?: number; cancelados?: number };
  if (!r?.ok) return avisar(j.erro ?? "Não consegui conferir no ClickSign", "erro");
  avisar(j.assinados ? assinado : j.cancelados ? "O envelope foi cancelado ou recusado no ClickSign." : "Ainda faltam assinaturas.");
  await conectar();
}

/** Um envio já feito: quem assina, por onde recebeu e em que pé está */
export function EnvioFeito({ a, children }: { a: Assinatura; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-linha px-4 py-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          ClickSign: {a.arquivo.nome}, enviado por {a.enviado.por} em {brHora(a.enviado.em)}
        </span>
        <Selo tom={SITUACAO[a.status][1]}>{SITUACAO[a.status][0]}</Selo>
      </div>
      <p className="mt-1 text-cinza">
        {a.assinantes.map((s) => `${s.nome} (${NOMES_PAPEL[s.papel].toLowerCase()}, ${s.canal === "whatsapp" ? "WhatsApp" : "e-mail"})`).join("; ")}
      </p>
      {a.semAviso && a.status === "enviado" && <p className="mt-1 text-erro">O aviso aos assinantes não saiu: reenvie pelo ClickSign.</p>}
      {a.concluido && <p className="mt-1 text-cinza">Fechado em {brHora(a.concluido.em)}.</p>}
      {children}
    </div>
  );
}

/**
 * Envio do contrato ou do laudo de vistoria ao ClickSign, de dentro do card. Cada assinante recebe
 * o pedido por e-mail ou WhatsApp; quando todos assinam, o painel marca o item e guarda o PDF assinado.
 */
/**
 * `aguardaMinuta`: o contrato ainda não tem a minuta aprovada pelo proprietário, então não sobe
 * para assinatura (o servidor confere de novo).
 */
export function EnvioClickSign({ card, doc, aguardaMinuta = false }: { card: ContratacaoLocacao; doc: DocDoCard; aguardaMinuta?: boolean }) {
  const { dados } = useSarto();
  const cfg = useClicksign();
  const [aberto, setAberto] = useState(false);
  const [indo, setIndo] = useState(false);
  const [pdf, setPdf] = useState("");
  const [lista, setLista] = useState<Linha[]>([]);

  const envios = dados.assinaturas.filter((a) => a.contratacaoId === card.id && a.doc === doc).sort((x, y) => y.enviado.em.localeCompare(x.enviado.em));
  const pdfs = dados.documentos.filter((d) => d.contratacaoId === card.id && /\.pdf$/i.test(d.arquivo?.chave ?? ""));
  const pendente = envios.some((a) => a.status === "enviado");

  const abrir = () => {
    setLista(
      doc === "vistoria"
        ? assinantesDoCard(card)
            .filter((a) => a.papel !== "fiador")
            .map(comChave)
        : assinantesDoCard(card).map(comChave),
    );
    setPdf(pdfs[0]?.arquivo.chave ?? "");
    setAberto(true);
  };

  const mandar = async () => {
    setIndo(true);
    try {
      // o card (com a minuta aprovada marcada agora) e o PDF anexado precisam estar no banco antes:
      // o servidor confere os dois
      acao().salvar("contratacoes", card);
      await enviar();
      const nome = pdfs.find((d) => d.arquivo.chave === pdf)?.arquivo.nome ?? NOMES_DOC[doc];
      if (await mandarAoClicksign({ contratacaoId: card.id, doc, arquivo: pdf, nomeArquivo: nome, assinantes: lista })) setAberto(false);
    } finally {
      setIndo(false);
    }
  };

  const conferir = async () => {
    setIndo(true);
    await conferirNoClicksign({ contratacaoId: card.id }, "Assinado por todos. O PDF assinado está nos documentos do card.");
    setIndo(false);
  };

  if (!cfg) return null;
  return (
    <div className="mt-2 space-y-3">
      {envios.map((a) => (
        <EnvioFeito key={a.id} a={a} />
      ))}
      {!cfg.ligado ? (
        <Nota>O envio pelo ClickSign aparece aqui quando a chave de acesso estiver na Vercel.</Nota>
      ) : (
        <div className="flex flex-wrap gap-2">
          {doc === "contrato" && aguardaMinuta ? (
            <Nota tom="alerta">{AGUARDA_MINUTA}</Nota>
          ) : (
            !aberto && (
              <Botao pequeno tom="cheio" onClick={abrir}>
                Enviar {doc === "contrato" ? "o contrato" : "o laudo"} pelo ClickSign
              </Botao>
            )
          )}
          {pendente && (
            <Botao pequeno disabled={indo} onClick={conferir}>
              Conferir agora
            </Botao>
          )}
        </div>
      )}
      {cfg.ligado && pendente && !cfg.webhook && <p className="text-[12px] text-cinza">Sem o aviso automático do ClickSign: use "Conferir agora" depois que todos assinarem.</p>}

      {aberto && !(doc === "contrato" && aguardaMinuta) && (
        <section className="space-y-4 rounded-xl bg-linho px-4 py-4" aria-label={`Enviar ${NOMES_DOC[doc].toLowerCase()} pelo ClickSign`}>
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-full min-w-0 text-[12px] font-medium sm:w-auto sm:flex-1">
              PDF para assinar
              <select className="campo mt-1" value={pdf} onChange={(e) => setPdf(e.target.value)}>
                {!pdfs.length && <option value="">Anexe o PDF ao lado</option>}
                {pdfs.map((d) => (
                  <option key={d.id} value={d.arquivo.chave}>
                    {d.nome} ({d.arquivo.nome})
                  </option>
                ))}
              </select>
            </label>
            <Anexar
              pasta="documento"
              rotulo={`${NOMES_DOC[doc]} para assinatura`}
              onMuda={(a) => {
                if (!a) return;
                if (!/\.pdf$/i.test(a.chave)) return acao().avisar("O ClickSign recebe só PDF", "erro");
                const p = { contratacaoId: card.id, imovel: card.imovel, proprietario: card.proprietario, inquilino: card.inquilino };
                acao().salvar("documentos", novoDocumento({ tipo: "outro", nome: `${NOMES_DOC[doc]} para assinatura`, dono: "contrato" }, p, a, novoId()));
                setPdf(a.chave);
              }}
            />
          </div>

          <ListaAssinantes lista={lista} onMuda={setLista} papeis={PAPEIS_LOCACAO} novo={doc === "vistoria" ? "vistoriador" : "testemunha"} />

          <div className="flex flex-wrap justify-end gap-2">
            <Botao pequeno tom="texto" onClick={() => setAberto(false)}>
              Cancelar
            </Botao>
            <Botao pequeno tom="cheio" falta={[!pdf && "PDF", ...faltaNosAssinantes(lista)]} carregando={indo} onClick={mandar}>
              {`Enviar para ${lista.length} ${lista.length === 1 ? "assinante" : "assinantes"}`}
            </Botao>
          </div>
        </section>
      )}
    </div>
  );
}

/** Quem assina e por onde cada um recebe o pedido */
export function ListaAssinantes({ lista, onMuda, papeis, novo }: { lista: Linha[]; onMuda: (l: Linha[]) => void; papeis: PapelAssinante[]; novo: PapelAssinante }) {
  const faltas = lista.map(faltaNoAssinante);
  const muda = (i: number, p: Partial<Assinante>) => onMuda(lista.map((a, j) => (j === i ? { ...a, ...p } : a)));
  return (
    <div className="space-y-3">
      <h4 className="text-[12px] font-semibold uppercase tracking-wide">Quem assina</h4>
      {lista.map((a, i) => (
        <fieldset key={a.k} className="grid grid-cols-6 gap-x-3 gap-y-2 rounded-lg bg-giz px-3 py-3">
          <legend className="sr-only">Assinante {i + 1}</legend>
          <label className="col-span-6 text-[12px] font-medium sm:col-span-2">
            Papel
            <select className="campo mt-1" value={a.papel} onChange={(e) => muda(i, { papel: e.target.value as PapelAssinante })}>
              {papeis.map((id) => (
                <option key={id} value={id}>
                  {NOMES_PAPEL[id]}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-6 text-[12px] font-medium sm:col-span-4">
            Nome completo
            <input className="campo mt-1" value={a.nome} autoComplete="off" onChange={(e) => muda(i, { nome: e.target.value })} />
          </label>
          <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
            E-mail
            <input className="campo mt-1" type="email" inputMode="email" value={a.email} autoComplete="off" onChange={(e) => muda(i, { email: e.target.value })} />
          </label>
          <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
            Celular com DDD
            <input className="campo mt-1" type="tel" inputMode="tel" value={a.tel} autoComplete="off" onChange={(e) => muda(i, { tel: e.target.value })} />
          </label>
          <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
            CPF (opcional)
            <input className="campo mt-1" inputMode="numeric" value={a.cpf} autoComplete="off" onChange={(e) => muda(i, { cpf: e.target.value })} />
          </label>
          <label className="col-span-6 text-[12px] font-medium sm:col-span-3">
            Recebe o pedido por
            <select className="campo mt-1" value={a.canal} onChange={(e) => muda(i, { canal: e.target.value as Assinante["canal"] })}>
              <option value="email">E-mail</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
          </label>
          <div className="col-span-6 flex flex-wrap items-center justify-between gap-2">
            <span data-falta={faltas[i] ? "" : undefined} className={faltas[i] ? "text-[12px] text-erro" : "text-[12px] text-cinza"}>
              {faltas[i] ? `Falta ${faltas[i]}` : "Pronto"}
            </span>
            <Botao pequeno tom="texto" aria-label={`Tirar ${a.nome || `assinante ${i + 1}`}`} onClick={() => onMuda(lista.filter((_, j) => j !== i))}>
              <X size={14} aria-hidden /> Tirar
            </Botao>
          </div>
        </fieldset>
      ))}
      <Botao pequeno onClick={() => onMuda([...lista, vazio(novo)])}>
        <Plus size={14} aria-hidden /> Adicionar assinante
      </Botao>
    </div>
  );
}
