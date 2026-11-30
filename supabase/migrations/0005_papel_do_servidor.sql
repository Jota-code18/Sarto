-- O projeto da Sarto não libera tabela nova para a API sozinho (exposição manual na Data API).
-- O servidor do painel usa a chave secreta, que entra como service_role: recebe só o que usa.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.registros to service_role;
grant select on public.usuarios, public.permissoes, public.auditoria to service_role;

-- histórico só cresce: lê e acrescenta, nunca edita nem apaga
grant select, insert on public.atividades to service_role;

-- conversa muda de dono (IA ou pessoa), mensagem muda de situação, ação da IA é aprovada ou recusada;
-- apagar conversa ou mensagem é apagar de verdade
grant select, insert, update, delete on public.conversas, public.mensagens to service_role;
grant select, insert, update on public.ia_acoes to service_role;
