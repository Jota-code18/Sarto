"use client";
import { useState } from "react";
import { GRUPOS_DOC, type Dono, novoDocumento, type Partes, resumoDocumentos, type SituacaoDoc, situacaoDocumentos } from "@/lib/documentos";
import { novoId } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import type { Checklist, Documento } from "@/lib/tipos";
import { Anexar, Fita, Selo } from "./ui";

const SELO: Record<SituacaoDoc["estado"], [string, "ok" | "alerta" | "erro" | "neutro"]> = {
  ok: ["Ok", "ok"],
  vencido: ["Vencido", "erro"],
  falta: ["Falta", "alerta"],
  opcional: ["Se aplicável", "neutro"],
  dispensado: ["Não se aplica", "neutro"],
};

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

/** O laudo de vistoria ganha observação: o que ele apontou, sem abrir o PDF */
const comObs = (tipo: string) => /vistoria/.test(tipo);

/**
 * Checklist de documentos de um contrato ou card do funil: o que está ok e o que falta, por parte.
 * Anexar aqui guarda o arquivo no painel, ligado à pessoa, ao imóvel e ao contrato.
 */
export function ChecklistDocumentos({ partes, onDispensar }: { partes: Partes; onDispensar?: (d: Checklist) => void }) {
  const { dados } = useSarto();
  const { salvar, feito } = acao();
  const s = situacaoDocumentos(partes, dados.documentos);
  const r = resumoDocumentos(s);
  const grupos = (Object.keys(GRUPOS_DOC) as Dono[]).filter((g) => s.some((x) => x.item.dono === g));
  const ligados = dados.documentos.filter((d) => (partes.contratoId && d.contratoId === partes.contratoId) || (partes.contratacaoId && d.contratacaoId === partes.contratacaoId));
  const usados = new Set(s.flatMap((x) => (x.doc ? [x.doc.id] : [])));
  const outros = ligados.filter((d) => !usados.has(d.id));
  const [nomeOutro, setNomeOutro] = useState("");

  const dispensar = (id: string, sim: boolean) => {
    if (!onDispensar) return;
    const n = { ...partes.docsDispensados };
    if (sim) n[id] = feito();
    else delete n[id];
    onDispensar(n);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-[13px]">
          {r.faltam === 0 ? "Documentação completa." : `${r.ok} de ${r.total} documentos ok. ${r.faltam === 1 ? "Falta 1." : `Faltam ${r.faltam}.`}`}
        </p>
        <Fita parte={r.ok} total={r.total} rotulo="Documentos" />
      </div>
      {grupos.map((g) => (
        <section key={g}>
          <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">{GRUPOS_DOC[g]}</h3>
          <ul className="divide-y divide-linha">
            {s
              .filter((x) => x.item.dono === g)
              .map((x) => {
                const [texto, tom] = SELO[x.estado];
                const dispensavel = !x.item.dado && onDispensar && (x.estado === "falta" || x.estado === "opcional" || x.estado === "dispensado");
                return (
                  <li key={x.item.id} className="py-2">
                    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
                      <Selo tom={tom}>{texto}</Selo>
                      <span className={x.estado === "dispensado" ? "flex-1 text-cinza line-through" : "flex-1"}>{x.item.nome}</span>
                      {dispensavel && (
                        <button
                          type="button"
                          className="min-h-11 text-[12px] text-cinza underline underline-offset-4"
                          onClick={() => dispensar(x.item.id, x.estado !== "dispensado")}
                        >
                          {x.estado === "dispensado" ? "Voltar a pedir" : "Não se aplica"}
                        </button>
                      )}
                    </div>
                    <div className="pl-1">
                      {x.item.dado ? (
                        <p className="text-[12px] text-cinza">{x.estado === "ok" ? "Preenchido nos dados." : "Preencha nos dados."}</p>
                      ) : x.doc ? (
                        <ArquivoDoc doc={x.doc} rotulo={x.item.nome} />
                      ) : x.anexo ? (
                        <Anexar anexo={x.anexo} pasta="contrato" rotulo={x.item.nome} comObs={comObs(x.item.tipo)} travado onMuda={() => undefined} />
                      ) : (
                        x.estado !== "dispensado" && (
                          <Anexar pasta="documento" rotulo={x.item.nome} onMuda={(a) => a && salvar("documentos", novoDocumento(x.item, partes, a, novoId()))} />
                        )
                      )}
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      <section>
        <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Outros documentos</h3>
        {outros.length > 0 && (
          <ul className="mb-3 divide-y divide-linha">
            {outros.map((d) => (
              <li key={d.id} className="flex min-h-11 flex-wrap items-center gap-3 py-2">
                <span className="flex-1">{d.nome}</span>
                <ArquivoDoc doc={d} rotulo={d.nome} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-[12px] font-medium">
            Qual documento
            <input className="campo mt-1" value={nomeOutro} placeholder="Ex.: laudo do condomínio" onChange={(e) => setNomeOutro(e.target.value)} />
          </label>
          {nomeOutro.trim() && (
            <Anexar
              pasta="documento"
              rotulo={nomeOutro}
              onMuda={(a) => {
                if (!a) return;
                salvar("documentos", novoDocumento({ tipo: "outro", nome: nomeOutro.trim(), dono: "contrato" }, partes, a, novoId()));
                setNomeOutro("");
              }}
            />
          )}
        </div>
      </section>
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
