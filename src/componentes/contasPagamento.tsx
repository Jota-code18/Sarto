"use client";
import { Plus, X } from "lucide-react";
import { type InputHTMLAttributes, type ReactNode, useId } from "react";
import {
  BANCOS,
  chaveErrada,
  contaVazia,
  faltaNaConta,
  lerChave,
  mostrarChave,
  numeroEDigito,
  OUTRO_BANCO,
  pedeOperacao,
  textoDaConta,
  TIPOS_CHAVE,
  TIPOS_CONTA,
  tipoDaChave,
} from "@/lib/contasPagamento";
import { novoId } from "@/lib/formato";
import type { ContaPagamento, TipoChavePix } from "@/lib/tipos";
import { Botao, cx, Nota, Selo } from "./ui";

function Rotulo({ nome, className, obrigatorio, children }: { nome: string; className: string; obrigatorio?: boolean; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: o campo vem em children
    <label className={cx("block min-w-0 text-[12px] font-medium", className)}>
      {nome}
      {obrigatorio && (
        <span className="text-erro" data-obrigatorio>
          {" *"}
        </span>
      )}
      {children}
    </label>
  );
}
const Texto = ({ onTexto, ...p }: { onTexto: (t: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange">) => (
  <input className="campo mt-1 font-normal" autoComplete="off" onChange={(e) => onTexto(e.target.value)} {...p} />
);

function UmaConta({ c, onMuda }: { c: ContaPagamento; onMuda: (c: ContaPagamento) => void }) {
  const erro = useId();
  const muda = (p: Partial<ContaPagamento>) => onMuda({ ...c, ...p });
  // a conta no banco só é exigida depois que alguém começa a preencher
  const banco = !!(c.banco || c.agencia || c.conta);
  const ruim = chaveErrada(c);
  return (
    <div className="grid grid-cols-6 gap-x-4 gap-y-4">
      <Rotulo nome="Tipo de conta" className="col-span-6 sm:col-span-2">
        <select id={`conta-${c.id}`} className="campo mt-1 font-normal" value={c.tipo} onChange={(e) => muda({ tipo: e.target.value as ContaPagamento["tipo"] })}>
          {Object.entries(TIPOS_CONTA).map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      </Rotulo>
      <Rotulo nome="Banco" obrigatorio={banco} className={cx("col-span-6", pedeOperacao(c) ? "sm:col-span-3" : "sm:col-span-4")}>
        <select className="campo mt-1 font-normal" value={c.banco} onChange={(e) => muda({ banco: e.target.value })}>
          <option value="">Escolha</option>
          {Object.keys(BANCOS)
            .sort()
            .map((cod) => (
              <option key={cod} value={cod}>
                {cod} - {BANCOS[cod]}
              </option>
            ))}
          <option value={OUTRO_BANCO}>Outro banco</option>
        </select>
      </Rotulo>
      {pedeOperacao(c) && (
        <Rotulo nome="Operação" obrigatorio className="col-span-6 sm:col-span-1">
          <Texto inputMode="numeric" maxLength={4} value={c.operacao ?? ""} onTexto={(t) => muda({ operacao: t.replace(/\D/g, "") })} />
        </Rotulo>
      )}
      {c.banco === OUTRO_BANCO && (
        <Rotulo nome="Código e nome do banco" obrigatorio className="col-span-6">
          <Texto maxLength={60} value={c.bancoNome ?? ""} onTexto={(bancoNome) => muda({ bancoNome })} />
        </Rotulo>
      )}
      <Rotulo nome="Agência" obrigatorio={banco} className="col-span-4 sm:col-span-2">
        <Texto
          inputMode="numeric"
          maxLength={10}
          value={c.agencia}
          onTexto={(agencia) => muda({ agencia })}
          onBlur={() => {
            const [agencia, agenciaDv] = numeroEDigito(c.agencia, c.agenciaDv);
            if (agencia !== c.agencia || agenciaDv !== (c.agenciaDv ?? "")) muda({ agencia, agenciaDv });
          }}
        />
      </Rotulo>
      <Rotulo nome="Dígito" className="col-span-2 sm:col-span-1">
        <Texto aria-label="Dígito da agência" maxLength={2} value={c.agenciaDv ?? ""} onTexto={(t) => muda({ agenciaDv: t.replace(/[^\dx]/gi, "").toUpperCase() })} />
      </Rotulo>
      <Rotulo nome="Número da conta" obrigatorio={banco} className="col-span-4 sm:col-span-2">
        <Texto
          inputMode="numeric"
          maxLength={24}
          value={c.conta}
          onTexto={(conta) => muda({ conta })}
          onBlur={() => {
            const [conta, contaDv] = numeroEDigito(c.conta, c.contaDv);
            if (conta !== c.conta || contaDv !== (c.contaDv ?? "")) muda({ conta, contaDv });
          }}
        />
      </Rotulo>
      <Rotulo nome="Dígito" className="col-span-2 sm:col-span-1">
        <Texto aria-label="Dígito da conta" maxLength={2} value={c.contaDv ?? ""} onTexto={(t) => muda({ contaDv: t.replace(/[^\dx]/gi, "").toUpperCase() })} />
      </Rotulo>
      <Rotulo nome="Tipo de chave Pix" obrigatorio={!!c.pix} className="col-span-6 sm:col-span-2">
        <select className="campo mt-1 font-normal" value={c.pixTipo} onChange={(e) => muda({ pixTipo: e.target.value as TipoChavePix | "" })}>
          <option value="">Escolha</option>
          {Object.entries(TIPOS_CHAVE).map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      </Rotulo>
      <div className="col-span-6 sm:col-span-4">
        <Rotulo nome="Chave Pix" obrigatorio={!!c.pixTipo} className="">
          <Texto
            maxLength={77}
            spellCheck={false}
            autoCapitalize="none"
            aria-invalid={ruim || undefined}
            aria-describedby={ruim ? erro : undefined}
            value={mostrarChave(c)}
            onTexto={(t) => muda(lerChave(c.pixTipo, t))}
            onBlur={() => {
              // colou a chave sem escolher o tipo: o painel reconhece
              if (!c.pixTipo && tipoDaChave(c.pix)) muda(lerChave(tipoDaChave(c.pix), c.pix));
            }}
          />
        </Rotulo>
        {ruim && (
          <p id={erro} className="mt-1 text-[12px] text-erro">
            A chave não é {TIPOS_CHAVE[c.pixTipo as TipoChavePix]}. Confira a chave ou mude o tipo.
          </p>
        )}
      </div>
      <Rotulo nome="Observação" className="col-span-6 sm:col-span-4">
        <Texto maxLength={200} value={c.obs ?? ""} onTexto={(obs) => muda({ obs })} />
      </Rotulo>
      <label className="col-span-6 flex min-h-11 cursor-pointer items-center gap-3 sm:col-span-2 sm:mt-5">
        <input type="checkbox" className="size-[18px] accent-carvao" checked={!c.inativa} onChange={(e) => muda({ inativa: !e.target.checked })} />
        Conta ativa
      </label>
    </div>
  );
}

/**
 * Dados para pagamento de quem recebe o repasse, no modelo do JetImob: conta no banco, chave Pix ou as
 * duas. A primeira ativa é a do repasse.
 */
export function ContasPagamento({
  contas,
  onMuda,
  semConta = "Preencha a conta no banco, a chave Pix ou as duas.",
  aviso,
}: {
  contas: ContaPagamento[];
  onMuda: (c: ContaPagamento[]) => void;
  /** o que acontece enquanto não há conta */
  semConta?: string;
  /** contrato que já existe: mudar o destino pede a senha */
  aviso?: boolean;
}) {
  const doRepasse = contas.find((c) => !c.inativa && (c.pix.trim() || textoDaConta(c)))?.id;
  return (
    <section aria-label="Dados para pagamento" className="rounded-xl border border-linha px-4 py-3">
      <h4 className="text-[13px] font-semibold">Dados para pagamento</h4>
      <p className="mt-0.5 text-[12px] text-cinza">{contas.length > 1 ? "O repasse vai para a primeira conta ativa." : semConta}</p>
      {aviso && contas.length > 0 && (
        <div className="mt-2">
          <Nota>Por segurança, mudar para onde vai o repasse pede a sua senha, e o repasse já aprovado volta para aprovação.</Nota>
        </div>
      )}
      <ul className="divide-y divide-linha">
        {contas.map((c, i) => {
          const falta = faltaNaConta(c);
          return (
            <li key={c.id} className="py-4" aria-label={`Conta ${i + 1}`}>
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-[13px] font-medium">Conta {i + 1}</span>
                {c.id === doRepasse ? <Selo tom="ok">Recebe o repasse</Selo> : c.inativa && <Selo>Inativa</Selo>}
                <span className="ml-auto flex gap-1">
                  {doRepasse && c.id !== doRepasse && falta.length === 0 && (
                    <Botao
                      tom="texto"
                      pequeno
                      aria-label={`Usar a conta ${i + 1} no repasse`}
                      onClick={() => onMuda([{ ...c, inativa: false }, ...contas.filter((x) => x.id !== c.id)])}
                    >
                      Usar no repasse
                    </Botao>
                  )}
                  <Botao tom="texto" pequeno icone={X} aria-label={`Tirar a conta ${i + 1}`} onClick={() => onMuda(contas.filter((x) => x.id !== c.id))}>
                    Tirar
                  </Botao>
                </span>
              </div>
              <UmaConta c={c} onMuda={(n) => onMuda(contas.map((x) => (x.id === c.id ? n : x)))} />
              {falta.length > 0 && (
                <p data-falta className="mt-3 text-[13px] text-cinza">
                  Falta: {falta.join(", ")}.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-2">
        <Botao
          tom="texto"
          pequeno
          icone={Plus}
          onClick={() => {
            const nova = contaVazia(novoId());
            onMuda([...contas, nova]);
            // o campo só existe depois de a tela desenhar a conta nova
            requestAnimationFrame(() => document.getElementById(`conta-${nova.id}`)?.focus());
          }}
        >
          {contas.length ? "Outra conta" : "Conta ou chave Pix"}
        </Botao>
      </div>
    </section>
  );
}
