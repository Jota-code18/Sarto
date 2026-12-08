"use client";
import { Copy, Eye, EyeOff, KeyRound, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Botao, Busca, Cabecalho, Confirmar, Gaveta, Nota, Vazio } from "@/componentes/ui";
import { br } from "@/lib/datas";
import { filtrarSenhas, LIMITES, type SenhaItem } from "@/lib/senhas";
import { acao } from "@/lib/store";

/** O que a gaveta edita; senha vazia na edição mantém a de antes */
interface Ficha {
  id?: string;
  nome: string;
  senha: string;
  obs: string;
}

// a senha mostrada some sozinha depois de um tempo
const MOSTRA_POR = 30_000;

async function chamar<T>(metodo: "GET" | "POST" | "PATCH" | "DELETE", url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: metodo,
    cache: "no-store",
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const j = (await r.json().catch(() => ({}))) as T & { erro?: string };
  if (!r.ok) throw new Error(j.erro ?? "Não consegui falar com o banco de senhas");
  return j;
}

/**
 * Banco de senhas: contas, portas, Wi-fi e aparelhos do escritório. A tela não guarda senha:
 * a lista vem sem elas e cada uma é pedida à rota na hora de ver ou copiar (e fica no histórico).
 */
export default function Senhas() {
  const { avisar } = acao();
  const [lista, setLista] = useState<SenhaItem[] | null>(null);
  const [podeApagar, setPodeApagar] = useState(false);
  const [erro, setErro] = useState("");
  const [q, setQ] = useState("");
  const [ed, setEd] = useState<Ficha | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [apaga, setApaga] = useState(false);
  const [vistas, setVistas] = useState<Record<string, string>>({});
  const relogios = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const carregar = useCallback(async () => {
    try {
      const j = await chamar<{ senhas: SenhaItem[]; podeApagar: boolean }>("GET", "/api/senhas");
      setLista(j.senhas);
      setPodeApagar(j.podeApagar);
      setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);
  useEffect(() => {
    carregar();
    const r = relogios.current;
    return () => {
      for (const t of Object.values(r)) clearTimeout(t);
    };
  }, [carregar]);

  const esconder = (id: string) => {
    clearTimeout(relogios.current[id]);
    setVistas(({ [id]: _, ...resto }) => resto);
  };
  const pedirSenha = async (id: string) => vistas[id] ?? (await chamar<{ senha: string }>("GET", `/api/senhas?id=${id}`)).senha;
  const mostrar = async (id: string) => {
    try {
      const senha = await pedirSenha(id);
      setVistas((v) => ({ ...v, [id]: senha }));
      clearTimeout(relogios.current[id]);
      relogios.current[id] = setTimeout(() => esconder(id), MOSTRA_POR);
    } catch (e) {
      avisar((e as Error).message, "erro");
    }
  };
  const copiar = async (s: SenhaItem) => {
    try {
      await navigator.clipboard.writeText(await pedirSenha(s.id));
      avisar(`Senha de ${s.nome} copiada`);
    } catch (e) {
      avisar(e instanceof Error && e.message ? e.message : "Não consegui copiar", "erro");
    }
  };

  const salvar = async () => {
    if (!ed) return;
    setSalvando(true);
    try {
      if (ed.id) await chamar("PATCH", "/api/senhas", { id: ed.id, nome: ed.nome, obs: ed.obs, senha: ed.senha });
      else await chamar("POST", "/api/senhas", { nome: ed.nome, obs: ed.obs, senha: ed.senha });
      if (ed.id) esconder(ed.id);
      avisar(ed.id ? "Senha atualizada" : "Senha guardada");
      setEd(null);
      await carregar();
    } catch (e) {
      avisar((e as Error).message, "erro");
    } finally {
      setSalvando(false);
    }
  };
  const apagar = async () => {
    if (!ed?.id) return;
    setApaga(false);
    try {
      await chamar("DELETE", `/api/senhas?id=${ed.id}`);
      esconder(ed.id);
      avisar("Senha apagada");
      setEd(null);
      await carregar();
    } catch (e) {
      avisar((e as Error).message, "erro");
    }
  };

  const vis = lista ? filtrarSenhas(lista, q) : [];
  const nova = () => setEd({ nome: "", senha: "", obs: "" });

  return (
    <>
      <Cabecalho
        area="GESTÃO SENHAS"
        titulo="Banco de senhas"
        texto="Contas, portas, Wi-fi e aparelhos do escritório. Todos com conta cadastram e veem; quem vê uma senha fica no histórico. Só quem tem permissão apaga."
      >
        <Botao tom="cheio" onClick={nova} disabled={!!erro && !lista}>
          <Plus size={16} /> Nova senha
        </Botao>
      </Cabecalho>

      {erro && !lista && <Vazio acao={<Botao onClick={carregar}>Tentar de novo</Botao>}>{erro}</Vazio>}
      {!erro && !lista && <p className="text-cinza">Carregando…</p>}
      {lista && lista.length === 0 && <Vazio acao={<Botao onClick={nova}>Cadastrar a primeira</Botao>}>Nenhuma senha guardada ainda.</Vazio>}
      {lista && lista.length > 0 && (
        <div className="space-y-4">
          <Busca valor={q} onMuda={setQ} placeholder="Buscar por nome ou observação" />
          {vis.length === 0 && <p className="text-cinza">Nada encontrado para “{q}”.</p>}
          <ul className="space-y-3">
            {vis.map((s) => {
              const vista = vistas[s.id];
              return (
                <li key={s.id} className="rounded-[var(--radius-cartao)] bg-linho p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="flex min-w-0 items-center gap-2 text-[16px] font-semibold">
                      <KeyRound size={16} aria-hidden className="shrink-0" />
                      <span className="break-words">{s.nome}</span>
                    </h2>
                    <Botao pequeno tom="texto" onClick={() => setEd({ id: s.id, nome: s.nome, obs: s.obs, senha: "" })} aria-label={`Editar ${s.nome}`}>
                      <Pencil size={14} aria-hidden /> Editar
                    </Botao>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="min-w-0 max-w-full break-all rounded-md bg-papel px-3 py-2 font-mono text-[14px]" aria-live="polite">
                      {vista ?? "••••••••"}
                    </code>
                    <Botao pequeno onClick={() => (vista ? esconder(s.id) : mostrar(s.id))} aria-label={`${vista ? "Ocultar" : "Mostrar"} a senha de ${s.nome}`}>
                      {vista ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} {vista ? "Ocultar" : "Mostrar"}
                    </Botao>
                    <Botao pequeno onClick={() => copiar(s)} aria-label={`Copiar a senha de ${s.nome}`}>
                      <Copy size={14} aria-hidden /> Copiar
                    </Botao>
                  </div>
                  {s.obs && <p className="mt-2 whitespace-pre-wrap break-words text-[14px]">{s.obs}</p>}
                  <p className="mt-2 text-[12px] text-cinza">
                    Cadastrada por {s.criadoPor || "—"} em {br(s.criadoEm)}
                    {s.atualizadoEm.slice(0, 16) !== s.criadoEm.slice(0, 16) && `. Mudada por ${s.atualizadoPor || "—"} em ${br(s.atualizadoEm)}`}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Gaveta
        aberta={!!ed}
        titulo={ed?.id ? ed.nome || "Senha" : "Nova senha"}
        onFecha={() => setEd(null)}
        rodape={
          ed && (
            <>
              {ed.id && podeApagar && (
                <Botao tom="texto" onClick={() => setApaga(true)}>
                  Apagar
                </Botao>
              )}
              <Botao tom="cheio" disabled={salvando || !ed.nome.trim() || (!ed.id && !ed.senha)} onClick={salvar}>
                {salvando ? "Salvando…" : "Salvar"}
              </Botao>
            </>
          )
        }
      >
        {ed && <FichaSenha ed={ed} onMuda={setEd} />}
      </Gaveta>
      <Confirmar
        aberta={apaga}
        titulo={`Apagar a senha de ${ed?.nome ?? ""}?`}
        texto="A senha sai do banco de vez. Não dá para desfazer."
        sim="Apagar"
        onNao={() => setApaga(false)}
        onSim={apagar}
      />
    </>
  );
}

function FichaSenha({ ed, onMuda }: { ed: Ficha; onMuda: (f: Ficha) => void }) {
  const ids = { nome: useId(), senha: useId(), obs: useId() };
  const [ver, setVer] = useState(false);
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor={ids.nome} className="mb-1 block text-[12px] font-medium">
          A que se refere
        </label>
        <input
          id={ids.nome}
          className="campo"
          maxLength={LIMITES.nome}
          placeholder="Ex.: conta do Google, porta do escritório, Wi-fi"
          value={ed.nome}
          onChange={(e) => onMuda({ ...ed, nome: e.target.value })}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor={ids.senha} className="mb-1 block text-[12px] font-medium">
          {ed.id ? "Senha nova" : "Senha"}
        </label>
        <div className="flex gap-2">
          <input
            id={ids.senha}
            className="campo min-w-0 flex-1 font-mono"
            type={ver ? "text" : "password"}
            maxLength={LIMITES.senha}
            value={ed.senha}
            onChange={(e) => onMuda({ ...ed, senha: e.target.value })}
            autoComplete="new-password"
            spellCheck={false}
          />
          <Botao onClick={() => setVer(!ver)} aria-label={ver ? "Ocultar o que foi digitado" : "Mostrar o que foi digitado"} aria-pressed={ver}>
            {ver ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
          </Botao>
        </div>
        {ed.id && <p className="mt-1 text-[12px] text-cinza">Deixe vazio para manter a senha atual.</p>}
      </div>
      <div>
        <label htmlFor={ids.obs} className="mb-1 block text-[12px] font-medium">
          Observações
        </label>
        <textarea
          id={ids.obs}
          className="campo min-h-28"
          maxLength={LIMITES.obs}
          placeholder="E-mail da conta, telefone, se pede código em algum aparelho, quem tem o token…"
          value={ed.obs}
          onChange={(e) => onMuda({ ...ed, obs: e.target.value })}
        />
      </div>
      <Nota>A senha é guardada cifrada no banco da Sarto. Ver ou copiar uma senha fica no histórico com o seu nome.</Nota>
    </div>
  );
}
