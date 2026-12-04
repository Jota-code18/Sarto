-- Documentos guardados no painel em vez do Drive: RG, comprovantes, matrícula, contrato assinado,
-- vistoria. Cada um é um registro da coleção "documentos", ligado a pessoas, imóvel e contrato.
-- O arquivo fica no bucket privado "documentos", na pasta "documentos/", e a política de arquivos
-- (0002) já usa a primeira pasta do caminho como a coleção: quem não lê a coleção não baixa.
insert into public.permissoes (colecao, perfil, ler, gravar)
select 'documentos', p, true, true
from unnest(array['comercial', 'locacao', 'juridico', 'administrativo', 'socios']::public.perfil[]) as p;
