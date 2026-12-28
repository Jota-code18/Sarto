"use client";
import { Files, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { arquivosDe, juntarArquivos } from "@/lib/anexos";
import { itemPeloNome, recebeArquivo } from "@/lib/arquivoNoItem";
import { abrirBlob, conferir, guardar } from "@/lib/arquivos";
import { type Dono, GRUPOS_DOC, novoDocumento, type Partes, type SituacaoDoc, situacaoDocumentos } from "@/lib/documentos";
import { certidaoPeloNome, donoDoDocumento, dossieQueRecebe, guardarCertidao, quemTemCertidao } from "@/lib/dossieLocacao";
import { novoId } from "@/lib/formato";
import { acao, useSarto } from "@/lib/store";
import { usePosso } from "./ficha";
import { Botao, cx, estiloBotao } from "./ui";
import { useVerAoLado } from "./verAoLado";

interface Esperando {
  id: string;
  f: File;
  /** "item:<id do documento>", "cert:<de quem>", "outro" ou vazio, a escolher */
  destino: string;
}
/** O que ainda não foi enviado, por contrato ou card: fechar a gaveta e abrir de novo não perde a conferência */
const guardados = new Map<string, Esperando[]>();
const OUTRO = "outro";
const semExtensao = (nome: string) => nome.replace(/\.[a-z0-9]{2,5}$/i, "").trim() || nome;

/**
 * Vários arquivos de uma vez. O painel sugere o item de cada um pelo nome, a pessoa confere (com o
 * arquivo ao lado) e só então eles sobem. Se um falhar, os que já subiram ficam e ele continua na lista.
 */
export function ReceberArquivos({ partes, docs }: { partes: Partes; docs: SituacaoDoc[] }) {
  const { avisar, salvar, feito } = acao();
  const gravaDossie = usePosso("dossies", true);
  const verAoLado = useVerAoLado();
  const dono = partes.contratoId ?? partes.contratacaoId ?? "";
  const [lista, setLista] = useState<Esperando[]>(() => guardados.get(dono) ?? []);
  const [sobre, setSobre] = useState(false);
  const [indo, setIndo] = useState(false);
  const caixa = useRef<HTMLElement>(null);
  const id = useId();
  const quem = quemTemCertidao(partes);
  const podem = docs.filter(recebeArquivo);
  const grupos = (Object.keys(GRUPOS_DOC) as Dono[]).map((g) => ({ g, itens: podem.filter((x) => x.item.dono === g) })).filter((x) => x.itens.length);

  const mudar = (n: Esperando[]) => {
    if (n.length) guardados.set(dono, n);
    else guardados.delete(dono);
    setLista(n);
  };
  const sugerir = (nome: string) => {
    if (gravaDossie && quem.length) {
      const de = donoDoDocumento({ nome: semExtensao(nome) }, quem);
      const i = quem.indexOf(de);
      if (i >= 0 && certidaoPeloNome(nome, de.papel === "Imóvel" ? "IMOVEL" : "PF")) return `cert:${i}`;
    }
    const item = itemPeloNome(nome, docs, partes);
    return item ? `item:${item}` : "";
  };
  const receber = async (fs: File[]) => {
    const bons: Esperando[] = [];
    const ruins: string[] = [];
    for (const f of fs) {
      const ruim = await conferir(f, ["pdf", "jpeg", "png", "webp", "heic"]);
      if (ruim) ruins.push(`${f.name}: ${ruim}`);
      else bons.push({ id: novoId(), f, destino: sugerir(f.name) });
    }
    if (ruins.length) avisar(ruins.join(". "), "erro");
    if (!bons.length) return;
    mudar([...lista, ...bons]);
    requestAnimationFrame(() => caixa.current?.scrollIntoView({ block: "nearest" }));
  };
  const recebe = useRef(receber);
  useEffect(() => {
    recebe.current = receber;
  });

  // soltar em qualquer ponto vale: fora da caixa, o navegador sairia do painel para abrir o arquivo
  useEffect(() => {
    let saiu: ReturnType<typeof setTimeout> | undefined;
    const temArquivo = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const passa = (e: DragEvent) => {
      if (!temArquivo(e)) return;
      e.preventDefault();
      setSobre(true);
      clearTimeout(saiu);
      saiu = setTimeout(() => setSobre(false), 200);
    };
    const solta = (e: DragEvent) => {
      if (!temArquivo(e)) return;
      e.preventDefault();
      setSobre(false);
      void recebe.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragover", passa);
    window.addEventListener("drop", solta);
    return () => {
      clearTimeout(saiu);
      window.removeEventListener("dragover", passa);
      window.removeEventListener("drop", solta);
    };
  }, []);
  // arquivo escolhido e não enviado: fechar a aba pergunta antes
  const tem = lista.length > 0;
  useEffect(() => {
    if (!tem) return;
    const segura = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", segura);
    return () => window.removeEventListener("beforeunload", segura);
  }, [tem]);

  /** Um arquivo no lugar dele, lendo o estado de agora: o anterior da fila pode ter acabado de criar o documento */
  const guardarUm = async ({ f, destino }: Esperando) => {
    const certDe = destino.startsWith("cert:") ? quem[Number(destino.slice(5))] : undefined;
    const arquivo = { chave: await guardar(f, certDe ? "cert" : "documento"), nome: f.name.slice(0, 120), ...feito() };
    const { dados } = useSarto.getState();
    const nome = semExtensao(f.name).slice(0, 120);
    const dossie = certDe && dossieQueRecebe(dados.dossies, partes, novoId);
    if (certDe && dossie) return salvar("dossies", guardarCertidao(dossie, nome, [arquivo], certDe, novoId));
    const x = situacaoDocumentos(partes, dados.documentos).find((s) => `item:${s.item.id}` === destino);
    if (x?.doc && x.estado !== "vencido") return salvar("documentos", { ...x.doc, arquivo: juntarArquivos([...arquivosDe(x.doc.arquivo), arquivo], x.doc.arquivo.obs) ?? arquivo });
    salvar("documentos", novoDocumento(x?.item ?? { tipo: OUTRO, nome, dono: "contrato" }, partes, arquivo, novoId()));
  };
  const enviar = async () => {
    const sem = lista.filter((x) => !x.destino);
    if (sem.length) {
      avisar(sem.length === 1 ? `Escolha o item de ${sem[0].f.name}` : `Escolha o item de ${sem.length} arquivos`, "erro");
      return document.getElementById(`${id}-${sem[0].id}`)?.focus();
    }
    setIndo(true);
    let faltam = lista;
    let foram = 0;
    for (const x of lista) {
      try {
        await guardarUm(x);
        foram++;
        faltam = faltam.filter((y) => y.id !== x.id);
        mudar(faltam);
      } catch (e) {
        avisar(`${x.f.name}: ${(e as Error).message}`, "erro");
      }
    }
    setIndo(false);
    if (foram && !faltam.length) avisar(foram === 1 ? "1 arquivo guardado no item dele" : `${foram} arquivos guardados, cada um no seu item`);
  };
  const ver = (x: Esperando) => {
    const abrir = () => void abrirBlob(x.f, x.f.name);
    if (!verAoLado?.({ chave: x.id, nome: x.f.name, ler: async () => x.f, abrir })) abrir();
  };

  const escolher = (
    <label htmlFor={id} className={cx(estiloBotao("linha", true), "cursor-pointer", indo && "opacity-60")}>
      <Files size={14} aria-hidden /> {tem ? "Escolher mais" : "Escolher vários arquivos"}
      <input
        id={id}
        type="file"
        multiple
        accept=".pdf,image/*"
        className="sr-only"
        disabled={indo}
        onChange={(e) => {
          void receber([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </label>
  );
  return (
    <section
      ref={caixa}
      aria-label="Vários arquivos de uma vez"
      className={cx("rounded-[var(--radius-cartao)] border border-dashed p-4 text-[13px] transition-colors", sobre ? "border-tinta bg-linho" : "border-nevoa")}
    >
      {!tem ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {escolher}
          <p className="min-w-48 flex-1 text-cinza">
            {sobre ? "Solte para conferir onde vai cada um." : "Ou arraste para cá. O painel sugere o item de cada um, e você confere antes de enviar."}
          </p>
        </div>
      ) : (
        <>
          <h4 className="text-[14px] font-semibold">Confira onde vai cada arquivo</h4>
          <ul className="mt-2 divide-y divide-linha border-y border-linha">
            {lista.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <button
                  type="button"
                  aria-label={`Ver ${x.f.name}`}
                  className="min-h-11 min-w-32 flex-1 truncate text-left underline underline-offset-4"
                  title={x.f.name}
                  onClick={() => ver(x)}
                >
                  {x.f.name}
                </button>
                <select
                  id={`${id}-${x.id}`}
                  aria-label={`Item de ${x.f.name}`}
                  className="campo min-w-0 flex-[1_1_12rem]"
                  value={x.destino}
                  disabled={indo}
                  onChange={(e) => mudar(lista.map((y) => (y.id === x.id ? { ...y, destino: e.target.value } : y)))}
                >
                  <option value="">Escolha o item</option>
                  {grupos.map(({ g, itens }) => (
                    <optgroup key={g} label={GRUPOS_DOC[g]}>
                      {itens.map((s) => (
                        <option key={s.item.id} value={`item:${s.item.id}`}>
                          {s.item.nome}
                          {s.estado === "ok" ? " (já tem)" : ""}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  {gravaDossie && quem.length > 0 && (
                    <optgroup label="Certidão, no dossiê">
                      {quem.map((q, i) => (
                        <option key={`${q.papel}-${q.nome}`} value={`cert:${i}`}>
                          Certidão de {q.nome} ({q.papel.toLowerCase()})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value={OUTRO}>Outro documento, com o nome do arquivo</option>
                </select>
                <button
                  type="button"
                  aria-label={`Não enviar ${x.f.name}`}
                  title="Não enviar"
                  className="grid size-11 place-items-center rounded-full hover:bg-linho"
                  disabled={indo}
                  onClick={() => mudar(lista.filter((y) => y.id !== x.id))}
                >
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Botao pequeno tom="cheio" carregando={indo} onClick={() => void enviar()}>
              {lista.length === 1 ? "Enviar 1 arquivo" : `Enviar ${lista.length} arquivos`}
            </Botao>
            {escolher}
            <Botao pequeno tom="texto" disabled={indo} onClick={() => mudar([])}>
              Cancelar
            </Botao>
          </div>
        </>
      )}
    </section>
  );
}
