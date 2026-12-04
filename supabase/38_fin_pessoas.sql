-- GestCel — Parte 38: cadastro de fornecedores e clientes do Financeiro
create table public.fin_pessoas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null default 'fornecedor' check (tipo in ('fornecedor','cliente','ambos')),
  documento text check (documento is null or length(documento) <= 20),
  telefone text check (telefone is null or length(telefone) <= 30),
  observacao text check (observacao is null or length(observacao) <= 300),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index fin_pessoas_uq on public.fin_pessoas (empresa_id, lower(trim(nome)));
alter table public.fin_pessoas enable row level security;
create policy "fin_pessoas_admin_ver" on public.fin_pessoas for select to authenticated using (public.meu_papel() = 'admin');
create policy "fin_pessoas_proprio" on public.fin_pessoas for all to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa())
  with check (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa());
create policy "modulo_fin_pessoas" on public.fin_pessoas as restrictive for all to authenticated
  using (coalesce(public.tem_modulo('financeiro'), false)) with check (coalesce(public.tem_modulo('financeiro'), false));
create trigger exigir_modulo before insert or update or delete on public.fin_pessoas
  for each row execute function public.exigir_modulo('financeiro');

alter table public.fin_titulos add column if not exists pessoa_id uuid references public.fin_pessoas(id) on delete set null;
create index if not exists fin_titulos_pessoa_idx on public.fin_titulos (pessoa_id);

-- a conta só pode apontar para uma pessoa da própria empresa
create or replace function public.fin_checar_pessoa() returns trigger language plpgsql set search_path = public as $$
begin
  if new.pessoa_id is not null and not exists (select 1 from public.fin_pessoas p where p.id = new.pessoa_id and p.empresa_id = new.empresa_id) then
    raise exception 'Fornecedor/cliente inválido.';
  end if;
  return new;
end $$;
create trigger fin_titulos_pessoa before insert or update on public.fin_titulos for each row execute function public.fin_checar_pessoa();

-- os nomes que já foram digitados nas contas viram cadastros (e as contas passam a apontar para eles)
insert into public.fin_pessoas (empresa_id, nome, tipo)
select empresa_id, min(trim(pessoa)),
       case when bool_or(tipo = 'pagar') and bool_or(tipo = 'receber') then 'ambos' when bool_or(tipo = 'receber') then 'cliente' else 'fornecedor' end
from public.fin_titulos where pessoa is not null and trim(pessoa) <> ''
group by empresa_id, lower(trim(pessoa));
update public.fin_titulos t set pessoa_id = p.id
from public.fin_pessoas p where p.empresa_id = t.empresa_id and lower(trim(t.pessoa)) = lower(trim(p.nome)) and t.pessoa is not null;

-- conta nova (inclusive as geradas pelas repetições) se liga sozinha ao cadastro quando o nome bate
create or replace function public.fin_vincular_pessoa() returns trigger language plpgsql set search_path = public as $$
begin
  if new.pessoa_id is null and new.pessoa is not null and trim(new.pessoa) <> '' then
    select id into new.pessoa_id from public.fin_pessoas where empresa_id = new.empresa_id and lower(trim(nome)) = lower(trim(new.pessoa));
  end if;
  return new;
end $$;
create trigger fin_titulos_vincular_pessoa before insert on public.fin_titulos for each row execute function public.fin_vincular_pessoa();
