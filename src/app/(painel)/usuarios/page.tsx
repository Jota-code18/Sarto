"use client";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Formulario, type GrupoDef } from "@/componentes/formulario";
import { useBusca } from "@/componentes/busca";
import { Botao, Busca, Cabecalho, Cartao, Esqueleto, Gaveta, Nota, Selo, Vazio } from "@/componentes/ui";
import { emailValido } from "@/lib/contas";
import { ACESSOS, senhaFraca } from "@/lib/permissao";
import { PERFIS } from "@/lib/regras";
import { useSarto } from "@/lib/store";
import { MENU, vePagina } from "@/lib/telas";
import type { Perfil } from "@/lib/tipos";
import { bate } from "@/lib/busca";

/** Conta como o servidor devolve (tabela usuarios do Supabase) */
interface Conta {
  id: string;
  nome: string;
  email: string;
  tel: string;
  perfil: Perfil;
  acessos: string[];
  ativo: boolean;
  trocar_senha: boolean;
}
/** O que a tela edita: o acesso ao financeiro vira uma caixa de marcar */
interface Ficha {
  id?: string;
  nome: string;
  email: string;
  tel: string;
  perfil: Perfil;
  financeiro: boolean;
  ativo: boolean;
}

const LISTA = Object.keys(PERFIS) as Perfil[];
const fichaNova = (): Ficha => ({ nome: "", email: "", tel: "", perfil: "corretor", financeiro: false, ativo: true });
const daConta = (c: Conta): Ficha => ({ id: c.id, nome: c.nome, email: c.email, tel: c.tel ?? "", perfil: c.perfil, financeiro: c.acessos.includes("financeiro"), ativo: c.ativo });
const pedido = (f: Ficha) => ({ nome: f.nome, email: f.email, tel: f.tel, perfil: f.perfil, acessos: f.financeiro ? ["financeiro"] : [] });

function grupos(nova: boolean, perfis: Perfil[]): GrupoDef[] {
  return [
    {
      grupo: "",
      campos: [
        { k: "nome", nome: "Nome", col: 6, obrigatorio: true },
        ...(nova ? [{ k: "email", nome: "E-mail", tipo: "email" as const, col: 3 as const, obrigatorio: true, dica: "É com ele que a pessoa entra" }] : []),
        { k: "tel", nome: "WhatsApp", tipo: "tel", col: nova ? 3 : 6 },
        { k: "perfil", nome: "Perfil", tipo: "opcoes", col: 3, opcoes: perfis.map((p) => ({ id: p, nome: PERFIS[p].area })) },
        { k: "financeiro", nome: `Vê ${ACESSOS.financeiro.toLowerCase()}`, tipo: "sim", col: 3, dica: "Sócios e administrativo já veem" },
        ...(nova ? [] : [{ k: "ativo", nome: "Pode entrar no painel", tipo: "sim" as const, col: 3 as const }]),
      ],
    },
  ];
}

async function chamar(metodo: "POST" | "PATCH", corpo: unknown) {
  const r = await fetch("/api/conta/usuarios", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as { erro?: string; feitas?: string[]; repetidas?: string[] };
  if (!r.ok) throw new Error(j.erro ?? "Não consegui salvar");
  return j;
}

function CampoSenha({ valor, onMuda, rotulo }: { valor: string; onMuda: (v: string) => void; rotulo: string }) {
  return (
    <label className="block text-[13px] font-medium">
      {rotulo}
      <input type="password" autoComplete="new-password" minLength={10} maxLength={72} className="campo mt-1.5" value={valor} onChange={(e) => onMuda(e.target.value)} />
      <span className="mt-1 block font-normal text-cinza">Pelo menos 10 caracteres. A pessoa troca no primeiro acesso.</span>
    </label>
  );
}

/** Sem ninguém cadastrado: cria todas as contas de uma vez, com a mesma senha inicial */
function PrimeirasContas() {
  const [linhas, setLinhas] = useState<Ficha[]>([{ ...fichaNova(), perfil: "socios" }]);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  const [feito, setFeito] = useState<string[] | null>(null);
  const muda = (i: number, p: Partial<Ficha>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...p } : l)));

  if (feito)
    return (
      <Cartao titulo="Contas criadas">
        <p>
          {feito.length} contas criadas. O login por pessoa está ligado: a partir de agora, cada um entra com o próprio e-mail e a senha inicial, e troca a senha no primeiro
          acesso.
        </p>
        <Link href="/entrar" className="mt-4 inline-flex min-h-11 items-center underline underline-offset-4">
          Entrar com a minha conta
        </Link>
      </Cartao>
    );

  const enviar = async () => {
    const ruim = linhas.findIndex((l) => !l.nome.trim() || !emailValido(l.email.trim().toLowerCase()));
    if (ruim >= 0) return setErro(`Confira o nome e o e-mail da linha ${ruim + 1}.`);
    if (!linhas.some((l) => l.perfil === "socios")) return setErro("Inclua pelo menos um sócio: é quem administra as contas.");
    const fraca = senhaFraca(senha);
    if (fraca) return setErro(fraca);
    setIndo(true);
    setErro("");
    try {
      const j = await chamar("POST", { contas: linhas.map(pedido), senha });
      setFeito(j.feitas ?? []);
    } catch (x) {
      setErro((x as Error).message);
    } finally {
      setIndo(false);
    }
  };

  return (
    <Cartao titulo="Criar as contas da equipe">
      <p className="mb-4 text-[13px] text-cinza">
        Ninguém tem conta ainda, então o painel está aberto. Cadastre todos de uma vez: assim que salvar, o painel passa a pedir e-mail e senha.
      </p>
      <ul className="space-y-4">
        {linhas.map((l, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: linhas novas, sem id ainda
          <li key={i} className="grid gap-2 rounded-2xl border border-linha p-3 sm:grid-cols-[1fr_1fr]">
            <label className="text-[13px] font-medium">
              Nome
              <input className="campo mt-1" value={l.nome} onChange={(e) => muda(i, { nome: e.target.value })} />
            </label>
            <label className="text-[13px] font-medium">
              E-mail
              <input className="campo mt-1" type="email" value={l.email} onChange={(e) => muda(i, { email: e.target.value })} />
            </label>
            <label className="text-[13px] font-medium">
              Perfil
              <select className="campo mt-1" value={l.perfil} onChange={(e) => muda(i, { perfil: e.target.value as Perfil })}>
                {LISTA.map((p) => (
                  <option key={p} value={p}>
                    {PERFIS[p].area}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end justify-between gap-2">
              <label className="flex min-h-11 items-center gap-2 text-[13px]">
                <input type="checkbox" className="size-5" checked={l.financeiro} onChange={(e) => muda(i, { financeiro: e.target.checked })} />
                Vê financeiro e RH
              </label>
              {linhas.length > 1 && (
                <Botao tom="texto" pequeno aria-label={`Tirar a linha ${i + 1}`} onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}>
                  <Trash2 size={16} />
                </Botao>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Botao className="mt-3" onClick={() => setLinhas([...linhas, fichaNova()])}>
        <Plus size={16} /> Mais uma pessoa
      </Botao>
      <div className="mt-5 max-w-sm">
        <CampoSenha valor={senha} onMuda={setSenha} rotulo="Senha inicial de todos" />
      </div>
      {erro && (
        <p role="alert" className="mt-3 text-[13px] text-erro">
          {erro}
        </p>
      )}
      <Botao tom="cheio" className="mt-4" disabled={indo} onClick={enviar}>
        {indo ? "Criando…" : `Criar ${linhas.length} ${linhas.length === 1 ? "conta" : "contas"}`}
      </Botao>
    </Cartao>
  );
}

export default function Usuarios() {
  const sessao = useSarto((s) => s.sessao);
  const avisar = useSarto((s) => s.avisar);
  const [estado, setEstado] = useState<{ login: boolean; contas: Conta[] } | { erro: string } | null>(null);
  const [f, setF] = useState<Ficha | null>(null);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  const souSocio = !sessao || sessao.perfil === "socios";
  const perfis = souSocio ? LISTA : LISTA.filter((p) => p !== "socios");

  const ler = useCallback(async () => {
    try {
      const r = await fetch("/api/conta/usuarios", { cache: "no-store" });
      const j = await r.json();
      setEstado(r.ok ? j : { erro: j.erro ?? "Não consegui ler as contas" });
    } catch {
      setEstado({ erro: "Sem conexão com o servidor" });
    }
  }, []);
  useEffect(() => void ler(), [ler]);

  const abrir = (x: Ficha | null) => {
    setF(x);
    setSenha("");
    setErro("");
  };
  const salvar = async () => {
    if (!f) return;
    if (senha && senhaFraca(senha)) return setErro(senhaFraca(senha) ?? "");
    if (!f.id && !senha) return setErro("Digite a senha inicial.");
    setIndo(true);
    setErro("");
    try {
      if (f.id)
        await chamar("PATCH", { id: f.id, nome: f.nome, tel: f.tel, perfil: f.perfil, acessos: f.financeiro ? ["financeiro"] : [], ativo: f.ativo, ...(senha ? { senha } : {}) });
      else {
        const j = await chamar("POST", { ...pedido(f), senha });
        if (j.repetidas?.length) throw new Error("Já existe uma conta com este e-mail.");
      }
      avisar(f.id ? "Conta salva" : "Conta criada. A pessoa troca a senha no primeiro acesso.");
      abrir(null);
      await ler();
    } catch (x) {
      setErro((x as Error).message);
    } finally {
      setIndo(false);
    }
  };

  const todas = estado && "contas" in estado ? estado.contas : [];
  const [q, setQ] = useBusca("/usuarios");
  const contas = todas.filter((x) => bate(q, x.nome, x.email, PERFIS[x.perfil]?.area, x.perfil));
  const ligado = !!estado && "login" in estado && estado.login;

  return (
    <>
      <Cabecalho area="GESTÃO USUÁRIOS" titulo="Usuários" texto="Quem entra no painel, com qual perfil, e o que cada perfil vê.">
        {ligado && (
          <Botao tom="cheio" onClick={() => abrir(fichaNova())}>
            <Plus size={16} /> Nova conta
          </Botao>
        )}
      </Cabecalho>
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0">
          {!estado ? (
            <Esqueleto linhas={3} />
          ) : "erro" in estado ? (
            <Nota tom="erro">{estado.erro}. As contas ficam no banco da Sarto; sem ele ligado, o painel usa a troca de perfil no menu.</Nota>
          ) : !estado.login ? (
            <PrimeirasContas />
          ) : todas.length === 0 ? (
            <Vazio>Ninguém cadastrado.</Vazio>
          ) : (
            <>
              <div className="mb-3">
                <Busca valor={q} onMuda={setQ} placeholder="Nome, e-mail ou área" />
              </div>
              {contas.length === 0 && <Vazio>Ninguém com “{q}”.</Vazio>}
              <ul className="divide-y divide-linha border-y border-linha">
                {contas.map((x) => (
                  <li key={x.id}>
                    <button
                      type="button"
                      onClick={() => abrir(daConta(x))}
                      className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[var(--radius-cartao)] py-2.5 text-left hover:bg-linho"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{x.nome}</span>
                        <span className="block break-words text-[13px] text-cinza">{x.email}</span>
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        <Selo>{PERFIS[x.perfil]?.area ?? x.perfil}</Selo>
                        {x.acessos.includes("financeiro") && <Selo tom="ok">Financeiro</Selo>}
                        {x.trocar_senha && x.ativo && <Selo tom="alerta">Senha inicial</Selo>}
                        {!x.ativo && <Selo tom="erro">Sem acesso</Selo>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <Cartao titulo="O que cada perfil vê" className="self-start">
          <ul className="divide-y divide-linha">
            {LISTA.map((p) => {
              const telas = MENU.flatMap((g) => g.itens).filter((i) => vePagina(p, [], i));
              return (
                <li key={p}>
                  <details>
                    <summary className="flex min-h-11 items-center justify-between gap-3">
                      <span className="font-medium">{PERFIS[p].area}</span>
                      <span className="text-[13px] tabular-nums text-cinza">{telas.length} seções</span>
                    </summary>
                    <p className="pb-3 text-[13px] text-cinza">{telas.map((i) => i.nome).join(", ")}</p>
                  </details>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[12px] text-cinza">Quem tem a marca “vê financeiro e RH” ganha também Financeiro e Custos, em qualquer perfil.</p>
        </Cartao>
      </div>
      <Gaveta
        aberta={!!f}
        titulo={f?.id ? f.nome : "Nova conta"}
        sub={f?.id ? f.email : undefined}
        onFecha={() => abrir(null)}
        rodape={
          f && (
            <Botao tom="cheio" carregando={indo} falta={[!f.nome.trim() && "nome", !f.id && !emailValido(f.email.trim().toLowerCase()) && "e-mail válido"]} onClick={salvar}>
              {f.id ? "Salvar conta" : "Criar conta"}
            </Botao>
          )
        }
      >
        {f && (
          <>
            <Formulario grupos={grupos(!f.id, f.perfil === "socios" ? LISTA : perfis)} valor={f} onMuda={setF} />
            <div className="mt-5">
              <CampoSenha valor={senha} onMuda={setSenha} rotulo={f.id ? "Nova senha inicial (só se a pessoa esqueceu e não recebe o e-mail)" : "Senha inicial"} />
            </div>
            {erro && (
              <div className="mt-4">
                <Nota tom="erro">{erro}</Nota>
              </div>
            )}
          </>
        )}
      </Gaveta>
    </>
  );
}
