import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { botaoEntrada, TelaEntrada } from "@/componentes/entrada";
import { aplicativoDaVolta, AUTORIZACAO } from "@/lib/autorizacaoIa";
import { COOKIE_ACESSO, lerAutorizacao, quemE } from "@/lib/sessao";
import { Decidir } from "./decidir";

export const metadata = { title: "Conectar uma IA" };
export const dynamic = "force-dynamic";

/** Para onde o Supabase manda quem pediu para ligar uma IA ao painel. O proxy já exigiu o login. */
export default async function Autorizar({ searchParams }: { searchParams: Promise<{ authorization_id?: string }> }) {
  const { authorization_id: id } = await searchParams;
  const acesso = (await cookies()).get(COOKIE_ACESSO)?.value ?? "";
  const eu = await quemE(acesso).catch(() => null);
  const pedido = eu && typeof id === "string" && AUTORIZACAO.test(id) ? await lerAutorizacao(acesso, id).catch(() => null) : null;
  const aplicativo = pedido && aplicativoDaVolta("destino" in pedido ? pedido.destino : pedido.volta);
  // já autorizou este aplicativo antes: segue direto
  if (pedido && aplicativo && "destino" in pedido) redirect(pedido.destino);

  if (!eu || !pedido || !aplicativo || eu.trocarSenha)
    return (
      <TelaEntrada>
        <h1 className="text-xl font-semibold">Não deu para conectar</h1>
        <p className="mt-3 text-[14px] text-papel/85">
          {eu?.trocarSenha
            ? "Troque a senha inicial no painel e comece de novo pela IA."
            : pedido
              ? "Este aplicativo não está na lista dos que podem usar o painel."
              : "O pedido venceu ou já foi usado. Comece de novo pela IA."}
        </p>
        <Link href="/" className={`${botaoEntrada} flex items-center justify-center`}>
          Ir para o painel
        </Link>
      </TelaEntrada>
    );

  return (
    <TelaEntrada>
      <h1 className="text-xl font-semibold">Conectar {aplicativo}?</h1>
      <p className="mt-3 text-[14px] text-papel/85">
        Conta: {eu.nome} ({eu.email})
      </p>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-[14px] text-papel/85">
        <li>Vai ler o que você vê no painel, com nomes, contatos e valores.</li>
        <li>Pode mudar e apagar cadastros do dia a dia e mandar e-mails da locação, com a sua permissão. Antes de cada um, mostra uma prévia.</li>
        <li>Contratos, valores a pagar ou receber e aprovações, só você, no painel.</li>
        <li>Não recebe senhas, contas no banco nem Pix. O CPF vai mascarado.</li>
        <li>O que ela ler vai para a empresa da IA. Tudo o que ela lê e faz fica registrado.</li>
      </ul>
      <p className="mt-4 text-[13px] text-papel/85">Só continue se foi você quem pediu. Dá para desligar em Configurações.</p>
      <Decidir id={id as string} />
    </TelaEntrada>
  );
}
