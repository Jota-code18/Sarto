-- Administrativo e financeiro (Cris). Valor novo de enum fica numa migração só dele: o Postgres não
-- deixa usar o valor na mesma transação em que foi criado.
alter type public.perfil add value if not exists 'administrativo';
