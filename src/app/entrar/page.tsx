import { cookies, headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { botaoEntrada, erroEntrada, TelaEntrada } from "@/componentes/entrada";
import { COOKIE, criarTrava, DURACAO_DIAS, emitirPasse, senhaConfere } from "@/lib/acesso";
import { COOKIE_ACESSO, COOKIE_RENOVA, COOKIE_RENOVA_IDADE, entrar as entrarNoSupabase, loginLigado, opcoesCookie } from "@/lib/sessao";
import { Recuperacao } from "./recuperacao";

export const metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";
const trava = criarTrava();
// atrasa tentativa em série
const atrasar = () => new Promise((r) => setTimeout(r, 900));
const ipDe = async () => (await headers()).get("x-real-ip") ?? "local";

/** Senha única (PAINEL_SENHA), enquanto não houver contas no Supabase */
async function entrarComSenha(f: FormData) {
  "use server";
  const senha = process.env.PAINEL_SENHA;
  if (!senha) redirect("/");
  const ip = await ipDe();
  if (trava.travado(ip)) redirect("/entrar?erro=espera");
  if (!(await senhaConfere(senha, String(f.get("senha") ?? "").slice(0, 200)))) {
    trava.errou(ip);
    await atrasar();
    redirect("/entrar?erro=1");
  }
  trava.acertou(ip);
  (await cookies()).set(COOKIE, await emitirPasse(senha), opcoesCookie(60 * 60 * 24 * DURACAO_DIAS));
  redirect("/");
}

/** Login por pessoa: a mesma resposta para e-mail que não existe e senha errada */
async function entrarComEmail(f: FormData) {
  "use server";
  const email = String(f.get("email") ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 254);
  const senha = String(f.get("senha") ?? "").slice(0, 200);
  const ip = await ipDe();
  // trava por aparelho e por conta: quem tenta muitas senhas numa conta também para
  if (trava.travado(ip) || trava.travado(`conta:${email}`)) redirect("/entrar?erro=espera");
  const t = email && senha ? await entrarNoSupabase(email, senha).catch(() => null) : null;
  if (!t) {
    trava.errou(ip);
    trava.errou(`conta:${email}`);
    await atrasar();
    redirect("/entrar?erro=1");
  }
  trava.acertou(ip);
  trava.acertou(`conta:${email}`);
  const jar = await cookies();
  jar.set(COOKIE_ACESSO, t.acesso, opcoesCookie(COOKIE_RENOVA_IDADE));
  jar.set(COOKIE_RENOVA, t.renova, opcoesCookie(COOKIE_RENOVA_IDADE));
  redirect("/");
}

export default async function Entrar({ searchParams }: { searchParams: Promise<{ erro?: string; senha?: string }> }) {
  const { erro, senha: avisoSenha } = await searchParams;
  const porPessoa = await loginLigado();
  if (!porPessoa && !process.env.PAINEL_SENHA) redirect("/");
  const msgErro = erro === "espera" ? "Muitas tentativas. Espere 15 minutos." : porPessoa ? "E-mail ou senha incorretos." : "Senha incorreta.";
  return (
    <TelaEntrada>
      <Recuperacao />
      {avisoSenha === "nova" && (
        <p role="status" className="mb-4 rounded-xl bg-tecido px-3 py-2 text-[13px]">
          Senha salva. Entre com ela.
        </p>
      )}
      {porPessoa ? (
        <form action={entrarComEmail}>
          <label className="block text-[13px]">
            E-mail
            <input name="email" type="email" required autoComplete="username" className="campo mt-2 text-carvao" aria-invalid={erro ? true : undefined} />
          </label>
          <label className="mt-4 block text-[13px]">
            Senha
            <input name="senha" type="password" required autoComplete="current-password" className="campo mt-2 text-carvao" aria-invalid={erro ? true : undefined} />
          </label>
          {erro && (
            <p role="alert" className={erroEntrada}>
              {msgErro}
            </p>
          )}
          <button type="submit" className={botaoEntrada}>
            Entrar
          </button>
          <Link href="/esqueci" className="mt-4 flex min-h-11 items-center justify-center text-[13px] underline underline-offset-4">
            Esqueci minha senha
          </Link>
        </form>
      ) : (
        <form action={entrarComSenha}>
          <label className="block text-[13px]">
            Senha do painel
            <input name="senha" type="password" required autoComplete="current-password" className="campo mt-2 text-carvao" aria-invalid={erro ? true : undefined} />
          </label>
          {erro && (
            <p role="alert" className={erroEntrada}>
              {msgErro}
            </p>
          )}
          <button type="submit" className={botaoEntrada}>
            Entrar
          </button>
        </form>
      )}
    </TelaEntrada>
  );
}
