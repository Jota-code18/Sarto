"use client";
import { RotateCcw } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { apagarRascunho, chaveRascunho, guardarRascunho, lerRascunho, mesmoConteudo, type Rascunho } from "@/lib/rascunho";
import { Botao, Nota } from "./ui";

const quando = (em: number) => new Date(em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", " às");

/** cadastro novo ganha outro id cada vez que a gaveta abre: o rascunho dele fica em "novo" */
const NOVO = "novo";

/**
 * Guarda no aparelho o que está sendo preenchido na gaveta e, ao abrir de novo o mesmo cadastro,
 * oferece recuperar. O rascunho sai quando o cadastro é salvo (a versão gravada muda) ou descartado.
 *
 * `ed`: o que a gaveta mostra, com `id`. `gravados`: a coleção onde ele é salvo. Devolve o aviso
 * para pôr no topo da gaveta.
 */
export function useRascunho<T extends { id: string }>(tipo: string, ed: T | null, setEd: (v: T) => void, gravados: readonly T[]): ReactNode {
  /** o último cadastro aberto: salvar e fechar a gaveta costumam vir juntos */
  const [ultimo, setUltimo] = useState<string | null>(null);
  const idAlvo = ed?.id ?? ultimo;
  const salvo = idAlvo ? (gravados.find((x) => x.id === idAlvo) ?? null) : null;
  const chave = ed ? chaveRascunho(tipo, salvo ? ed.id : NOVO) : null;
  /** como a gaveta abriu: só o que mudou depois vira rascunho */
  const inicial = useRef<{ id: string | null; valor: unknown }>({ id: null, valor: null });
  /** a versão gravada quando a gaveta abriu, para saber quando foi salva */
  const gravado = useRef<{ id: string | null; valor: unknown }>({ id: null, valor: null });
  const [achado, setAchado] = useState<Rascunho<T> | null>(null);

  // abriu outro cadastro: lembra como ele estava e procura rascunho dele
  useEffect(() => {
    if (!chave || !ed) {
      inicial.current = { id: null, valor: null };
      setAchado(null);
      return;
    }
    if (inicial.current.id === ed.id) return;
    inicial.current = { id: ed.id, valor: ed };
    gravado.current = { id: ed.id, valor: salvo };
    setUltimo(ed.id);
    const r = lerRascunho<T>(localStorage, chave, Date.now());
    setAchado(r && !mesmoConteudo(r.valor, ed) ? r : null);
  }, [chave, ed, salvo]);

  // foi salvo (mesmo que a gaveta tenha fechado junto): o rascunho cumpriu o papel
  useEffect(() => {
    if (!idAlvo || gravado.current.id !== idAlvo || mesmoConteudo(salvo, gravado.current.valor)) return;
    // gravou só uma parte (o card mudou de coluna na lista, outra pessoa salvou): o que está na tela ainda é rascunho
    if (ed && ed.id === idAlvo && salvo && gravado.current.valor && !mesmoConteudo(ed, salvo)) {
      gravado.current = { id: idAlvo, valor: salvo };
      guardarRascunho(localStorage, chaveRascunho(tipo, idAlvo), ed, Date.now());
      return;
    }
    apagarRascunho(localStorage, chaveRascunho(tipo, idAlvo));
    if (!gravado.current.valor) apagarRascunho(localStorage, chaveRascunho(tipo, NOVO));
    gravado.current = { id: idAlvo, valor: salvo };
    if (ed) inicial.current = { id: ed.id, valor: ed };
  }, [idAlvo, salvo, ed, tipo]);

  // cada mudança vai para o aparelho; voltou ao que era, o rascunho sai
  useEffect(() => {
    // ainda como abriu (o mesmo objeto): nada a guardar nem a apagar
    if (!chave || !ed || inicial.current.id !== ed.id || achado || ed === inicial.current.valor) return;
    if (mesmoConteudo(ed, inicial.current.valor) || (salvo && mesmoConteudo(ed, salvo))) apagarRascunho(localStorage, chave);
    else guardarRascunho(localStorage, chave, ed, Date.now());
  }, [chave, ed, salvo, achado]);

  if (!achado || !chave) return null;
  return (
    <Nota tom="alerta">
      <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span>Há alterações não salvas de {quando(achado.em)}, de quando a tela fechou antes de salvar.</span>
        <span className="flex gap-2">
          <Botao
            pequeno
            tom="cheio"
            icone={RotateCcw}
            onClick={() => {
              // o ponto de partida continua o de antes: o recuperado segue como rascunho até salvar
              inicial.current = { id: achado.valor.id, valor: inicial.current.valor };
              gravado.current = { id: achado.valor.id, valor: gravado.current.valor };
              setUltimo(achado.valor.id);
              setEd(achado.valor);
              setAchado(null);
            }}
          >
            Recuperar
          </Botao>
          <Botao
            pequeno
            onClick={() => {
              apagarRascunho(localStorage, chave);
              setAchado(null);
            }}
          >
            Descartar
          </Botao>
        </span>
      </span>
    </Nota>
  );
}
