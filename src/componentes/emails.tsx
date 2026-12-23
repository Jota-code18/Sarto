"use client";
import { Mail } from "lucide-react";
import { useState } from "react";
import { brHora } from "@/lib/datas";
import { emDespejo } from "@/lib/despejo";
import { nomePasso, PASSOS, SITUACAO_EMAIL } from "@/lib/emails";
import { useSarto } from "@/lib/store";
import type { Contrato, EmailEnviado } from "@/lib/tipos";
import { type LigacaoEmail, mandarEmails, useLigacao } from "./ligacoes";
import { Botao, Nota, Selo } from "./ui";

const maisNovos = (l: EmailEnviado[]) => [...l].sort((a, b) => b.em.localeCompare(a.em));

/** Os e-mails de uma fatura ou de um repasse: quando saíram, para quem e se foram lidos */
export function EmailsEnviados({ tipo, id, podeMandar, semEndereco }: { tipo: "aviso" | "repasse"; id: string; podeMandar: boolean; semEndereco?: string }) {
  const cfg = useLigacao<LigacaoEmail>("/api/emails");
  const todos = useSarto((s) => s.dados.emails);
  const [indo, setIndo] = useState(false);
  const meus = maisNovos(todos.filter((e) => (tipo === "aviso" ? e.cobrancaId : e.repasseId) === id));
  if (!cfg && !meus.length) return null;
  return (
    <section aria-label="E-mails">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">E-mails</h3>
      {meus.length > 0 && (
        <ul className="mt-2 divide-y divide-linha">
          {meus.map((e) => (
            <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
              <div className="min-w-0">
                <p className="font-medium">{e.passo === undefined ? e.assunto : nomePasso(e.passo)}</p>
                <p className="break-words text-[13px] text-cinza">
                  {brHora(e.em)}, para {e.para.join(", ")}
                </p>
                {e.motivo && <p className="text-[13px] text-erro">{e.motivo}</p>}
              </div>
              <Selo tom={SITUACAO_EMAIL[e.situacao].tom}>
                {SITUACAO_EMAIL[e.situacao].nome}
                {e.situacao === "lido" ? ` em ${brHora(e.eventos.findLast((x) => x.situacao === "lido")?.em ?? e.em)}` : ""}
              </Selo>
            </li>
          ))}
        </ul>
      )}
      {cfg && !cfg.ligado ? (
        <p className="mt-2 text-[13px] text-cinza">O envio de e-mail ainda não está ligado ao painel.</p>
      ) : semEndereco && podeMandar ? (
        <p className="mt-2 text-[13px] text-cinza">{semEndereco}</p>
      ) : (
        podeMandar &&
        cfg && (
          <div className="mt-2">
            <Botao
              pequeno
              icone={Mail}
              carregando={indo}
              onClick={async () => {
                setIndo(true);
                await mandarEmails(tipo, [id]);
                setIndo(false);
              }}
            >
              {tipo === "aviso" ? "Mandar aviso por e-mail" : "Mandar extrato por e-mail"}
            </Botao>
          </div>
        )
      )}
      {cfg?.ligado && !cfg.confirma && <p className="mt-2 text-[13px] text-cinza">Falta ligar o aviso do provedor: sem ele, o painel só sabe que o e-mail saiu.</p>}
      {meus.some((e) => e.situacao === "lido") && (
        <p className="mt-2 text-[12px] text-cinza">“Lido” é um sinal, não uma prova: alguns aplicativos de e-mail bloqueiam o aviso e outros abrem a mensagem sozinhos.</p>
      )}
    </section>
  );
}

/** Uma linha para a lista: o estado do último e-mail da fatura */
export function UltimoEmail({ emails, cobrancaId }: { emails: EmailEnviado[]; cobrancaId: string }) {
  const [e] = maisNovos(emails.filter((x) => x.cobrancaId === cobrancaId));
  return e ? <Selo tom={SITUACAO_EMAIL[e.situacao].tom}>E-mail: {SITUACAO_EMAIL[e.situacao].nome.toLowerCase()}</Selo> : null;
}

/** Quais dias da régua mandam aviso */
export function EscolhaPassos({ passos, onMuda, legenda }: { passos: number[]; onMuda: (p: number[]) => void; legenda: string }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-medium">{legenda}</legend>
      <div className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-3">
        {PASSOS.map((p) => (
          <label key={p} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px]">
            <input
              type="checkbox"
              className="size-4"
              checked={passos.includes(p)}
              onChange={() => onMuda(PASSOS.filter((x) => (x === p ? !passos.includes(p) : passos.includes(x))))}
            />
            {nomePasso(p)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Os avisos de vencimento deste contrato: os de Configurações, outros dias ou nenhum */
export function ReguaDoContrato({ k, onMuda }: { k: Contrato; onMuda: (regua: number[] | undefined) => void }) {
  const padrao = useSarto((s) => s.regras.emailPassos);
  const pausada = useSarto((s) => emDespejo(k.id, s.dados.despejos));
  const modo = k.regua === undefined ? "padrao" : k.regua.length ? "proprios" : "nenhum";
  return (
    <div className="space-y-3">
      <div>
        <label className="text-[13px] font-medium" htmlFor={`regua-${k.id}`}>
          Avisos de vencimento por e-mail
        </label>
        <select
          id={`regua-${k.id}`}
          className="campo mt-1.5"
          value={modo}
          onChange={(e) => onMuda(e.target.value === "padrao" ? undefined : e.target.value === "nenhum" ? [] : padrao.length ? padrao : PASSOS)}
        >
          <option value="padrao">Os dias de Configurações</option>
          <option value="proprios">Escolher os dias deste contrato</option>
          <option value="nenhum">Não mandar</option>
        </select>
        {modo === "padrao" && (
          <p className="mt-1 text-[12px] text-cinza">{padrao.length ? `${padrao.map((p) => nomePasso(p).toLowerCase()).join(", ")}.` : "Nenhum dia marcado em Configurações."}</p>
        )}
      </div>
      {modo === "proprios" && <EscolhaPassos legenda="Mandar aviso" passos={k.regua ?? []} onMuda={onMuda} />}
      {pausada && modo !== "nenhum" && <Nota tom="alerta">Pausados: há um caso de despejo aberto neste contrato. Voltam quando o caso for encerrado.</Nota>}
    </div>
  );
}
