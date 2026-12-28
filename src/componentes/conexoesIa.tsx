"use client";
import { useEffect, useState } from "react";
import { br } from "@/lib/datas";
import type { Conexao } from "@/lib/sessao";
import { acao } from "@/lib/store";
import { Botao, Cartao, Copiar } from "./ui";

/** Como ligar o Claude ao painel e o que já está ligado. Cada pessoa cuida das próprias conexões. */
export function ConexoesIa() {
  const { avisar } = acao();
  const [endereco, setEndereco] = useState("");
  const [conexoes, setConexoes] = useState<Conexao[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [saindo, setSaindo] = useState("");

  useEffect(() => {
    setEndereco(`${window.location.origin}/api/mcp`);
    let vivo = true;
    fetch("/api/ia")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const j = (await r.json()) as { conexoes: Conexao[] };
        if (vivo) setConexoes(j.conexoes);
      })
      .catch(() => vivo && setFalhou(true));
    return () => {
      vivo = false;
    };
  }, []);

  const desligar = async (c: Conexao) => {
    setSaindo(c.id);
    const r = await fetch(`/api/ia?id=${encodeURIComponent(c.id)}`, { method: "DELETE" }).catch(() => null);
    setSaindo("");
    if (!r?.ok) return avisar("Não consegui desligar. Tente de novo", "erro");
    setConexoes((l) => l?.filter((x) => x.id !== c.id) ?? null);
    avisar(`${c.nome} desligado`);
  };

  return (
    <Cartao titulo="Usar com o Claude" className="mb-6 max-w-md">
      <p className="text-[13px] text-cinza">
        O Claude usa o painel sem navegador, com a sua permissão: lê, muda e apaga cadastros do dia a dia e manda e-mails da locação. Antes de mudar, apagar ou enviar, mostra uma
        prévia.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px]">
        <li>No Claude, abra Configurações, Conectores e adicione um conector personalizado.</li>
        <li>Cole o endereço abaixo e clique em Conectar.</li>
        <li>Entre com a sua conta do painel e confirme.</li>
      </ol>
      <p className="mt-3 break-all rounded-xl border border-linha px-3 py-2 text-[13px]">{endereco}</p>
      <div className="mt-2">
        <Copiar texto={endereco}>Copiar endereço</Copiar>
      </div>
      <h3 className="mt-5 text-[13px] font-semibold">Conectados</h3>
      {falhou ? (
        <p className="mt-1 text-[13px] text-erro">Não consegui ler as conexões. Recarregue a página.</p>
      ) : !conexoes ? (
        <p className="mt-1 text-[13px] text-cinza">Carregando…</p>
      ) : conexoes.length === 0 ? (
        <p className="mt-1 text-[13px] text-cinza">Nenhuma IA conectada à sua conta.</p>
      ) : (
        <ul className="mt-1 divide-y divide-linha">
          {conexoes.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
              <span className="min-w-0 break-words">
                {c.nome} {c.desde && <span className="text-cinza">desde {br(c.desde.slice(0, 10))}</span>}
              </span>
              <Botao tom="erro" carregando={saindo === c.id} onClick={() => desligar(c)}>
                Desligar
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}
