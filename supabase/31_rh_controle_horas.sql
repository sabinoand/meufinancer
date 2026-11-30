-- Horas extras e atrasos: pagar/descontar em dinheiro ou usar banco de horas
alter table public.rh_funcionarios add column if not exists controle_horas text not null default 'dinheiro' check (controle_horas in ('dinheiro','banco'));
