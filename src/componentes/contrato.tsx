"use client";
import { X } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Botao, Selo } from "@/componentes/ui";
import { driveValido } from "@/lib/contratacao";
import { brHora } from "@/lib/datas";
import { linkSeguro } from "@/lib/protecao";
import { pode, podeParecer, quemPode } from "@/lib/regras";
import { acao, useSarto } from "@/lib/store";
import type { Parecer } from "@/lib/tipos";

/** Pasta do Drive do card: só https vira link */
export function PastaDrive({ link, onLigar }: { link?: string; onLigar: (url: string) => void }) {
  const [drive, setDrive] = useState("");
  const id = useId();
  const href = linkSeguro(link);
  const ligar = () => {
    if (!driveValido(drive)) return acao().avisar("Use o link da pasta, começando com https://", "erro");
    onLigar(drive.trim());
    setDrive("");
    acao().avisar("Pasta do Drive ligada");
  };
  return (
    <div className="mt-2 space-y-2">
      {href && (
        <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center text-[13px] underline underline-offset-4">
          Abrir a pasta da documentação
        </a>
      )}
      <label htmlFor={id} className="block text-[12px] font-medium">
        {link ? "Trocar o link da pasta" : "Link da pasta no Drive"}
      </label>
      <div className="flex flex-wrap gap-2">
        <input id={id} className="campo min-w-0 flex-1" inputMode="url" placeholder="https://drive.google.com/..." value={drive} onChange={(x) => setDrive(x.target.value)} />
        <Botao pequeno falta={[!drive.trim() && "link da pasta"]} onClick={ligar}>
          Ligar pasta
        </Botao>
      </div>
    </div>
  );
}

/** Pareceres do jurídico sobre a documentação; quem aceita ou recusa está em podeParecer, e recusa exige observação */
export function Pareceres({ pareceres, origem, onParecer }: { pareceres?: Parecer[]; origem: "locacao" | "venda"; onParecer: (aceita: boolean, obs: string) => boolean }) {
  const { perfil } = useSarto();
  const [obs, setObs] = useState("");
  const id = useId();
  const dar = (aceita: boolean) => {
    if (onParecer(aceita, obs)) setObs("");
  };
  return (
    <div className="mt-2 space-y-3">
      {!!pareceres?.length && (
        <ul className="space-y-2 text-[13px]">
          {[...pareceres].reverse().map((p) => (
            <li key={`${p.em}${p.por}${p.aceita}`} className="rounded-xl border border-linha px-3 py-2">
              <Selo tom={p.aceita ? "ok" : "erro"}>{p.aceita ? "Aceita" : "Recusada"}</Selo>{" "}
              <span className="text-cinza">
                {p.por}, {brHora(p.em)}
              </span>
              {p.obs && <p className="mt-1">{p.obs}</p>}
            </li>
          ))}
        </ul>
      )}
      {podeParecer(perfil, origem) ? (
        <div className="space-y-2">
          {!pode(perfil, "parecer") && (
            <p className="text-[13px] text-cinza">Quem decide é o jurídico ({quemPode("parecer")}). Registre aqui o parecer recebido: ficam o seu nome e a hora.</p>
          )}
          <label htmlFor={id} className="block text-[12px] font-medium">
            Observações do jurídico (obrigatório para recusar)
          </label>
          <textarea id={id} className="campo" rows={3} value={obs} onChange={(x) => setObs(x.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Botao tom="cheio" onClick={() => dar(true)}>
              Aceitar documentação
            </Botao>
            <Botao onClick={() => dar(false)} icone={X}>
              Recusar documentação
            </Botao>
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-cinza">Quem dá o parecer: {quemPode("parecer")}.</p>
      )}
    </div>
  );
}

/** Caixa de finalizar dos funis de contrato: aparece da coluna de assinatura em diante */
export function FimDoContrato({
  mostra,
  pode: liberado,
  falta,
  acao: nome,
  para,
  pronto,
  coluna,
  onFinalizar,
}: {
  mostra: boolean;
  pode: boolean;
  falta: string[];
  acao: string;
  /** o que o botão faz, na frase "Para ... falta:" */
  para?: string;
  pronto: ReactNode;
  coluna: string;
  onFinalizar: () => void;
}) {
  if (!mostra)
    return (
      <p className="text-[13px] text-cinza">
        {nome} aparece a partir da coluna {coluna || "de assinatura"}, com o contrato assinado.
        {falta.length > 0 && ` Até lá ${falta.length === 1 ? "falta 1 item" : `faltam ${falta.length} itens`}.`}
      </p>
    );
  return (
    <div className="space-y-3 rounded-[var(--radius-cartao)] bg-linho p-4">
      {liberado ? (
        <p className="text-[13px]">{pronto}</p>
      ) : (
        <div className="text-[13px]">
          <p className="font-medium">Para {para ?? nome.toLowerCase()} falta:</p>
          <ul className="mt-1 list-disc pl-5">
            {falta.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      <Botao tom="cheio" falta={liberado ? undefined : falta.length ? falta : "O contrato ainda não chegou à assinatura."} onClick={onFinalizar}>
        {nome}
      </Botao>
    </div>
  );
}
