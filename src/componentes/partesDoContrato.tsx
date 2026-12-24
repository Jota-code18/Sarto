"use client";
import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { ContasPagamento } from "@/componentes/contasPagamento";
import { type CampoDef, CAMPOS_PESSOA, Formulario } from "@/componentes/formulario";
import { Botao } from "@/componentes/ui";
import { comContas, contasDe } from "@/lib/contasPagamento";
import { faltaNosDonos, parteDoPrincipal } from "@/lib/donos";
import { novoId, num } from "@/lib/formato";
import type { Coproprietario, Ocupante } from "@/lib/tipos";

const VINCULOS = ["Cônjuge ou companheiro(a)", "Filho(a)", "Pai ou mãe", "Irmão ou irmã", "Funcionário(a)", "Amigo(a)"];

const pessoa = CAMPOS_PESSOA("p").map((c) => ({ ...c, k: c.k.slice(2), ...(c.varios ? { varios: { ...c.varios, k: c.varios.k.slice(2) } } : {}) }));
const CAMPOS_COPROPRIETARIO = (comRepasse: boolean): CampoDef[] => [
  ...pessoa.map((c) => (c.k === "nome" ? { ...c, nome: "Nome do coproprietário", obrigatorio: true } : c)),
  ...(comRepasse
    ? ([
        { k: "parte", nome: "Parte no repasse (%)", tipo: "numero", col: 2, dica: "Vazio: só assina" },
        { k: "soRecebe", nome: "Só recebe: não é dono, não assina e não entra na DIMOB", tipo: "sim", col: 6 },
      ] satisfies CampoDef[])
    : []),
];
const CAMPOS_OCUPANTE: CampoDef[] = [
  { k: "nome", nome: "Nome do ocupante", col: 4, obrigatorio: true },
  { k: "vinculo", nome: "Vínculo com o inquilino", col: 2, sugestoes: VINCULOS },
  { k: "doc", nome: "CPF", tipo: "doc", col: 2 },
  { k: "nascimento", nome: "Nascimento", tipo: "data", col: 2 },
  { k: "tel", nome: "Telefone", tipo: "tel", col: 2 },
];

function Lista<T extends { id: string; nome: string }>({
  titulo,
  explica,
  um,
  lista,
  campos,
  nova,
  onMuda,
  extra,
  children,
}: {
  titulo: string;
  explica: string;
  um: string;
  lista: T[];
  campos: CampoDef[];
  nova: () => T;
  onMuda: (l: T[] | undefined) => void;
  /** o que vai abaixo dos campos de cada um */
  extra?: (x: T, onMuda: (x: T) => void) => ReactNode;
  children?: ReactNode;
}) {
  const mudar = (l: T[]) => onMuda(l.length ? l : undefined);
  return (
    <section aria-label={titulo} className="rounded-xl border border-linha px-4 py-3">
      <h4 className="text-[13px] font-semibold">{titulo}</h4>
      <p className="mt-0.5 text-[12px] text-cinza">{explica}</p>
      {lista.length > 0 && (
        <ul className="mt-3 divide-y divide-linha">
          {lista.map((x, i) => {
            const muda = (n: T) => mudar(lista.map((y) => (y.id === x.id ? n : y)));
            return (
              <li key={x.id} className="py-3 first:pt-0" aria-label={x.nome || `${um} ${i + 1}`}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium">{x.nome || `${um} ${i + 1}`}</span>
                  <Botao tom="texto" pequeno icone={X} aria-label={`Tirar ${x.nome || `${um.toLowerCase()} ${i + 1}`}`} onClick={() => mudar(lista.filter((y) => y.id !== x.id))}>
                    Tirar
                  </Botao>
                </div>
                <Formulario grupos={[{ grupo: "", campos }]} valor={x} onMuda={muda} />
                {extra?.(x, muda)}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2">
        <Botao tom="texto" pequeno icone={Plus} onClick={() => mudar([...lista, nova()])}>
          {lista.length ? `Outro ${um.toLowerCase()}` : um}
        </Botao>
      </div>
      {children}
    </section>
  );
}

/** Quem é dono junto: assina o contrato e, com a parte em %, recebe a sua fatia do repasse */
export function Coproprietarios({
  lista = [],
  principal,
  comRepasse = true,
  onMuda,
}: {
  lista?: Coproprietario[];
  /** nome do proprietário principal, para dizer quanto fica com ele */
  principal: string;
  /** intermediação: sem repasse, some a parte e a conta */
  comRepasse?: boolean;
  onMuda: (l: Coproprietario[] | undefined) => void;
}) {
  const passou = faltaNosDonos(lista).find((x) => x.includes("100%"));
  const comParte = comRepasse && lista.some((c) => c.nome.trim() && (c.parte ?? 0) > 0);
  return (
    <Lista<Coproprietario>
      titulo={comRepasse ? "Coproprietários e divisão do repasse" : "Coproprietários"}
      explica={
        comRepasse
          ? "Outros donos do imóvel, que assinam o contrato, e quem mais recebe uma parte do repasse."
          : "Outros donos do imóvel. Assinam o contrato junto com o proprietário."
      }
      um="Coproprietário"
      lista={lista}
      campos={CAMPOS_COPROPRIETARIO(comRepasse)}
      nova={() => ({ id: novoId(), nome: "", doc: "", tel: "", email: "" })}
      onMuda={onMuda}
      // só quem recebe uma parte precisa de conta
      extra={(c, muda) =>
        comRepasse && (c.parte ?? 0) > 0 ? (
          <div className="mt-4">
            <ContasPagamento contas={contasDe(c)} semConta="Sem conta aqui, recebe pela conta do proprietário." onMuda={(contas) => muda(comContas(c, contas))} />
          </div>
        ) : null
      }
    >
      {passou ? (
        <p className="mt-1 text-[13px] text-erro">As partes somam mais de 100%. Corrija para salvar.</p>
      ) : (
        comParte && (
          <p className="mt-1 text-[13px] text-cinza">
            {principal || "O proprietário"} fica com {num(parteDoPrincipal(lista))}% do repasse.
          </p>
        )
      )}
    </Lista>
  );
}

/** Quem mora no imóvel com o inquilino: vai para o contrato, não assina nem responde pelo aluguel */
export function Ocupantes({ lista = [], onMuda }: { lista?: Ocupante[]; onMuda: (l: Ocupante[] | undefined) => void }) {
  return (
    <Lista
      titulo="Ocupantes autorizados"
      explica="Quem vai morar ou usar o imóvel com o inquilino. O nome vai para o contrato; não assina nem responde pelo aluguel."
      um="Ocupante autorizado"
      lista={lista}
      campos={CAMPOS_OCUPANTE}
      nova={() => ({ id: novoId(), nome: "", doc: "" })}
      onMuda={onMuda}
    />
  );
}
