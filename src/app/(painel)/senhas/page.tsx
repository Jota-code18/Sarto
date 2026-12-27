"use client";
import {
  Apple,
  BellRing,
  Building2,
  Cctv,
  CircleUser,
  Copy,
  DoorClosed,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Landmark,
  type LucideIcon,
  Mail,
  Megaphone,
  Monitor,
  Pencil,
  Plus,
  RotateCw,
  Smartphone,
  Users,
  Vault,
  Wifi,
} from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Botao, Busca, Cabecalho, Esqueleto, Gaveta, Nota, Segurar, Vazio } from "@/componentes/ui";
import { useBusca } from "@/componentes/busca";
import { br } from "@/lib/datas";
import { DONOS_SENHA, type DonoSenha, deQuem, donosNaLista, filtrarSenhas, LIMITES, SETORES, type SenhaItem, TIPOS_SENHA, type TipoSenha } from "@/lib/senhas";
import { acao } from "@/lib/store";

/** O que a gaveta edita; senha vazia na edição mantém a de antes */
interface Ficha {
  id?: string;
  nome: string;
  tipo: TipoSenha | "";
  donoTipo: DonoSenha;
  dono: string;
  login: string;
  senha: string;
  obs: string;
}

const ICONE: Record<TipoSenha, LucideIcon> = {
  porta: DoorClosed,
  alarme: BellRing,
  cameras: Cctv,
  cofre: Vault,
  email: Mail,
  google: CircleUser,
  icloud: Apple,
  celular: Smartphone,
  computador: Monitor,
  wifi: Wifi,
  sistema: Globe,
  portal: Megaphone,
  banco: Landmark,
  governo: Building2,
  rede_social: Users,
  outro: KeyRound,
};
const TIPOS = Object.entries(TIPOS_SENHA) as [TipoSenha, string][];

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
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [tipo, setTipo] = useState<TipoSenha | "">("");
  const [dono, setDono] = useState("");
  const [erro, setErro] = useState("");
  const [q, setQ] = useBusca("/senhas");
  const [ed, setEd] = useState<Ficha | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [vistas, setVistas] = useState<Record<string, string>>({});
  const relogios = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const carregar = useCallback(async () => {
    try {
      const j = await chamar<{ senhas: SenhaItem[]; podeApagar: boolean; pessoas?: string[] }>("GET", "/api/senhas");
      setLista(j.senhas);
      setPodeApagar(j.podeApagar);
      setPessoas(j.pessoas ?? []);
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
  const copiarLogin = async (s: SenhaItem) => {
    try {
      await navigator.clipboard.writeText(s.login);
      avisar(`Login de ${s.nome} copiado`);
    } catch {
      avisar("Não consegui copiar", "erro");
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
      const { id, senha, ...d } = ed;
      const dados = { ...d, dono: d.donoTipo === "sarto" ? "" : d.dono };
      if (id) await chamar("PATCH", "/api/senhas", { id, ...dados, senha });
      else await chamar("POST", "/api/senhas", { ...dados, senha });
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
    setApagando(true);
    try {
      await chamar("DELETE", `/api/senhas?id=${ed.id}`);
      esconder(ed.id);
      avisar("Senha apagada");
      setEd(null);
      await carregar();
    } catch (e) {
      avisar((e as Error).message, "erro");
    } finally {
      setApagando(false);
    }
  };

  const vis = lista ? filtrarSenhas(lista, { q, tipo, dono }) : [];
  const donos = lista ? donosNaLista(lista) : [];
  const nova = () => setEd({ nome: "", tipo: "", donoTipo: "sarto", dono: "", login: "", senha: "", obs: "" });
  const faltaNa = (f: Ficha) => [
    !f.nome.trim() && "a que se refere",
    !f.tipo && "tipo",
    f.donoTipo !== "sarto" && !f.dono.trim() && (f.donoTipo === "setor" ? "setor" : "pessoa"),
    !f.id && !f.senha && "senha",
  ];

  return (
    <>
      <Cabecalho
        area="GESTÃO SENHAS"
        titulo="Banco de senhas"
        texto="Portas, alarme, e-mails, celulares e sistemas da Sarto, de cada setor e de cada pessoa. Todos com conta cadastram e veem; quem vê uma senha fica no histórico. Só quem tem permissão apaga."
      >
        <Botao tom="cheio" onClick={nova} disabled={!!erro && !lista}>
          <Plus size={16} /> Nova senha
        </Botao>
      </Cabecalho>

      {erro && !lista && (
        <Vazio
          acao={
            <Botao onClick={carregar} icone={RotateCw}>
              Tentar de novo
            </Botao>
          }
        >
          {erro}
        </Vazio>
      )}
      {!erro && !lista && <Esqueleto linhas={5} />}
      {lista && lista.length === 0 && (
        <Vazio
          acao={
            <Botao onClick={nova} icone={Plus}>
              Cadastrar a primeira
            </Botao>
          }
        >
          Nenhuma senha guardada ainda.
        </Vazio>
      )}
      {lista && lista.length > 0 && (
        <div className="revela space-y-4">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <Busca valor={q} onMuda={setQ} placeholder="Buscar por nome, login ou observação" />
            <select className="campo" aria-label="Filtrar por tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoSenha | "")}>
              <option value="">Todos os tipos</option>
              {TIPOS.filter(([id]) => lista.some((s) => s.tipo === id)).map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </select>
            <select className="campo" aria-label="Filtrar por dono" value={dono} onChange={(e) => setDono(e.target.value)}>
              <option value="">De todos</option>
              {donos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
          {vis.length === 0 && <p className="text-cinza">Nada encontrado com esses filtros.</p>}
          <ul className="space-y-3">
            {vis.map((s) => {
              const vista = vistas[s.id];
              const Icone = ICONE[s.tipo] ?? KeyRound;
              return (
                <li key={s.id} className="rounded-[var(--radius-cartao)] bg-linho p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="flex min-w-0 items-center gap-2 text-[16px] font-semibold">
                      <Icone size={16} aria-hidden className="shrink-0" />
                      <span className="break-words">{s.nome}</span>
                    </h2>
                    <Botao
                      pequeno
                      tom="texto"
                      onClick={() => setEd({ id: s.id, nome: s.nome, tipo: s.tipo, donoTipo: s.donoTipo, dono: s.dono, login: s.login, obs: s.obs, senha: "" })}
                      aria-label={`Editar ${s.nome}`}
                    >
                      <Pencil size={14} aria-hidden /> Editar
                    </Botao>
                  </div>
                  <p className="mt-1 text-[13px] text-cinza">
                    {TIPOS_SENHA[s.tipo] ?? "Outro"} · de {deQuem(s)}
                  </p>
                  {s.login && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[12px] text-cinza">Login</span>
                      <span className="min-w-0 max-w-full break-all text-[14px]">{s.login}</span>
                      <Botao pequeno tom="texto" onClick={() => copiarLogin(s)} aria-label={`Copiar o login de ${s.nome}`}>
                        <Copy size={14} aria-hidden /> Copiar
                      </Botao>
                    </div>
                  )}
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
                <Segurar tom="texto" carregando={apagando} disabled={salvando} aria-label={`Apagar a senha de ${ed.nome}`} onConfirma={() => void apagar()}>
                  Apagar
                </Segurar>
              )}
              <Botao tom="cheio" carregando={salvando} falta={faltaNa(ed)} onClick={salvar}>
                Salvar
              </Botao>
            </>
          )
        }
      >
        {ed && <FichaSenha ed={ed} onMuda={setEd} pessoas={pessoas} />}
      </Gaveta>
    </>
  );
}

function FichaSenha({ ed, onMuda, pessoas }: { ed: Ficha; onMuda: (f: Ficha) => void; pessoas: string[] }) {
  const ids = { nome: useId(), tipo: useId(), donoTipo: useId(), dono: useId(), pessoas: useId(), login: useId(), senha: useId(), obs: useId() };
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
          placeholder="Ex.: porta da frente, e-mail do financeiro, alarme"
          value={ed.nome}
          onChange={(e) => onMuda({ ...ed, nome: e.target.value })}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor={ids.tipo} className="mb-1 block text-[12px] font-medium">
          Tipo
        </label>
        <select id={ids.tipo} className="campo" value={ed.tipo} onChange={(e) => onMuda({ ...ed, tipo: e.target.value as TipoSenha })}>
          <option value="" disabled>
            Escolha o tipo
          </option>
          {TIPOS.map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.donoTipo} className="mb-1 block text-[12px] font-medium">
            De quem é
          </label>
          <select
            id={ids.donoTipo}
            className="campo"
            value={ed.donoTipo}
            onChange={(e) => {
              const donoTipo = e.target.value as DonoSenha;
              onMuda({ ...ed, donoTipo, dono: donoTipo === ed.donoTipo ? ed.dono : "" });
            }}
          >
            {(Object.entries(DONOS_SENHA) as [DonoSenha, string][]).map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
        </div>
        {ed.donoTipo === "setor" && (
          <div>
            <label htmlFor={ids.dono} className="mb-1 block text-[12px] font-medium">
              Setor
            </label>
            <select id={ids.dono} className="campo" value={ed.dono} onChange={(e) => onMuda({ ...ed, dono: e.target.value })}>
              <option value="" disabled>
                Escolha o setor
              </option>
              {SETORES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        )}
        {ed.donoTipo === "pessoa" && (
          <div>
            <label htmlFor={ids.dono} className="mb-1 block text-[12px] font-medium">
              Pessoa
            </label>
            <input
              id={ids.dono}
              className="campo"
              list={ids.pessoas}
              maxLength={LIMITES.dono}
              placeholder="Nome de quem usa"
              value={ed.dono}
              onChange={(e) => onMuda({ ...ed, dono: e.target.value })}
              autoComplete="off"
            />
            <datalist id={ids.pessoas}>
              {pessoas.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>
        )}
      </div>
      <div>
        <label htmlFor={ids.login} className="mb-1 block text-[12px] font-medium">
          Login
        </label>
        <input
          id={ids.login}
          className="campo"
          maxLength={LIMITES.login}
          placeholder="E-mail, usuário ou número, se tiver"
          value={ed.login}
          onChange={(e) => onMuda({ ...ed, login: e.target.value })}
          autoComplete="off"
          spellCheck={false}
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
          placeholder="Telefone de recuperação, se pede código em algum aparelho, quem tem o token…"
          value={ed.obs}
          onChange={(e) => onMuda({ ...ed, obs: e.target.value })}
        />
      </div>
      <Nota>A senha é guardada cifrada no banco da Sarto; o login não. Ver ou copiar uma senha fica no histórico com o seu nome.</Nota>
    </div>
  );
}
