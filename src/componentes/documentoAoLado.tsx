"use client";
import { ExternalLink, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { paraVer } from "@/lib/arquivos";
import { Botao, cx, Esqueleto } from "./ui";
import { VerAoLado, type Visto } from "./verAoLado";

/** A partir desta largura cabem a lista e o papel lado a lado (é o @4xl das classes abaixo) */
const CABE = 896;

/** O checklist com espaço para um documento ao lado: conferir o papel sem perder a lista de vista */
export function ComDocumentoAoLado({ children }: { children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [visto, setVisto] = useState<Visto | null>(null);
  const mostrar = useCallback((v: Visto) => {
    if ((caixa.current?.offsetWidth ?? 0) < CABE) return false;
    setVisto(v);
    return true;
  }, []);
  // Esc fecha primeiro o documento; o contrato fica
  useEffect(() => {
    if (!visto) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog:modal") || (caixa.current?.offsetWidth ?? 0) < CABE) return;
      e.preventDefault();
      setVisto(null);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [visto]);
  return (
    <VerAoLado.Provider value={mostrar}>
      <div ref={caixa} className="@container">
        <div className={cx(visto && "@4xl:grid @4xl:grid-cols-2 @4xl:gap-x-7")}>
          <div className="min-w-0">{children}</div>
          {visto && <Papel key={visto.chave} visto={visto} onFecha={() => setVisto(null)} />}
        </div>
      </div>
    </VerAoLado.Provider>
  );
}

type Pronto = { url: string; tipo: "pdf" | "imagem" } | "outro" | "sumiu";

function Papel({ visto, onFecha }: { visto: Visto; onFecha: () => void }) {
  const [pronto, setPronto] = useState<Pronto | null>(null);
  const ler = useRef(visto.ler);
  useEffect(() => {
    let vivo = true;
    let url = "";
    void (async () => {
      const b = await ler.current().catch(() => undefined);
      const v = b && (await paraVer(b));
      url = v?.url ?? "";
      if (!vivo) return url && URL.revokeObjectURL(url);
      setPronto(v ?? (b ? "outro" : "sumiu"));
    })();
    return () => {
      vivo = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return (
    <aside
      aria-label={`Documento: ${visto.nome}`}
      className="sticky top-0 hidden h-[calc(100dvh-12rem)] flex-col self-start overflow-hidden rounded-[var(--radius-cartao)] border border-linha bg-giz @4xl:flex"
    >
      <div className="flex items-center gap-1 border-b border-linha py-1 pr-1 pl-4">
        <span role="status" className="min-w-0 flex-1 truncate text-[13px] font-medium" title={visto.nome}>
          {visto.nome}
        </span>
        <button type="button" aria-label="Abrir noutra aba" title="Abrir noutra aba" className="grid size-11 place-items-center rounded-full hover:bg-linho" onClick={visto.abrir}>
          <ExternalLink size={16} aria-hidden />
        </button>
        <button type="button" aria-label="Fechar o documento" title="Fechar o documento" className="grid size-11 place-items-center rounded-full hover:bg-linho" onClick={onFecha}>
          <X size={18} aria-hidden />
        </button>
      </div>
      {!pronto ? (
        <div className="p-4">
          <Esqueleto linhas={3} cartao={false} />
        </div>
      ) : pronto === "outro" || pronto === "sumiu" ? (
        <div className="space-y-3 p-4 text-[13px]">
          <p>{pronto === "outro" ? "Este tipo de arquivo não aparece aqui dentro." : "Não consegui abrir: o arquivo não está neste aparelho ou o seu perfil não o abre."}</p>
          {pronto === "outro" && (
            <Botao pequeno onClick={visto.abrir}>
              Baixar o arquivo
            </Botao>
          )}
        </div>
      ) : pronto.tipo === "pdf" ? (
        <iframe title={visto.nome} src={pronto.url} className="min-h-0 w-full flex-1 bg-linho" />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto bg-linho">
          <img src={pronto.url} alt={visto.nome} className="w-full" />
        </div>
      )}
    </aside>
  );
}
