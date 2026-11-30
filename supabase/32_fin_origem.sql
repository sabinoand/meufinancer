-- Contas a pagar criadas pela folha do RH: origem_ref evita duplicar ao transmitir de novo
alter table public.fin_titulos add column if not exists origem_ref text check (origem_ref is null or length(origem_ref) <= 120);
create unique index if not exists fin_titulos_origem_uq on public.fin_titulos (empresa_id, origem_ref) where origem_ref is not null;
