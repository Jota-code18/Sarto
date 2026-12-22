-- O contrato de reserva dos lançamentos nasce na tela do comercial, com o modelo que o jurídico validou.
-- O comercial passa a ler os modelos; quem cria, muda e valida continua sendo o jurídico (e os sócios).
insert into public.permissoes (colecao, perfil, ler, gravar)
values ('modelos', 'comercial', true, false)
on conflict (colecao, perfil) do update set ler = excluded.ler, gravar = excluded.gravar;
