"use client";
import { useState } from "react";
import { botaoEntrada, erroEntrada } from "@/componentes/entrada";

export function Decidir({ id }: { id: string }) {
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const responder = async (aceita: boolean) => {
    setIndo(true);
    setErro("");
    try {
      const r = await fetch("/api/ia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autorizacao: id, aceita }) });
      const j = (await r.json().catch(() => ({}))) as { erro?: string; destino?: string };
      if (!r.ok || !j.destino) throw new Error(j.erro);
      window.location.assign(j.destino);
    } catch (e) {
      setErro((e as Error).message || "Não consegui concluir. Tente de novo");
      setIndo(false);
    }
  };
  return (
    <div className="mt-2">
      <button type="button" className={botaoEntrada} disabled={indo} onClick={() => responder(true)}>
        {indo ? "Conectando…" : "Conectar"}
      </button>
      <button type="button" className="mt-2 min-h-11 w-full text-[14px] underline underline-offset-4 disabled:opacity-60" disabled={indo} onClick={() => responder(false)}>
        Não conectar
      </button>
      {erro && (
        <p role="alert" className={erroEntrada}>
          {erro}
        </p>
      )}
    </div>
  );
}
