"use client";
import { useId, useRef, useState } from "react";
import {
  aceitarComRessalva,
  anexoAntigoDe,
  type EscolhaDocs,
  escolherDocs,
  GRUPOS_DOC,
  novoDocumento,
  type Partes,
  resumoDocumentos,
  semRessalva,
  type SituacaoDoc,
} from "@/lib/documentos";
import { arquivosDe } from "@/lib/anexos";
import { brHora } from "@/lib/datas";
import type { DocsDoItem } from "@/lib/docsNoChecklist";
import { certidaoPeloNome, dossieQueRecebe, guardarCertidao, quemTemCertidao } from "@/lib/dossieLocacao";
import { novoId } from "@/lib/formato";
import { apagarRascunho, chaveRascunho, guardarRascunho, lerRascunho } from "@/lib/rascunho";
import { acao, useSarto } from "@/lib/store";
import type { Anexo, Documento } from "@/lib/tipos";
import { CertidoesSoltas } from "./certidoesSoltas";
import { usePosso } from "./ficha";
import { Anexar, Botao, Fita, Nota, Selo } from "./ui";

const SELO: Record<SituacaoDoc["estado"], [string, "ok" | "alerta" | "erro" | "neutro"]> = {
  ok: ["Ok", "ok"],
  vencido: ["Vencido", "erro"],
  falta: ["Falta", "alerta"],
  opcional: ["Se aplicável", "neutro"],
  dispensado: ["Não se aplica", "neutro"],
};

const COM_RESSALVA: (typeof SELO)["ok"] = ["Com ressalva", "alerta"];

/** O contrato ou card de que são os documentos, e o que a tela faz com cada um */
export interface DocsDe {
  partes: Partes;
  onEscolha: (e: EscolhaDocs) => void;
  /** ainda não foi salvo: mostra a lista, mas não recebe arquivo */
  semSalvar?: boolean;
  /** leva aos campos de e-mail, telefone e Pix */
  onDados?: () => void;
  /** troca ou tira o arquivo que ficava no próprio contrato, antes desta lista */
  onAntigo?: (campo: "anexos" | "anexosSaida", item: string, a: Anexo | undefined) => void;
}

/** O arquivo de um documento: abrir, trocar ou tirar. Tirar apaga o arquivo e o registro. */
function ArquivoDoc({ doc, rotulo }: { doc: Documento; rotulo: string }) {
  const { salvar, remover } = acao();
  return (
    <Anexar
      anexo={doc.arquivo}
      pasta="documento"
      rotulo={rotulo}
      comObs={comObs(doc.tipo)}
      onMuda={(a) => (a ? salvar("documentos", { ...doc, arquivo: a }) : remover("documentos", doc.id))}
    />
  );
}

/**
 * Aceitar um documento que tem uma pendência: ele deixa de travar, e o motivo fica à vista até alguém
 * resolver. O motivo digitado fica neste aparelho até ser aceito ou cancelado.
 */
function RessalvaDoDoc({ doc, nome, vale }: { doc: Documento; nome: string; vale: boolean }) {
  const { salvar, feito, avisar } = acao();
  const chave = chaveRascunho("ressalva", doc.id);
  const [motivo, setMotivo] = useState<string | null>(() => lerRascunho<string>(localStorage, chave, Date.now())?.valor ?? null);
  const [erro, setErro] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const id = useId();
  const fechar = () => {
    apagarRascunho(localStorage, chave);
    setMotivo(null);
    setErro(false);
  };
  // venceu depois da ressalva: ela não cobre mais, e dá para aceitar de novo
  if (doc.ressalva && vale)
    return (
      <div className="flex w-full flex-wrap items-center gap-x-3 rounded-[var(--radius-campo)] bg-linho px-3 py-1">
        <p className="min-w-40 flex-1 py-1.5">
          {doc.ressalva.motivo}{" "}
          <span className="text-cinza">
            Aceito por {doc.ressalva.por}, {brHora(doc.ressalva.em)}
          </span>
        </p>
        <button
          type="button"
          aria-label={`Ressalva resolvida: ${nome}`}
          className="min-h-11 text-[12px] underline underline-offset-4"
          onClick={() => {
            salvar("documentos", semRessalva(doc));
            avisar(`${nome}: ressalva resolvida`, "ok", () => salvar("documentos", doc));
          }}
        >
          Resolvida
        </button>
      </div>
    );
  if (motivo === null)
    return (
      <button type="button" aria-label={`Aceitar com ressalva: ${nome}`} className="min-h-11 text-[12px] text-cinza underline underline-offset-4" onClick={() => setMotivo("")}>
        Aceitar com ressalva
      </button>
    );
  const aceitar = () => {
    const n = aceitarComRessalva(doc, motivo, feito());
    if (!n) {
      setErro(true);
      return campo.current?.focus();
    }
    salvar("documentos", n);
    fechar();
  };
  return (
    <div className="flex w-full flex-wrap items-end gap-2 pb-1.5">
      <label className="min-w-48 flex-1 text-[12px] font-medium" htmlFor={id}>
        O que ficou pendente em {nome}
        <input
          ref={campo}
          id={id}
          // biome-ignore lint/a11y/noAutofocus: quem clicou para abrir o campo vai escrever nele; com rascunho, o foco não pula
          autoFocus={motivo === ""}
          className="campo mt-1"
          value={motivo}
          maxLength={200}
          placeholder="Ex.: conta de luz de 4 meses atrás, manda a nova até sexta"
          aria-invalid={erro}
          aria-describedby={erro ? `${id}-erro` : undefined}
          onChange={(e) => {
            setMotivo(e.target.value);
            setErro(false);
            guardarRascunho(localStorage, chave, e.target.value, Date.now());
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") aceitar();
          }}
        />
        {erro && (
          <span id={`${id}-erro`} role="alert" className="mt-1 block text-erro">
            Escreva o motivo: é ele que lembra a pendência depois.
          </span>
        )}
      </label>
      <Botao pequeno tom="cheio" onClick={aceitar}>
        Aceitar
      </Botao>
      <Botao pequeno tom="texto" onClick={fechar}>
        Cancelar
      </Botao>
    </div>
  );
}

/** O laudo de vistoria ganha observação: o que ele apontou, sem abrir o PDF */
const comObs = (tipo: string) => /vistoria/.test(tipo);

/** Com a escolha feita, o que ficou de fora sai do meio da lista */
const foraDaSelecao = (partes: Partes, x: SituacaoDoc) => !!partes.docsSelecao?.feita && !x.item.daSarto && (x.estado === "dispensado" || x.estado === "opcional");

function usePedir({ partes, onEscolha }: DocsDe) {
  const { feito, avisar } = acao();
  const feita = partes.docsSelecao?.feita;
  return (x: SituacaoDoc, sim: boolean) => {
    const antes: EscolhaDocs = { docsDispensados: partes.docsDispensados, docsSelecao: partes.docsSelecao };
    // sem a escolha feita, voltar a pedir devolve o "se aplicável" ao que era, sem cobrar
    onEscolha(escolherDocs(partes, [feita ? x.item : { id: x.item.id }], sim, feito()));
    // com a escolha feita o item muda de lugar: diz para onde foi
    if (feita && !sim) avisar(`${x.item.nome}: fora da seleção`, "ok", () => onEscolha(antes));
  };
}

/** Leva à linha de um documento no checklist, abrindo a dobra em que ela está */
export function irAoDocumento(id: string) {
  const linha = document.querySelector<HTMLElement>(`[data-doc="${CSS.escape(id)}"]`);
  if (!linha) return;
  const dobra = linha.closest("details");
  if (dobra) dobra.open = true;
  linha.focus({ preventScroll: true });
  linha.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/** Um documento por linha: o que é, em que pé está e o arquivo */
export function ListaDocs({ docs, ...de }: DocsDe & { docs: SituacaoDoc[] }) {
  const { partes, semSalvar, onDados, onAntigo } = de;
  const { salvar } = acao();
  const pedir = usePedir(de);
  const lista = docs.filter((x) => !foraDaSelecao(partes, x));
  if (!lista.length) return null;
  return (
    <ul className="divide-y divide-linha/70 rounded-[var(--radius-campo)] border border-linha px-3">
      {lista.map((x) => {
        const [texto, tom] = x.ressalva ? COM_RESSALVA : SELO[x.estado];
        const dispensavel = !x.item.dado && !x.item.daSarto && (x.estado === "falta" || x.estado === "opcional" || x.estado === "dispensado");
        const antigo = anexoAntigoDe(x.item.id);
        return (
          <li key={x.item.id} data-doc={x.item.id} tabIndex={-1} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-[13px] focus:bg-linho">
            <Selo tom={tom}>{texto}</Selo>
            <span className={x.estado === "dispensado" ? "min-w-40 flex-1 text-cinza line-through" : "min-w-40 flex-1"}>{x.item.nome}</span>
            {x.item.dado ? (
              x.estado === "ok" ? (
                <span className="text-[12px] text-cinza">Preenchido nos dados</span>
              ) : onDados ? (
                <button type="button" className="min-h-11 text-[12px] underline underline-offset-4" onClick={onDados}>
                  Preencher nos dados
                </button>
              ) : (
                <span className="text-[12px] text-cinza">Preencha nos dados</span>
              )
            ) : x.doc ? (
              <>
                <ArquivoDoc doc={x.doc} rotulo={x.item.nome} />
                {(x.estado === "ok" || x.estado === "vencido") && <RessalvaDoDoc doc={x.doc} nome={x.item.nome} vale={!!x.ressalva} />}
              </>
            ) : x.anexo ? (
              <Anexar
                anexo={x.anexo}
                pasta="contrato"
                rotulo={x.item.nome}
                comObs={comObs(x.item.tipo)}
                travado={!antigo || !onAntigo}
                onMuda={(a) => antigo && onAntigo?.(antigo[0], antigo[1], a)}
              />
            ) : (
              x.estado !== "dispensado" &&
              !semSalvar && <Anexar pasta="documento" rotulo={x.item.nome} onMuda={(a) => a && salvar("documentos", novoDocumento(x.item, partes, a, novoId()))} />
            )}
            {dispensavel && (
              <button type="button" className="min-h-11 text-[12px] text-cinza underline underline-offset-4" onClick={() => pedir(x, x.estado === "dispensado")}>
                {x.estado === "dispensado" ? "Voltar a pedir" : "Não se aplica"}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Os documentos que provam um item do checklist. O item completo abre dobrado, para a lista ficar curta; um documento só não precisa de dobra. */
export function DocsNoItem({ do: d, ...de }: DocsDe & { do: DocsDoItem | undefined }) {
  const [aberto, setAberto] = useState(!d?.completos);
  const n = d?.docs.filter((x) => !foraDaSelecao(de.partes, x)).length ?? 0;
  if (!d || n === 0) return null;
  if (n === 1) return <ListaDocs docs={d.docs} {...de} />;
  return (
    <details open={aberto} onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center text-[12px] text-cinza underline underline-offset-4">
        {d.completos ? (d.total === 1 ? "1 documento, completo" : `${d.total} documentos, completos`) : `${d.ok} de ${d.total} documentos`}
        {d.ressalvas > 0 && `, ${d.ressalvas} com ressalva`}
      </summary>
      <ListaDocs docs={d.docs} {...de} />
    </details>
  );
}

/** Quantos documentos estão ok, quem escolheu a lista e o botão para mudar a escolha */
export function ResumoDosDocumentos({ partes, docs, onMudar }: { partes: Partes; docs: SituacaoDoc[]; onMudar: () => void }) {
  const r = resumoDocumentos(docs);
  const feita = partes.docsSelecao?.feita;
  const comRessalva = docs.filter((x) => x.ressalva);
  return (
    <div>
      <p className="mb-2 text-[13px]">
        {r.faltam === 0 ? "Documentação completa." : `${r.ok} de ${r.total} documentos ok. ${r.faltam === 1 ? "Falta 1." : `Faltam ${r.faltam}.`}`}
      </p>
      <Fita parte={r.ok} total={r.total} />
      {comRessalva.length > 0 && (
        <div className="mt-3 rounded-[var(--radius-campo)] bg-linho px-3 py-2 text-[13px]">
          <p className="font-medium">{comRessalva.length === 1 ? "1 documento aceito com ressalva" : `${comRessalva.length} documentos aceitos com ressalva`}</p>
          <ul className="mt-1 space-y-0.5">
            {comRessalva.map((x) => (
              <li key={x.item.id}>
                {x.item.nome} ({GRUPOS_DOC[x.item.dono]}): {x.ressalva?.motivo}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3">
        <Botao pequeno onClick={onMudar}>
          {feita ? "Mudar a seleção" : "Escolher documentos"}
        </Botao>
        <span className="text-[12px] text-cinza">{feita ? `Escolhidos por ${feita.por}, ${brHora(feita.em)}` : "Este contrato é de antes da seleção: pede a lista inteira."}</span>
      </div>
    </div>
  );
}

/** O que a escolha deixou de fora: pode voltar a ser pedido a qualquer momento */
export function ForaDaSelecao({ docs, ...de }: DocsDe & { docs: SituacaoDoc[] }) {
  const pedir = usePedir(de);
  const fora = docs.filter((x) => foraDaSelecao(de.partes, x));
  if (!fora.length) return null;
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-[13px] underline underline-offset-4">
        {fora.length === 1 ? "1 documento fora da seleção" : `${fora.length} documentos fora da seleção`}
      </summary>
      <ul className="divide-y divide-linha">
        {fora.map((x) => (
          <li key={x.item.id} className="flex min-h-11 items-center gap-3">
            <span className="min-w-0 flex-1 text-cinza">
              {x.item.nome} ({GRUPOS_DOC[x.item.dono]})
            </span>
            <button
              type="button"
              aria-label={`Pedir ${x.item.nome} (${GRUPOS_DOC[x.item.dono]})`}
              className="min-h-11 text-[12px] underline underline-offset-4"
              onClick={() => pedir(x, true)}
            >
              Pedir
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** O que não pertence a nenhum item do checklist. `docs` são todos os documentos pedidos: o que já aparece neles não repete aqui. */
export function OutrosDocumentos({ docs, soltos, ...de }: DocsDe & { docs: SituacaoDoc[]; soltos: SituacaoDoc[] }) {
  const { partes, semSalvar } = de;
  const { dados } = useSarto();
  const { salvar, avisar } = acao();
  const gravaDossie = usePosso("dossies", true);
  const usados = new Set(docs.flatMap((x) => (x.doc ? [x.doc.id] : [])));
  const outros = dados.documentos.filter(
    (d) => !usados.has(d.id) && ((!!partes.contratoId && d.contratoId === partes.contratoId) || (!!partes.contratacaoId && d.contratacaoId === partes.contratacaoId)),
  );
  const [nomeOutro, setNomeOutro] = useState("");
  // certidão digitada aqui vai direto para o dossiê, na parte de quem ela é
  const quem = quemTemCertidao(partes);
  const [deQuem, setDeQuem] = useState(0);
  const dela = quem[deQuem] ?? quem[0];
  const ehCertidao = gravaDossie && !!dela && !!certidaoPeloNome(nomeOutro, dela.papel === "Imóvel" ? "IMOVEL" : "PF");

  return (
    <div className="space-y-3">
      <CertidoesSoltas partes={partes} />
      <ListaDocs docs={soltos} {...de} />
      {outros.length > 0 && (
        <ul className="divide-y divide-linha">
          {outros.map((d) => (
            <li key={d.id} className="flex min-h-11 flex-wrap items-center gap-3 py-2 text-[13px]">
              <span className="min-w-40 flex-1">{d.nome}</span>
              <ArquivoDoc doc={d} rotulo={d.nome} />
            </li>
          ))}
        </ul>
      )}
      {semSalvar ? (
        <Nota>Salve antes de anexar outros documentos.</Nota>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 text-[12px] font-medium">
              Qual documento
              <input className="campo mt-1" value={nomeOutro} placeholder="Ex.: laudo do condomínio" onChange={(e) => setNomeOutro(e.target.value)} />
            </label>
            {ehCertidao && (
              <label className="min-w-0 flex-1 text-[12px] font-medium">
                De quem é a certidão
                <select className="campo mt-1" value={deQuem} onChange={(e) => setDeQuem(Number(e.target.value))}>
                  {quem.map((x, i) => (
                    <option key={`${x.papel}-${x.nome}`} value={i}>
                      {x.papel}: {x.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {nomeOutro.trim() && (
              <Anexar
                pasta={ehCertidao ? "cert" : "documento"}
                rotulo={nomeOutro}
                onMuda={(a) => {
                  if (!a) return;
                  const base = ehCertidao && dossieQueRecebe(dados.dossies, partes, novoId);
                  if (base) {
                    salvar("dossies", guardarCertidao(base, nomeOutro, arquivosDe(a), dela, novoId));
                    avisar("Certidão guardada no dossiê");
                    return setNomeOutro("");
                  }
                  salvar("documentos", novoDocumento({ tipo: "outro", nome: nomeOutro.trim(), dono: "contrato" }, partes, a, novoId()));
                  setNomeOutro("");
                }}
              />
            )}
          </div>
          {ehCertidao && <p className="text-[12px] text-cinza">Certidão vai para a aba Dossiê, não para esta lista.</p>}
        </>
      )}
    </div>
  );
}

/** Todos os documentos ligados a uma pessoa, de qualquer contrato ou card */
export function DocumentosDaPessoa({ docs }: { docs: Documento[] }) {
  if (!docs.length) return null;
  return (
    <section>
      <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Documentos</h3>
      <ul className="divide-y divide-linha">
        {docs.map((d) => (
          <li key={d.id} className="flex min-h-11 flex-wrap items-center gap-3 py-2">
            <span className="flex-1">{d.nome}</span>
            <ArquivoDoc doc={d} rotulo={d.nome} />
          </li>
        ))}
      </ul>
    </section>
  );
}
