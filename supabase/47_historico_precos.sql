-- GestCel — Parte 47: histórico de troca de preço (matéria-prima, valor da caixa, valor das peças)
create table if not exists public.preco_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null check (tipo in ('material','caixa','peca')),
  ref_id uuid not null,
  nome text not null,
  unidade text,
  valor_anterior numeric(14,4),
  valor_novo numeric(14,4),
  alterado_por uuid default auth.uid(),
  alterado_por_nome text,
  created_at timestamptz not null default now()
);
create index if not exists preco_hist_emp_idx on public.preco_historico (empresa_id, created_at desc);
create index if not exists preco_hist_ref_idx on public.preco_historico (ref_id, created_at desc);
alter table public.preco_historico enable row level security;
drop policy if exists preco_hist_ver on public.preco_historico;
create policy preco_hist_ver on public.preco_historico for select to authenticated
  using (public.meu_papel() = 'admin' or empresa_id = public.minha_empresa());

create or replace function public.preco_log(p_emp uuid, p_tipo text, p_ref uuid, p_nome text, p_un text, p_ant numeric, p_novo numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ant is not distinct from p_novo then return; end if;
  insert into public.preco_historico (empresa_id, tipo, ref_id, nome, unidade, valor_anterior, valor_novo, alterado_por_nome)
  values (p_emp, p_tipo, p_ref, p_nome, p_un, p_ant, p_novo, (select nome from public.perfis where user_id = auth.uid() limit 1));
end $$;

create or replace function public.trg_preco_materia() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.valor, 0) > 0 then perform public.preco_log(new.empresa_id, 'material', new.id, new.nome, new.unidade, null, new.valor); end if;
  elsif new.valor is distinct from old.valor then
    perform public.preco_log(new.empresa_id, 'material', new.id, new.nome, new.unidade, old.valor, new.valor);
  end if;
  return new;
end $$;
drop trigger if exists preco_hist on public.materias;
create trigger preco_hist after insert or update of valor on public.materias for each row execute function public.trg_preco_materia();

create or replace function public.trg_preco_caixa() returns trigger language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  select nome into v_nome from public.cadeiras where id = coalesce(new.cadeira_id, old.cadeira_id);
  if tg_op = 'DELETE' then perform public.preco_log(old.empresa_id, 'caixa', old.cadeira_id, coalesce(v_nome, 'Produto'), 'caixa', old.valor, null); return old; end if;
  perform public.preco_log(new.empresa_id, 'caixa', new.cadeira_id, coalesce(v_nome, 'Produto'), 'caixa', case when tg_op = 'UPDATE' then old.valor end, new.valor);
  return new;
end $$;
drop trigger if exists preco_hist on public.produto_valores;
create trigger preco_hist after insert or update of valor or delete on public.produto_valores for each row execute function public.trg_preco_caixa();

create or replace function public.trg_preco_peca() returns trigger language plpgsql security definer set search_path = public as $$
declare v_prod text;
begin
  if tg_op = 'UPDATE' and new.valor_unit is not distinct from old.valor_unit then return new; end if;
  if tg_op = 'INSERT' and new.valor_unit is null then return new; end if;
  select c.nome into v_prod from public.fichas f join public.cadeiras c on c.id = f.cadeira_id where f.id = new.ficha_id;
  perform public.preco_log(new.empresa_id, 'peca', new.id, new.nome || coalesce(' — ' || v_prod, ''), new.unidade, case when tg_op = 'UPDATE' then old.valor_unit end, new.valor_unit);
  return new;
end $$;
drop trigger if exists preco_hist on public.ficha_pecas;
create trigger preco_hist after insert or update of valor_unit on public.ficha_pecas for each row execute function public.trg_preco_peca();
