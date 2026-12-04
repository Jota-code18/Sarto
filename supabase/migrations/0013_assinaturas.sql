-- Envios ao ClickSign (issue #81): um registro por envelope na coleção "assinaturas".
-- Quem cuida do funil lê; ninguém grava pelo navegador. Quem grava é o servidor (a rota de envio e
-- o webhook), com a chave secreta, depois de conferir no ClickSign.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'assinaturas', p, true, false
from unnest(array['comercial', 'locacao', 'juridico', 'socios']::public.perfil[]) as p;
