-- Depois da primeira carga, o painel relê só o que mudou: registros pela data de atualização e o que
-- foi apagado pela trilha de auditoria.
create index registros_atualizado on public.registros (atualizado_em);
create index auditoria_exclusoes on public.auditoria (em) where acao = 'delete';
