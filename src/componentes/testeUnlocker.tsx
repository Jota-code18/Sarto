"use client";
import { useEffect, useId, useState } from "react";
import { num } from "@/lib/formato";
import { ANUNCIOS_POR_PAGINA_OLX, type NegocioOlx, PAGINAS_POR_TESTE, PRECO_PAGINA_UNLOCKER } from "@/lib/olxPagina";
import { acao, useSarto } from "@/lib/store";
import { type Bruto, mesclar, normalizar } from "@/lib/varredura";
import { Botao } from "./ui";

interface Estado {
  ligado?: boolean;
  usadas?: number;
  teto?: number;
}
interface Resultado {
  brutos: Bruto[];
  lidas: number;
  falhas: number;
  total: number;
  novos: number;
  conhecidos: number;
  donos: number;
}

async function ler(u: string, init?: RequestInit) {
  const r = await fetch(u, { cache: "no-store", ...init });
  if (!/json/.test(r.headers.get("content-type") ?? "")) throw new Error("Entre de novo no painel");
  const j = await r.json();
  if (j.erro) throw new Error(j.erro);
  return j;
}

/**
 * Teste da OLX pelo Web Unlocker da Bright Data, como alternativa à Apify: lê as páginas de busca,
 * compara com os anúncios que o painel já tem e só junta à varredura quando alguém pede.
 */
export function TesteUnlocker() {
  const id = useId();
  const [s, setS] = useState<Estado | null>(null);
  const [negocio, setNegocio] = useState<NegocioOlx>("venda");
  const [paginas, setPaginas] = useState(5);
  const [ocupado, setOcupado] = useState(false);
  const [r, setR] = useState<Resultado | null>(null);

  useEffect(() => {
    ler("/api/unlocker")
      .then(setS)
      .catch(() => setS(null));
  }, []);
  if (!s) return null;

  const testar = async () => {
    setOcupado(true);
    setR(null);
    try {
      const j = await ler("/api/unlocker", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ negocio, paginas }) });
      const brutos = (j.itens as unknown[]).map(normalizar).filter((x): x is Bruto => !!x);
      const st = useSarto.getState();
      // só para contar: nada é gravado até alguém juntar
      const m = mesclar(st.dados.anuncios, brutos, st.regras.padraoCidade);
      setR({
        brutos,
        lidas: j.lidas,
        falhas: j.falhas,
        total: j.total,
        novos: m.novos,
        conhecidos: brutos.length - m.novos - m.foraDaCidade,
        donos: brutos.filter((b) => b.particular).length,
      });
      setS({ ligado: true, usadas: j.usadas, teto: j.teto });
    } catch (x) {
      acao().avisar(x instanceof Error ? x.message : "Falha no teste", "erro");
    }
    setOcupado(false);
  };

  const juntar = () => {
    if (!r) return;
    const st = useSarto.getState();
    const m = mesclar(st.dados.anuncios, r.brutos, st.regras.padraoCidade);
    useSarto.setState({ dados: { ...st.dados, anuncios: m.lista } });
    acao().registrar("Varredura", `teste Bright Data: ${m.novos} novos da OLX`);
    acao().avisar(`${m.novos} imóveis novos da OLX entraram na varredura`);
    setR(null);
  };

  const sobra = Math.max(0, (s.teto ?? 0) - (s.usadas ?? 0));
  return (
    <details className="rounded-[var(--radius-cartao)] mb-7 bg-linho px-5 py-4 text-[13px]">
      <summary className="cursor-pointer font-medium">Teste: OLX pela Bright Data</summary>
      {!s.ligado ? (
        <p className="mt-3 text-tinta-2">
          Desligado. Para testar, crie uma zona Web Unlocker na Bright Data e ponha a chave em BRIGHTDATA_TOKEN (e o nome da zona em BRIGHTDATA_ZONA) nas variáveis da Vercel.
        </p>
      ) : (
        <div className="mt-3 grid gap-3" aria-live="polite">
          <p className="text-tinta-2">
            {num(s.usadas ?? 0)} de {num(s.teto ?? 0)} páginas usadas no mês. Cada página traz até {ANUNCIOS_POR_PAGINA_OLX} anúncios.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-[12px] font-medium" htmlFor={`${id}-n`}>
              Negócio
              <select id={`${id}-n`} className="campo mt-1" value={negocio} onChange={(e) => setNegocio(e.target.value as NegocioOlx)}>
                <option value="venda">Venda</option>
                <option value="aluguel">Aluguel</option>
              </select>
            </label>
            <label className="text-[12px] font-medium" htmlFor={`${id}-p`}>
              Páginas
              <select id={`${id}-p`} className="campo mt-1" value={paginas} onChange={(e) => setPaginas(Number(e.target.value))}>
                {PAGINAS_POR_TESTE.filter((n) => n <= Math.max(1, sobra)).map((n) => (
                  <option key={n} value={n}>
                    {n}, até {num(n * ANUNCIOS_POR_PAGINA_OLX)} anúncios, cerca de US$ {(n * PRECO_PAGINA_UNLOCKER).toFixed(3).replace(".", ",")}
                  </option>
                ))}
              </select>
            </label>
            <Botao onClick={testar} disabled={ocupado || !sobra}>
              {ocupado ? "Lendo a OLX..." : "Testar na OLX"}
            </Botao>
          </div>
          {r && (
            <div className="grid gap-2">
              <p>
                {num(r.lidas)} páginas lidas{r.falhas ? `, ${r.falhas} sem anúncios legíveis` : ""}: {num(r.brutos.length)} anúncios
                {r.total ? ` de ${num(r.total)} na OLX` : ""}. {num(r.conhecidos)} já estavam no painel, {num(r.novos)} novos, {num(r.donos)} de dono.
              </p>
              {r.novos > 0 && (
                <Botao tom="linha" onClick={juntar}>
                  Juntar os {num(r.novos)} novos à varredura
                </Botao>
              )}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
