-- Quadros no jeito do Trello (issue #73): a equipe cria, renomeia, ordena e exclui as colunas de
-- captação, locação e pós-captação. Cada quadro é um registro da coleção "quadros".
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'quadros', p, true, true
from unnest(array['comercial', 'corretor', 'locacao', 'juridico', 'socios']::public.perfil[]) as p;
