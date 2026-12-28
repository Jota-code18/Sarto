import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { botaoEntrada, erroEntrada, TelaEntrada } from "@/componentes/entrada";
import { COOKIE, DURACAO_DIAS, emitirPasse, senhaConfere } from "@/lib/acesso";
import { voltaDaEntrada } from "@/lib/autorizacaoIa";
import { COOKIE_ACESSO, COOKIE_RENOVA, COOKIE_RENOVA_IDADE, entrar as entrarNoSupabase, loginLigado, opcoesCookie } from "@/lib/sessao";
import { Recuperacao } from "./recuperacao";

export const metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";
// Senha errada não trava a entrada (pedido do dono em 18/12/2026): o escritório sai pela mesma internet
// e os erros de um travavam todos por 15 minutos. Cada erro só atrasa a resposta, e o Supabase limita
// as tentativas de login por endereço.
const atrasar = () => new Promise((r) => setTimeout(r, 900));

/** Senha única (PAINEL_SENHA), enquanto não houver contas no Supabase */
async function entrarComSenha(f: FormData) {
  "use server";
  const senha = process.env.PAINEL_SENHA;
  if (!senha) redirect("/");
  if (!(await senhaConfere(senha, String(f.get("senha") ?? "").slice(0, 200)))) {
    await atrasar();
    redirect("/entrar?erro=1");
  }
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
  const autorizar = f.get("autorizar");
  const volta = voltaDaEntrada(autorizar);
  const t = email && senha ? await entrarNoSupabase(email, senha).catch(() => null) : null;
  if (!t) {
    await atrasar();
    redirect(volta === "/" ? "/entrar?erro=1" : `/entrar?erro=1&autorizar=${autorizar}`);
  }
  const jar = await cookies();
  jar.set(COOKIE_ACESSO, t.acesso, opcoesCookie(COOKIE_RENOVA_IDADE));
  jar.set(COOKIE_RENOVA, t.renova, opcoesCookie(COOKIE_RENOVA_IDADE));
  redirect(volta);
}

export default async function Entrar({ searchParams }: { searchParams: Promise<{ erro?: string; senha?: string; autorizar?: string }> }) {
  const { erro, senha: avisoSenha, autorizar } = await searchParams;
  const porPessoa = await loginLigado();
  if (!porPessoa && !process.env.PAINEL_SENHA) redirect("/");
  const msgErro = porPessoa ? "E-mail ou senha incorretos." : "Senha incorreta.";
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
          {voltaDaEntrada(autorizar) !== "/" && (
            <>
              <input type="hidden" name="autorizar" value={autorizar} />
              <p className="mb-4 text-[14px] text-papel/85">Entre com a sua conta do painel para ligar a IA.</p>
            </>
          )}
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
