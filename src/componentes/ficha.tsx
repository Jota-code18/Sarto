"use client";
import { posso } from "@/lib/permissao";
import { useSarto } from "@/lib/store";
import type { Ficha } from "@/lib/tipos";
import { Formulario, type GrupoDef } from "./formulario";
import { Anexar } from "./ui";

/** A pessoa que está usando pode ler (ou gravar) esta coleção? A mesma regra do servidor. */
export function usePosso(colecao: string, gravar = false) {
  return useSarto((s) => posso({ perfil: s.perfil, acessos: s.sessao?.acessos ?? [] }, colecao, gravar));
}

export const fichaVazia = (id: string): Ficha => ({ id, cpf: "", endereco: "", banco: "", agencia: "", conta: "", pix: "", titular: "", anexos: {} });

const GRUPOS: GrupoDef[] = [
  {
    grupo: "",
    campos: [
      { k: "cpf", nome: "CPF ou CNPJ", tipo: "doc", col: 2 },
      { k: "endereco", nome: "Endereço", col: 4 },
      { k: "banco", nome: "Banco", col: 2 },
      { k: "agencia", nome: "Agência", col: 2 },
      { k: "conta", nome: "Conta", col: 2 },
      { k: "pix", nome: "Chave Pix", col: 3 },
      { k: "titular", nome: "Titular da conta", col: 3, dica: "Se a conta não for da própria pessoa." },
    ],
  },
];

/** Dados bancários e documentos: só sócios, administrativo e quem tem o acesso de financeiro e RH */
export function FichaRH({ valor, onMuda, docs = [] }: { valor: Ficha; onMuda: (f: Ficha) => void; docs?: { id: string; nome: string }[] }) {
  return (
    <section className="space-y-4 rounded-[var(--radius-cartao)] border border-linha p-4">
      <div>
        <h3 className="text-[13px] font-semibold uppercase tracking-wide">Ficha de RH</h3>
        <p className="text-[13px] text-cinza">Só sócios, administrativo e quem tem o acesso de financeiro e RH veem esta parte e os arquivos dela.</p>
      </div>
      <Formulario grupos={GRUPOS} valor={valor} onMuda={onMuda} />
      {docs.length > 0 && (
        <ul className="divide-y divide-linha">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-[14px]">{d.nome}</span>
              <Anexar
                anexo={valor.anexos[d.id]}
                pasta="doc"
                rotulo={d.nome}
                onMuda={(a) => {
                  const anexos = { ...valor.anexos, [d.id]: a };
                  if (!a) delete anexos[d.id];
                  onMuda({ ...valor, anexos });
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
