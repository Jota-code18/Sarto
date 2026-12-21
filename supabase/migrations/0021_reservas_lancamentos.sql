-- Reservas que a Sarto faz nos lançamentos (coleção "reservas"): cliente, CPF, telefone, e-mail, unidade,
-- vaga, opção de pagamento e os valores da tabela no dia. Tem dado pessoal: lê e grava só quem cuida do
-- comercial, e os sócios.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'reservas', p, true, true
from unnest(array['comercial', 'socios']::public.perfil[]) as p;
