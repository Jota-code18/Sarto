import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { botaoEntrada, erroEntrada, TelaEntrada } from "@/componentes/entrada";
import { criarTrava } from "@/lib/acesso";
import { emailValido } from "@/lib/contas";
import { loginLigado, pedirNovaSenha } from "@/lib/sessao";

export const metadata = { title: "Esqueci minha senha" };
export const dynamic = "force-dynamic";
const trava = criarTrava();

/** Endereço do painel para o link do e-mail: o de produção da Vercel, não o que o pedido diz ser */
async function enderecoDoPainel() {
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (prod) return `https://${prod}`;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

async function pedir(f: FormData) {
  "use server";
  const ip = (await headers()).get("x-real-ip") ?? "local";
  if (trava.travado(ip)) redirect("/esqueci?erro=espera");
  const email = String(f.get("email") ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 254);
  if (!emailValido(email)) redirect("/esqueci?erro=email");
  // cada pedido conta: o limite segura quem tenta descobrir contas ou lotar a caixa de alguém
  trava.errou(ip);
  await pedirNovaSenha(email, `${await enderecoDoPainel()}/nova-senha`);
  // a mesma resposta exista ou não a conta
  redirect("/esqueci?enviado=1");
}

export default async function Esqueci({ searchParams }: { searchParams: Promise<{ enviado?: string; erro?: string }> }) {
  const { enviado, erro } = await searchParams;
  if (!(await loginLigado())) redirect("/entrar");
  return (
    <TelaEntrada>
      <h1 className="text-[20px] font-semibold">Esqueci minha senha</h1>
      {enviado ? (
        <p role="status" className="mt-3 text-[14px] text-papel/85">
          Se este e-mail tiver conta no painel, chega em alguns minutos um link para criar a senha nova. Olhe também o spam.
        </p>
      ) : (
        <form action={pedir} className="mt-3">
          <p className="text-[14px] text-papel/85">Digite o e-mail da sua conta. Mandamos um link para criar uma senha nova.</p>
          <label className="mt-5 block text-[13px]">
            E-mail
            <input name="email" type="email" required autoComplete="username" className="campo mt-2 text-carvao" aria-invalid={erro ? true : undefined} />
          </label>
          {erro && (
            <p role="alert" className={erroEntrada}>
              {erro === "espera" ? "Muitos pedidos. Espere 15 minutos." : "Confira o e-mail."}
            </p>
          )}
          <button type="submit" className={botaoEntrada}>
            Mandar o link
          </button>
        </form>
      )}
      <Link href="/entrar" className="mt-4 flex min-h-11 items-center justify-center text-[13px] underline underline-offset-4">
        Voltar para a entrada
      </Link>
    </TelaEntrada>
  );
}
