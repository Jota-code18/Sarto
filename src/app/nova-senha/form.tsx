"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { botaoEntrada, erroEntrada } from "@/componentes/entrada";
import { senhaFraca } from "@/lib/permissao";

/** O token vem depois do # no link do e-mail: fica só no navegador e sai do endereço assim que é lido */
export function FormNovaSenha() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [nova, setNova] = useState("");
  const [repete, setRepete] = useState("");
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.slice(1));
    setToken(p.get("type") === "recovery" ? p.get("access_token") : null);
    window.history.replaceState(null, "", "/nova-senha");
  }, []);

  if (token === undefined) return null;
  if (!token)
    return (
      <>
        <p className="mt-3 text-[14px] text-papel/85">Este link venceu ou já foi usado. Peça outro.</p>
        <Link href="/esqueci" className={`${botaoEntrada} flex items-center justify-center`}>
          Pedir outro link
        </Link>
      </>
    );

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const fraca = senhaFraca(nova);
    if (fraca) return setErro(fraca);
    if (nova !== repete) return setErro("As duas senhas não são iguais.");
    setIndo(true);
    setErro("");
    try {
      const r = await fetch("/api/conta/nova-senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, senha: nova }) });
      const j = (await r.json().catch(() => ({}))) as { erro?: string };
      if (!r.ok) throw new Error(j.erro ?? "Não consegui salvar a senha. Tente de novo.");
      window.location.replace("/entrar?senha=nova");
    } catch (x) {
      setErro((x as Error).message);
      setIndo(false);
    }
  };

  return (
    <form onSubmit={enviar} className="mt-3">
      <p className="text-[14px] text-papel/85">Pelo menos 10 caracteres. Trocar a senha encerra as outras sessões abertas.</p>
      <label className="mt-5 block text-[13px]">
        Senha nova
        <input
          type="password"
          required
          minLength={10}
          maxLength={72}
          autoComplete="new-password"
          className="campo mt-2 text-carvao"
          value={nova}
          onChange={(e) => setNova(e.target.value)}
        />
      </label>
      <label className="mt-4 block text-[13px]">
        Repita a senha nova
        <input type="password" required autoComplete="new-password" className="campo mt-2 text-carvao" value={repete} onChange={(e) => setRepete(e.target.value)} />
      </label>
      {erro && (
        <p role="alert" className={erroEntrada}>
          {erro}
        </p>
      )}
      <button type="submit" className={botaoEntrada} disabled={indo}>
        {indo ? "Salvando…" : "Salvar senha"}
      </button>
    </form>
  );
}
