"use client";
import { useEffect } from "react";

/**
 * O link do e-mail de "esqueci minha senha" pode cair na entrada (endereço principal do Supabase)
 * com o token depois do #. Leva para a tela de senha nova sem o token passar pelo servidor.
 */
export function Recuperacao() {
  useEffect(() => {
    const h = window.location.hash;
    if (/[#&]type=recovery(&|$)/.test(h) || /[#&]error_code=/.test(h)) window.location.replace(`/nova-senha${h}`);
  }, []);
  return null;
}
