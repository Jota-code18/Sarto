import { TelaEntrada } from "@/componentes/entrada";
import { FormNovaSenha } from "./form";

export const metadata = { title: "Senha nova" };

export default function NovaSenha() {
  return (
    <TelaEntrada>
      <h1 className="text-[20px] font-semibold">Senha nova</h1>
      <FormNovaSenha />
    </TelaEntrada>
  );
}
