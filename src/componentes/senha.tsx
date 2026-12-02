"use client";
import { useState } from "react";
import { senhaFraca } from "@/lib/permissao";
import { useSarto } from "@/lib/store";
import { Botao, Nota } from "./ui";

/** Trocar a própria senha. No primeiro acesso, é a única coisa que a tela mostra. */
export function TrocarSenha({ primeira = false }: { primeira?: boolean }) {
  const sessao = useSarto((s) => s.sessao);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [repete, setRepete] = useState("");
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  if (!sessao) return null;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const fraca = senhaFraca(nova, sessao.email);
    if (fraca) return setErro(fraca);
    if (nova !== repete) return setErro("As duas senhas novas não são iguais.");
    setIndo(true);
    setErro("");
    try {
      const r = await fetch("/api/conta/senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atual, nova }) });
      const j = (await r.json().catch(() => ({}))) as { erro?: string };
      if (!r.ok) throw new Error(j.erro ?? "Não consegui trocar a senha. Tente de novo.");
      setAtual("");
      setNova("");
      setRepete("");
      const s = useSarto.getState();
      s.setSessao({ ...sessao, trocarSenha: false });
      s.avisar("Senha trocada. As outras sessões foram encerradas.");
      if (primeira) void s.conectar();
    } catch (x) {
      setErro((x as Error).message);
    } finally {
      setIndo(false);
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4">
      {primeira && <Nota>Primeiro acesso: troque a senha inicial por uma só sua para começar a usar o painel.</Nota>}
      <label className="block text-[13px] font-medium">
        {primeira ? "Senha inicial" : "Senha atual"}
        <input type="password" required autoComplete="current-password" className="campo mt-1.5" value={atual} onChange={(e) => setAtual(e.target.value)} />
      </label>
      <label className="block text-[13px] font-medium">
        Senha nova
        <input
          type="password"
          required
          minLength={10}
          maxLength={72}
          autoComplete="new-password"
          className="campo mt-1.5"
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          aria-describedby="dica-senha"
        />
        <span id="dica-senha" className="mt-1 block font-normal text-cinza">
          Pelo menos 10 caracteres, sem o seu e-mail.
        </span>
      </label>
      <label className="block text-[13px] font-medium">
        Repita a senha nova
        <input type="password" required autoComplete="new-password" className="campo mt-1.5" value={repete} onChange={(e) => setRepete(e.target.value)} />
      </label>
      {erro && (
        <p role="alert" className="text-[13px] text-erro">
          {erro}
        </p>
      )}
      <Botao tom="cheio" type="submit" disabled={indo}>
        {indo ? "Trocando…" : "Trocar senha"}
      </Botao>
    </form>
  );
}
