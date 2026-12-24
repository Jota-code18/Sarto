"use client";
import { useState } from "react";
import {
  concluirEscolha,
  type Dono,
  type EscolhaDocs,
  escolherDocs,
  faltaEscolher,
  GRUPOS_DOC,
  novoDocumento,
  type Partes,
  resumoDocumentos,
  type SituacaoDoc,
  situacaoDocumentos,
} from "@/lib/documentos";
import { arquivosDe } from "@/lib/anexos";
import { brHora } from "@/lib/datas";
import { certidaoPeloNome, dossieQueRecebe, guardarCertidao, quemTemCertidao } from "@/lib/dossieLocacao";
import { novoId } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import type { Documento } from "@/lib/tipos";
import { CertidoesSoltas } from "./certidoesSoltas";
import { EscolherDocumentos } from "./escolherDocumentos";
import { usePosso } from "./ficha";
import { Anexar, Botao, Fita, Selo } from "./ui";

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
 * Anexar aqui guarda o arquivo no painel, ligado à pessoa, ao imóvel e ao contrato. No contrato
 * novo, antes da lista vem a escolha do que ele precisa.
 */
export function ChecklistDocumentos({ partes, onEscolha }: { partes: Partes; onEscolha: (e: EscolhaDocs) => void }) {
  const { dados } = useSarto();
  const { salvar, feito, avisar } = acao();
  const gravaDossie = usePosso("dossies", true);
  const s = situacaoDocumentos(partes, dados.documentos);
  const r = resumoDocumentos(s);
  const ligados = dados.documentos.filter((d) => (partes.contratoId && d.contratoId === partes.contratoId) || (partes.contratacaoId && d.contratacaoId === partes.contratacaoId));
  const usados = new Set(s.flatMap((x) => (x.doc ? [x.doc.id] : [])));
  const outros = ligados.filter((d) => !usados.has(d.id));
  const [nomeOutro, setNomeOutro] = useState("");
  // certidão digitada aqui vai direto para o dossiê, na parte de quem ela é
  const quem = quemTemCertidao(partes);
  const [deQuem, setDeQuem] = useState(0);
  const de = quem[deQuem] ?? quem[0];
  const ehCertidao = gravaDossie && !!de && !!certidaoPeloNome(nomeOutro, de.papel === "Imóvel" ? "IMOVEL" : "PF");

  const [mudando, setMudando] = useState(false);
  const porEscolher = faltaEscolher(partes);
  const feita = partes.docsSelecao?.feita;
  // com a escolha feita, o que ficou de fora sai do meio da lista
  const fora = feita ? s.filter((x) => x.estado === "dispensado" || x.estado === "opcional") : [];
  const lista = s.filter((x) => !fora.includes(x));
  const grupos = (Object.keys(GRUPOS_DOC) as Dono[]).filter((g) => lista.some((x) => x.item.dono === g));
  const pedir = (x: SituacaoDoc, sim: boolean) => {
    const antes: EscolhaDocs = { docsDispensados: partes.docsDispensados, docsSelecao: partes.docsSelecao };
    // sem a escolha feita, voltar a pedir devolve o "se aplicável" ao que era, sem cobrar
    onEscolha(escolherDocs(partes, [feita ? x.item : { id: x.item.id }], sim, feito()));
    // com a escolha feita o item muda de lugar: diz para onde foi
    if (feita && !sim) avisar(`${x.item.nome}: fora da seleção`, "ok", () => onEscolha(antes));
  };

  if (porEscolher || mudando)
    return (
      <div className="space-y-6">
        <div>
          <h3 className="text-[16px] font-semibold">Quais documentos este contrato precisa?</h3>
          <p className="mt-1 text-[13px] text-cinza">
            A lista já vem marcada pelo caso: garantia, mobília e pessoa física ou empresa. Desmarque o que não vai pedir. Dá para mudar depois.
          </p>
        </div>
        <EscolherDocumentos partes={partes} onMuda={onEscolha} />
        <Botao
          tom="cheio"
          onClick={() => {
            onEscolha(concluirEscolha(partes, feito()));
            setMudando(false);
          }}
        >
          Concluir: {resumoDocumentos(s.filter((x) => !x.item.dado)).faltam} a obter
        </Botao>
      </div>
    );

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-[13px]">
          {r.faltam === 0 ? "Documentação completa." : `${r.ok} de ${r.total} documentos ok. ${r.faltam === 1 ? "Falta 1." : `Faltam ${r.faltam}.`}`}
        </p>
        <Fita parte={r.ok} total={r.total} rotulo="Documentos" />
        <div className="mt-2 flex flex-wrap items-center gap-x-3">
          <Botao pequeno onClick={() => setMudando(true)}>
            {feita ? "Mudar a seleção" : "Escolher documentos"}
          </Botao>
          <span className="text-[12px] text-cinza">
            {feita ? `Escolhidos por ${feita.por}, ${brHora(feita.em)}` : "Este contrato é de antes da seleção: pede a lista inteira."}
          </span>
        </div>
      </div>
      {grupos.map((g) => (
        <section key={g}>
          <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">{GRUPOS_DOC[g]}</h3>
          <ul className="divide-y divide-linha">
            {lista
              .filter((x) => x.item.dono === g)
              .map((x) => {
                const [texto, tom] = SELO[x.estado];
                const dispensavel = !x.item.dado && (x.estado === "falta" || x.estado === "opcional" || x.estado === "dispensado");
                return (
                  <li key={x.item.id} className="py-2">
                    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
                      <Selo tom={tom}>{texto}</Selo>
                      <span className={x.estado === "dispensado" ? "flex-1 text-cinza line-through" : "flex-1"}>{x.item.nome}</span>
                      {dispensavel && (
                        <button type="button" className="min-h-11 text-[12px] text-cinza underline underline-offset-4" onClick={() => pedir(x, x.estado === "dispensado")}>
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
      {fora.length > 0 && (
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
      )}
      <section>
        <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide">Outros documentos</h3>
        <div className="my-2">
          <CertidoesSoltas partes={partes} />
        </div>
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
                  salvar("dossies", guardarCertidao(base, nomeOutro, arquivosDe(a), de, novoId));
                  avisar("Certidão guardada no dossiê");
                  return setNomeOutro("");
                }
                salvar("documentos", novoDocumento({ tipo: "outro", nome: nomeOutro.trim(), dono: "contrato" }, partes, a, novoId()));
                setNomeOutro("");
              }}
            />
          )}
        </div>
        {ehCertidao && <p className="mt-1.5 text-[12px] text-cinza">Certidão vai para a aba Dossiê, não para esta lista.</p>}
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
