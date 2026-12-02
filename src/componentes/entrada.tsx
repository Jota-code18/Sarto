import { Logo } from "./logo";

/** Fundo escuro das telas de fora do painel: entrar, esqueci a senha e senha nova */
export function TelaEntrada({ children }: { children: React.ReactNode }) {
  return (
    <main className="escuro grid min-h-dvh place-items-center bg-carvao px-6 py-10 text-papel">
      <div className="w-full max-w-xs">
        <Logo className="mb-10 h-11" />
        {children}
      </div>
    </main>
  );
}

export const botaoEntrada = "mt-4 min-h-11 w-full rounded-xl bg-papel font-medium text-carvao hover:bg-linho disabled:opacity-60";
export const erroEntrada = "mt-2 text-[13px] text-[#f0b5ae]";
