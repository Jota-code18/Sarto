"use client";
import { createStore, del, get as lerIdb, set as gravarIdb } from "idb-keyval";
import { create } from "zustand";
import { type PersistStorage, persist, type StorageValue } from "zustand/middleware";
import { copiaLocal, type Loja } from "./copiaLocal";
import { CHAVE_FILA, guardarFila, lerFila } from "./filaGuardada";
import { limparFiltros } from "./filtros";
import { limparRascunhos } from "./rascunho";
import { subirArquivosLocais } from "./arquivos";
import { agora } from "./datas";
import { dadosVazios, semExemplos } from "./base";
import { novoId } from "./formato";
import { posso } from "./permissao";
import { PERFIS, REGRAS } from "./regras";
import {
  type Atividade,
  aplicarMudancas,
  COLECOES_BANCO,
  type Mudancas,
  montarDados,
  motivoDaFalha,
  type Op,
  type Registro,
  juntarPorId,
  soNoNavegador,
  vaiProBanco,
} from "./sincronia";
import type { Anuncio, Colecao, Dados, Feito, Perfil, Regras, Sessao } from "./tipos";

/**
 * O único ponto de gravação do painel. As telas mudam o estado aqui; com o banco da Sarto ligado,
 * cada mudança entra numa fila e sobe para /api/dados. O navegador guarda uma cópia para abrir
 * rápido. Sem o banco, tudo fica só neste navegador, como no começo do MVP.
 */
type EstadoBanco = "conectando" | "local" | "ligado" | "erro";
interface Estado {
  dados: Dados;
  regras: Regras;
  perfil: Perfil;
  usuarioId: string | null;
  /** com o login ligado: quem entrou, vindo do servidor. Manda no perfil e no nome. */
  sessao: Sessao | null;
  /** e-mail de quem entrou por último neste navegador: outra pessoa entrando não herda a cópia */
  dono: string | null;
  aviso: { texto: string; tom: "ok" | "erro" | "dica"; n: number; desfazer?: () => void } | null;
  banco: EstadoBanco;
  /** até quando esta cópia está em dia com o banco; a próxima leitura pede só o que veio depois */
  marca: string | null;
  conectar: () => Promise<void>;
  salvar: <C extends Colecao>(c: C, item: Dados[C][number]) => void;
  mudar: <C extends Colecao>(c: C, id: string, p: Partial<Dados[C][number]>) => void;
  remover: (c: Colecao, id: string) => void;
  varios: <C extends Colecao>(c: C, itens: Dados[C][number][]) => void;
  setRegras: (p: Partial<Regras>) => void;
  setPerfil: (p: Perfil) => void;
  setUsuario: (id: string) => void;
  setSessao: (s: Sessao | null) => void;
  /** dica: orientação de uso, sem ser sucesso nem erro; desfazer: o aviso ganha o botão Desfazer (e Ctrl+Z) */
  avisar: (texto: string, tom?: "ok" | "erro" | "dica", desfazer?: () => void) => void;
  registrar: (area: string, texto: string) => void;
  feito: () => Feito;
  apagarTudo: () => void;
  importar: (j: unknown) => boolean;
}

/** Quem está usando: a pessoa cadastrada ou, sem cadastro, o nome do perfil */
export const nomeAtual = (s: Pick<Estado, "dados" | "usuarioId" | "perfil"> & { sessao?: Sessao | null }) =>
  s.sessao?.nome ?? s.dados.usuarios.find((u) => u.id === s.usuarioId)?.nome ?? PERFIS[s.perfil].nome;

type ComId = { id: string };
const MAX_LOGS = 400;
const VERSAO = 4;
/** Varreduras já trazidas; esquecer faz o painel trazer de novo */
// -3: até 11/12/2026 a varredura lida ficava só no aparelho; cada um lê de novo e sobe ao banco
export const CHAVE_COLETAS = "sarto-coletas-lidas-3";
const relerColetas = () => localStorage.removeItem(CHAVE_COLETAS);

// ---- fila para o banco ----
/** Este navegador já entregou ao banco o que tinha só aqui */
const CHAVE_CONECTADO = "sarto-banco-conectado";
/**
 * Este navegador já conferiu os anúncios da varredura com o banco. Até 11/12/2026 a varredura lida
 * ficava só no aparelho, e a releitura comparava com a cópia local: o que já estava nela não subia.
 * Na primeira leitura depois desta versão, o que só existe aqui sobe uma vez.
 */
const CHAVE_ANUNCIOS = "sarto-anuncios-conferidos-1";
let fila: Op[] = [];
let atividades: { area: string; texto: string }[] = [];
let relogio: ReturnType<typeof setTimeout> | undefined;
let enviando = false;
let marcarConectado = false;
/** o que está indo agora: só sai do aparelho quando o banco confirma */
let emVoo: { ops: Op[]; ativ: { area: string; texto: string }[] } = { ops: [], ativ: [] };
let filaRecuperada = false;

/** Copia a fila para o aparelho a cada mudança (ver filaGuardada.ts) */
function guardar() {
  if (typeof localStorage === "undefined") return;
  guardarFila(localStorage, { dono: useSarto.getState().dono, ops: [...emVoo.ops, ...fila], atividades: [...emVoo.ativ, ...atividades] });
}
/** Na abertura: o que ficou sem subir da última vez volta para a fila */
function recuperarFila() {
  if (filaRecuperada || typeof localStorage === "undefined") return;
  filaRecuperada = true;
  const f = lerFila<Op, { area: string; texto: string }>(localStorage, useSarto.getState().dono);
  if (!f) return;
  fila = [...f.ops, ...fila];
  atividades = [...f.atividades, ...atividades];
}

const agendar = (ms = 400) => {
  clearTimeout(relogio);
  relogio = setTimeout(() => void enviar(), ms);
};

/** Até quantas mudanças vão num pedido: a Vercel recebe até 4,5 MB */
const POR_PEDIDO = 200;
/** Manda a fila em partes. Se falhar, o que não foi volta e tenta de novo em 15 segundos. */
export async function enviar(aoSair = false) {
  const s = useSarto.getState();
  if (s.banco === "local" || s.banco === "conectando" || enviando || (!fila.length && !atividades.length)) return;
  enviando = true;
  const ops = fila.slice(0, POR_PEDIDO);
  const ativ = atividades;
  fila = fila.slice(POR_PEDIDO);
  atividades = [];
  emVoo = { ops, ativ };
  let status: number | null = null;
  try {
    const r = await fetch("/api/dados", {
      method: "POST",
      keepalive: aoSair,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ops, atividades: ativ, quem: nomeAtual(s) }),
    });
    status = r.status;
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json().catch(() => ({}))) as { recusadas?: number; confirmar?: number };
    if (j.recusadas) {
      s.avisar(`${j.recusadas === 1 ? "1 mudança não foi gravada" : `${j.recusadas} mudanças não foram gravadas`}: seu perfil não pode mudar isso.`, "erro");
      // a cópia deste navegador ficou com o que o banco recusou: a próxima leitura é completa e desfaz
      useSarto.setState({ marca: null });
    }
    if (j.confirmar) {
      s.avisar("O Pix do repasse não mudou: a senha não foi confirmada a tempo. Abra o contrato, mude de novo e confirme.", "erro");
      useSarto.setState({ marca: null });
    }
    if (marcarConectado && !fila.length) {
      localStorage.setItem(CHAVE_CONECTADO, "1");
      marcarConectado = false;
    }
    if (useSarto.getState().banco === "erro") useSarto.setState({ banco: "ligado" });
  } catch {
    fila = [...ops, ...fila];
    atividades = [...ativ, ...atividades];
    if (useSarto.getState().banco !== "erro") {
      useSarto.setState({ banco: "erro" });
      s.avisar(motivoDaFalha(status), "erro");
    }
    clearTimeout(relogio);
    relogio = setTimeout(() => void enviar(), 15000);
  } finally {
    enviando = false;
    emVoo = { ops: [], ativ: [] };
    guardar();
    if ((fila.length || atividades.length) && useSarto.getState().banco === "ligado") agendar();
  }
}

/** Com login, o que o perfil grava; sem login, o painel age como sócio */
const gravaNoBanco = (sessao: Sessao | null) => (colecao: string) => !sessao || posso(sessao, colecao, true);

/** Põe na fila, se a coleção vai para o banco e o perfil grava nela. Leads não vão: moram no JetImob. */
function mandar(ops: Op[]) {
  const s = useSarto.getState();
  if (s.banco === "local") return;
  const grava = gravaNoBanco(s.sessao);
  const vao = ops.filter((o) => vaiProBanco(o.colecao) && grava(o.colecao));
  if (!vao.length) return;
  fila.push(...vao);
  guardar();
  agendar();
}
const salvarOp = (colecao: string, item: unknown): Op => ({ colecao, op: "salvar", id: (item as ComId).id, dados: item as Record<string, unknown> });
const regrasOp = (regras: Regras): Op => ({ colecao: "config", op: "salvar", id: "regras", dados: regras as unknown as Record<string, unknown> });

/** Repete sobre o que veio do banco as mudanças feitas enquanto ele carregava */
function aplicar(d: Dados, ops: Op[]): Dados {
  const n = { ...d } as unknown as Record<string, ComId[]>;
  for (const o of ops) {
    if (o.colecao === "config") continue;
    const lista = n[o.colecao] ?? [];
    n[o.colecao] = o.op === "remover" ? lista.filter((x) => x.id !== o.id) : [o.dados as unknown as ComId, ...lista.filter((x) => x.id !== o.id)];
  }
  return n as unknown as Dados;
}

/** Completa dados salvos por versões anteriores do painel */
function completar(d: Partial<Dados>): Partial<Dados> {
  return {
    ...d,
    anuncios: (d.anuncios ?? []).map((a: Anuncio) => ({ ...a, cidade: a.cidade ?? "Anápolis", codAnunciante: a.codAnunciante ?? "", primeiraVez: a.primeiraVez ?? a.vistoEm })),
  };
}

// ---- cópia deste navegador (ver copiaLocal.ts) ----
let lojaIdb: Loja | null | undefined;
function loja(): Loja | null {
  if (lojaIdb !== undefined) return lojaIdb;
  if (typeof indexedDB === "undefined") {
    lojaIdb = null;
    return null;
  }
  const s = createStore("sarto-copia", "copia");
  lojaIdb = { ler: (k) => lerIdb(k, s), gravar: (k, v) => gravarIdb(k, v, s), apagar: (k) => del(k, s) };
  return lojaIdb;
}
/** Outra aba do painel gravou: esta relê, para não sobrescrever com uma cópia velha */
const canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("sarto-painel");
export function aoMudarEmOutraAba(fazer: () => void) {
  if (!canal) return () => {};
  canal.addEventListener("message", fazer);
  return () => canal.removeEventListener("message", fazer);
}
/** o que a cópia guarda: o resto (sessão, aviso, estado do banco) nasce de novo a cada abertura */
type Guardado = Pick<Estado, "dados" | "regras" | "perfil" | "usuarioId" | "marca" | "dono">;
const copia = copiaLocal<StorageValue<Guardado>>(loja, () => (typeof localStorage === "undefined" ? null : localStorage), {
  // avisa quando o navegador fica sem espaço, em vez de derrubar a tela
  semEspaco: () => setTimeout(() => useSarto.getState().avisar("Sem espaço neste navegador: a última mudança não foi salva aqui. Ela segue na fila para o banco.", "erro")),
  gravou: () => canal?.postMessage(1),
});
const guarda: PersistStorage<Guardado> = copia;
// a página vai sumir (recarregar, trocar de endereço, fechar, ir para o fundo): o que falta gravar vai já
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => copia.salvarAgora());
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && copia.salvarAgora());
}

export const useSarto = create<Estado>()(
  persist<Estado, [], [], Guardado>(
    (set, get) => ({
      dados: dadosVazios(),
      regras: REGRAS,
      perfil: "socios",
      usuarioId: null,
      sessao: null,
      dono: null,
      aviso: null,
      banco: "conectando",
      marca: null,
      salvar: (c, item) => {
        set((s) => {
          const lista = s.dados[c] as ComId[];
          const it = item as ComId;
          const nova = lista.some((x) => x.id === it.id) ? lista.map((x) => (x.id === it.id ? it : x)) : [it, ...lista];
          return { dados: { ...s.dados, [c]: nova } };
        });
        mandar([salvarOp(c, item)]);
      },
      mudar: (c, id, p) => {
        set((s) => ({
          dados: { ...s.dados, [c]: (s.dados[c] as ComId[]).map((x) => (x.id === id ? { ...x, ...p } : x)) },
        }));
        const it = (get().dados[c] as ComId[]).find((x) => x.id === id);
        if (it) mandar([salvarOp(c, it)]);
      },
      remover: (c, id) => {
        set((s) => ({ dados: { ...s.dados, [c]: (s.dados[c] as ComId[]).filter((x) => x.id !== id) } }));
        mandar([{ colecao: c, op: "remover", id }]);
      },
      varios: (c, itens) => {
        set((s) => ({ dados: { ...s.dados, [c]: juntarPorId(s.dados[c] as ComId[], itens as ComId[]) } }));
        mandar(itens.map((it) => salvarOp(c, it)));
      },
      setRegras: (p) => {
        set((s) => ({ regras: { ...s.regras, ...p } }));
        mandar([regrasOp(get().regras)]);
      },
      // com login, o perfil é o da conta: o menu não troca
      setPerfil: (perfil) => set((s) => (s.sessao ? {} : { perfil, usuarioId: null })),
      setSessao: (sessao) =>
        set((s) => {
          if (!sessao) return { sessao: null };
          const base = { sessao, perfil: sessao.perfil, usuarioId: null, dono: sessao.email };
          if (s.dono === sessao.email) return base;
          // outra pessoa neste navegador, ou o primeiro login depois do painel aberto: some a cópia
          // e a fila de antes, e o banco manda só o que esta pessoa pode ver. Leads do aparelho
          // ficam no primeiro login (ainda não foram para o JetImob); de outra pessoa, não.
          fila = [];
          atividades = [];
          localStorage.removeItem(CHAVE_FILA);
          relerColetas();
          return { ...base, dados: { ...dadosVazios(), leads: s.dono ? [] : s.dados.leads }, marca: null };
        }),
      setUsuario: (id) =>
        set((s) => {
          const u = s.sessao ? undefined : s.dados.usuarios.find((x) => x.id === id && x.ativo);
          return u ? { usuarioId: u.id, perfil: u.perfil } : {};
        }),
      avisar: (texto, tom = "ok", desfazer) => set({ aviso: { texto, tom, n: Date.now(), desfazer } }),
      registrar: (area, texto) => {
        set((s) => ({
          dados: {
            ...s.dados,
            logs: [{ id: novoId(), em: agora(), quem: nomeAtual(s), area, texto }, ...s.dados.logs].slice(0, MAX_LOGS),
          },
        }));
        if (get().banco !== "local") {
          atividades.push({ area, texto });
          agendar();
        }
      },
      feito: () => ({ em: agora(), por: nomeAtual(get()) }),
      apagarTudo: () => {
        relerColetas();
        set({ dados: dadosVazios(), marca: null });
        // com o banco, apaga só a cópia deste navegador e lê de novo: o banco não se apaga daqui
        if (get().banco !== "local") void get().conectar();
      },
      importar: (j) => {
        const b = j as { app?: string; dados?: Partial<Dados>; regras?: Partial<Regras>; modo?: string };
        if (b?.app !== "sarto-painel" || !b.dados || typeof b.dados !== "object") return false;
        const base = dadosVazios();
        // só aceita coleções conhecidas e que sejam lista
        for (const k of Object.keys(base) as Colecao[]) if (Array.isArray(b.dados[k])) (base as unknown as Record<string, unknown>)[k] = b.dados[k];
        Object.assign(base, completar(base));
        relerColetas();
        set({ dados: b.modo === "demo" ? semExemplos(base) : base, regras: { ...REGRAS, ...b.regras } });
        const d = get().dados as unknown as Record<string, ComId[]>;
        mandar([...COLECOES_BANCO.flatMap((c) => (d[c] ?? []).map((it) => salvarOp(c, it))), regrasOp(get().regras)]);
        return true;
      },
      conectar: async () => {
        // o que não subiu antes de a aba fechar volta para a fila e é reaplicado sobre o que vier do banco
        recuperarFila();
        // não lê por cima de mudanças que ainda não subiram
        if (enviando || (get().banco === "ligado" && (fila.length || atividades.length))) return;
        const primeira = !localStorage.getItem(CHAVE_CONECTADO);
        const conferirAnuncios = !localStorage.getItem(CHAVE_ANUNCIOS);
        const marca = primeira || conferirAnuncios ? null : get().marca;
        let j: { ligado?: boolean; parcial?: boolean; registros?: Registro[]; removidos?: Mudancas["removidos"]; atividades?: Atividade[]; marca?: string };
        try {
          const r = await fetch(marca ? `/api/dados?desde=${encodeURIComponent(marca)}` : "/api/dados", { cache: "no-store" });
          if (!r.ok) throw new Error(String(r.status));
          j = await r.json();
        } catch {
          // a tela segue com a cópia deste navegador; tenta de novo na próxima leitura
          if (get().banco !== "local") set({ banco: "erro" });
          return;
        }
        if (!j.ligado) {
          fila = [];
          atividades = [];
          guardar();
          set({ banco: "local" });
          return;
        }
        if (j.parcial) {
          // só o que mudou desde a última leitura: poucos bytes em vez do banco inteiro
          const m = aplicarMudancas(get().dados, { registros: j.registros ?? [], removidos: j.removidos ?? [], atividades: j.atividades ?? [] });
          set({ dados: aplicar(m.dados, fila), regras: m.regras ? { ...REGRAS, ...m.regras } : get().regras, banco: "ligado", marca: j.marca ?? marca });
          agendar(0);
          return;
        }
        let local = get().dados;
        if (primeira) {
          // arquivos que só existem aqui sobem antes, para os cadastros já apontarem para o banco
          const troca = await subirArquivosLocais().catch(() => new Map<string, string>());
          if (troca.size) {
            let txt = JSON.stringify(local);
            for (const [velha, nova] of troca) txt = txt.replaceAll(`"${velha}"`, `"${nova}"`);
            local = JSON.parse(txt);
          }
        }
        const { dados: doBanco, regras } = montarDados(j.registros ?? [], j.atividades ?? []);
        // só sobe o que o perfil grava: o resto o banco recusaria
        const grava = gravaNoBanco(get().sessao);
        const sobe = primeira ? soNoNavegador(local, doBanco, grava) : conferirAnuncios ? soNoNavegador({ anuncios: local.anuncios }, doBanco, grava) : [];
        if (primeira && !regras) sobe.push(regrasOp(get().regras));
        const novo = { ...local } as unknown as Record<string, unknown[]>;
        for (const c of COLECOES_BANCO) novo[c] = [...((doBanco[c] as unknown[]) ?? []), ...sobe.flatMap((o) => (o.colecao === c && o.op === "salvar" ? [o.dados] : []))];
        novo.logs = doBanco.logs ?? [];
        set({ dados: aplicar(novo as unknown as Dados, fila), regras: regras ? { ...REGRAS, ...regras } : get().regras, banco: "ligado", marca: j.marca ?? null });
        if (conferirAnuncios) localStorage.setItem(CHAVE_ANUNCIOS, "1");
        if (sobe.length) {
          fila = [...sobe, ...fila];
          guardar();
        }
        if (primeira) {
          marcarConectado = true;
          if (!fila.length && !atividades.length) {
            localStorage.setItem(CHAVE_CONECTADO, "1");
            marcarConectado = false;
          }
        }
        agendar(0);
      },
    }),
    {
      name: "sarto-painel",
      version: VERSAO,
      storage: guarda,
      migrate: (salvo, versao) => {
        const { modo, ...g } = (salvo ?? {}) as Partial<Estado> & { modo?: string };
        // até a versão 3 a varredura cortava abaixo de R$ 1 milhão
        if (versao < 4 && g.regras?.padraoPrecoMin === 1_000_000) g.regras = { ...g.regras, padraoPrecoMin: 0 };
        return (modo === "demo" ? { ...g, dados: semExemplos(g.dados ?? {}) } : g) as Estado;
      },
      skipHydration: true,
      // a marca vai junto com a cópia: se a cópia se perde, a próxima leitura volta a ser completa
      partialize: (s) => ({ dados: s.dados, regras: s.regras, perfil: s.perfil, usuarioId: s.usuarioId, marca: s.marca, dono: s.dono }),
      merge: (salvo, atual) => {
        const g = (salvo ?? {}) as Partial<Estado>;
        return {
          ...atual,
          ...g,
          dados: { ...atual.dados, ...completar(g.dados ?? {}) },
          regras: { ...atual.regras, ...(g.regras ?? {}) },
        };
      },
    },
  ),
);

export function exportarTudo() {
  const { dados, regras } = useSarto.getState();
  return JSON.stringify({ app: "sarto-painel", versao: VERSAO, em: agora(), dados, regras }, null, 1);
}

export const acao = () => useSarto.getState();

/** Leads que ainda não foram para o JetImob: moram só neste aparelho */
export const leadsSoAqui = () => useSarto.getState().dados.leads.filter((l) => !l.noJetimob).length;

/** Ao sair com login: sobe o que falta e apaga a cópia deste navegador, para a próxima pessoa não ver */
export async function esquecerEsteAparelho() {
  await enviar(true);
  fila = [];
  atividades = [];
  localStorage.removeItem(CHAVE_FILA);
  limparRascunhos(localStorage);
  limparFiltros(localStorage);
  relerColetas();
  // a sessão fica até a página sair: zerá-la aqui desmontaria o botão Sair antes de ele enviar o pedido
  useSarto.setState({ dados: dadosVazios(), marca: null, dono: null });
}
