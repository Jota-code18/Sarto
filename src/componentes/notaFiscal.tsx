"use client";
import { Download, FileText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { brHora } from "@/lib/datas";
import { brl } from "@/lib/formato";
import { retemPorPadrao } from "@/lib/nfse";
import { acao, enviar, useSarto } from "@/lib/store";
import { Botao, estiloBotao, Nota } from "./ui";

type Config = { ligada: boolean; ambiente: "producao" | "teste"; falta: string[] };
let config: Promise<Config | null> | null = null;
const lerConfig = () => {
  config ??= fetch("/api/nfse", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<Config>) : null))
    .catch(() => null);
  return config;
};

/**
 * Nota fiscal de uma receita, pela Sefin Nacional. O servidor lê a receita gravada, monta a nota,
 * assina com o certificado da Sarto e guarda o resultado; aqui só se pede e se mostra.
 */
export function NotaDaReceita({ contaId, salva }: { contaId: string; salva: boolean }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [indo, setIndo] = useState(false);
  const nota = useSarto((x) => x.dados.notasFiscais.find((n) => n.contaId === contaId));
  // quem paga: o cadastro ligado à receita ou o CPF/CNPJ dela; empresa retém o ISS por padrão
  const docTomador = useSarto((x) => {
    const c = x.dados.contasPagar.find((k) => k.id === contaId);
    return (c?.pessoaId ? x.dados.pessoas.find((p) => p.id === c.pessoaId)?.doc : "") || c?.doc || "";
  });
  const [retido, setRetido] = useState<boolean | null>(null);
  const issRetido = retido ?? retemPorPadrao(docTomador);
  const semAliquota = useSarto((x) => !(Number(x.regras.nfseAliquota) > 0));
  useEffect(() => {
    void lerConfig().then(setCfg);
  }, []);
  if (!cfg) return null;

  const emitir = async () => {
    const { avisar, feito, conectar } = acao();
    // alíquota vazia: avisa quem tentou emitir em vez de mandar uma nota que a Sefin recusaria
    if (issRetido && semAliquota) return avisar("A alíquota do ISS está vazia em Configurações, Nota fiscal. Veja com o contador antes de emitir com ISS retido.", "erro");
    setIndo(true);
    try {
      // a receita precisa estar no banco: é de lá que o servidor tira valor e quem paga
      await enviar();
      const r = await fetch("/api/nfse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contaId, issRetido, quem: feito().por }) });
      const j = (await r.json().catch(() => ({}))) as { erro?: string };
      if (r.ok) avisar(cfg.ambiente === "teste" ? "Nota de teste emitida. Ela não vale: é da produção restrita." : "Nota fiscal emitida.");
      else avisar(j.erro ?? "Não consegui emitir a nota", "erro");
      await conectar();
    } finally {
      setIndo(false);
    }
  };

  return (
    <section aria-label="Nota fiscal" className="space-y-2">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide">Nota fiscal</h3>
      {!cfg.ligada ? (
        <p className="text-[13px] text-cinza">Para emitir pelo painel, falta o certificado digital nas variáveis da Vercel.</p>
      ) : nota?.situacao === "autorizada" ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px]">
            <b className="font-semibold">
              Nota nº {nota.numero}
              {nota.ambiente === "teste" ? " (teste, não vale)" : ""}
            </b>{" "}
            de {brl(nota.valor)} para {nota.tomador}, emitida por {nota.por} em {brHora(nota.em)}.
            {nota.issRetido && ` ISS retido pelo tomador${nota.aliquota ? ` (${String(nota.aliquota).replace(".", ",")}%)` : ""}.`}
          </p>
          <a href={`/api/nfse?danfse=${encodeURIComponent(contaId)}`} download className={estiloBotao("linha", true)}>
            <Download aria-hidden size={16} />
            Baixar PDF
          </a>
        </div>
      ) : cfg.falta.length ? (
        <p className="text-[13px] text-cinza">
          Falta em{" "}
          <Link href="/config" className="underline">
            Configurações, Nota fiscal
          </Link>
          : {cfg.falta.join(" e ")}. Peça ao contador.
        </p>
      ) : (
        <>
          {cfg.ambiente === "teste" && <Nota tom="alerta">Ambiente de teste: a nota sai na produção restrita da Sefin Nacional e não vale.</Nota>}
          {nota?.situacao === "recusada" && <Nota tom="erro">A Sefin Nacional recusou a última tentativa: {nota.erros?.join("; ")}</Nota>}
          {nota?.situacao === "enviando" && <Nota tom="alerta">A última tentativa ficou sem resposta. Emitir de novo confere antes se a nota já saiu.</Nota>}
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[14px]">
            <input type="checkbox" className="size-4" checked={issRetido} onChange={() => setRetido(!issRetido)} />
            ISS retido pelo tomador
            <span className="text-[13px] text-cinza">{retemPorPadrao(docTomador) ? "(empresa costuma reter)" : "(pessoa física não retém)"}</span>
          </label>
          <Botao tom="cheio" icone={FileText} falta={!salva && "Salve a receita antes de emitir a nota."} carregando={indo} onClick={emitir}>
            Emitir nota fiscal
          </Botao>
          {!salva && <p className="text-[13px] text-cinza">Salve a receita antes de emitir.</p>}
          {issRetido && semAliquota && (
            <p className="text-[13px] text-cinza">
              Com ISS retido, a nota leva a alíquota: preencha em{" "}
              <Link href="/config" className="underline">
                Configurações, Nota fiscal
              </Link>
              .
            </p>
          )}
        </>
      )}
    </section>
  );
}
