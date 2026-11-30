-- Forma de pagamento do funcionário: mensal ou quinzenal (a cada 15 dias)
alter table public.rh_funcionarios add column if not exists pagamento text not null default 'mensal' check (pagamento in ('mensal','quinzenal'));
