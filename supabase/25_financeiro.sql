-- GestCel — Parte 25: módulo Financeiro (contas/caixas, contas a pagar, contas a receber, baixas)
-- Saldo de cada conta = saldo inicial + entradas − saídas. Só a baixa de um título mexe no saldo.

create table public.fin_contas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  nome text not null check (length(trim(nome)) between 1 and 60),
  tipo text not null default 'banco' check (tipo in ('banco','caixa','poupanca','outro')),
  saldo_inicial numeric(14,2) not null default 0 check (abs(saldo_inicial) < 1e11),
  ativa boolean not null default true,
  observacao text check (observacao is null or length(observacao) <= 200),
  created_at timestamptz not null default now()
);
create unique index fin_contas_nome_uq on public.fin_contas (empresa_id, lower(trim(nome)));

create table public.fin_titulos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  tipo text not null check (tipo in ('pagar','receber')),
  descricao text not null check (length(trim(descricao)) between 1 and 120),
  pessoa text check (pessoa is null or length(pessoa) <= 80),          -- fornecedor (a pagar) ou cliente (a receber)
  categoria text check (categoria is null or length(categoria) <= 40),
  valor numeric(14,2) not null check (valor > 0 and valor < 1e11),
  vencimento date not null,
  observacao text check (observacao is null or length(observacao) <= 300),
  status text not null default 'aberto' check (status in ('aberto','pago')),
  data_baixa date,
  valor_baixa numeric(14,2) check (valor_baixa is null or valor_baixa > 0),
  conta_id uuid references public.fin_contas(id) on delete restrict,
  created_at timestamptz not null default now(),
  check ((status = 'pago') = (data_baixa is not null and valor_baixa is not null and conta_id is not null))
);
create index fin_titulos_idx on public.fin_titulos (empresa_id, tipo, status, vencimento);

create table public.fin_movimentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  conta_id uuid not null references public.fin_contas(id) on delete restrict,
  titulo_id uuid not null references public.fin_titulos(id) on delete cascade,
  tipo text not null check (tipo in ('entrada','saida')),
  valor numeric(14,2) not null check (valor > 0),
  data date not null,
  descricao text not null,
  created_at timestamptz not null default now(),
  unique (titulo_id)
);
create index fin_mov_conta_idx on public.fin_movimentos (conta_id, data desc);

-- saldo de cada conta, calculado na hora (respeita as regras de acesso de quem consulta)
create view public.fin_saldos with (security_invoker = true) as
select c.id as conta_id, c.empresa_id,
       c.saldo_inicial + coalesce(sum(case when m.tipo = 'entrada' then m.valor else -m.valor end), 0) as saldo
from public.fin_contas c left join public.fin_movimentos m on m.conta_id = c.id
group by c.id;
grant select on public.fin_saldos to authenticated;

-- acesso: terceirizada (fornecedor) só da própria empresa; admin só lê
do $$
declare t text;
begin
  foreach t in array array['fin_contas','fin_titulos','fin_movimentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s_admin_ver" on public.%I for select to authenticated using (public.meu_papel() = ''admin'')', t, t);
  end loop;
end $$;
create policy "fin_contas_proprio" on public.fin_contas for all to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa())
  with check (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa());
create policy "fin_titulos_proprio" on public.fin_titulos for all to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa())
  with check (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa()
    and (conta_id is null or exists (select 1 from public.fin_contas c where c.id = conta_id and c.empresa_id = fin_titulos.empresa_id)));
-- movimentos: só leitura pelo app; quem cria/remove é a baixa/estorno (funções abaixo)
create policy "fin_mov_ver" on public.fin_movimentos for select to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa());

-- baixa/estorno só pelas funções: o app não consegue marcar "pago" sem mexer no saldo
create or replace function public.fin_proteger_titulo() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('gestcel.fin', true), '') = '1' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'aberto' then raise exception 'Use a baixa para marcar como pago.'; end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status or new.conta_id is distinct from old.conta_id
       or new.data_baixa is distinct from old.data_baixa or new.valor_baixa is distinct from old.valor_baixa
       or new.tipo is distinct from old.tipo or new.empresa_id is distinct from old.empresa_id then
      raise exception 'Use a baixa ou o estorno para mudar a situação desta conta.';
    end if;
    if old.status = 'pago' and (new.valor is distinct from old.valor) then raise exception 'Estorne a baixa antes de mudar o valor.'; end if;
    return new;
  else
    if old.status = 'pago' then raise exception 'Estorne a baixa antes de excluir esta conta.'; end if;
    return old;
  end if;
end $$;
create trigger fin_titulos_proteger before insert or update or delete on public.fin_titulos
  for each row execute function public.fin_proteger_titulo();

create or replace function public.fin_baixar(p_titulo uuid, p_conta uuid, p_data date, p_valor numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); t public.fin_titulos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into t from public.fin_titulos where id = p_titulo and empresa_id = v_emp for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if t.status = 'pago' then raise exception 'Esta conta já foi baixada.'; end if;
  if not exists (select 1 from public.fin_contas where id = p_conta and empresa_id = v_emp and ativa) then raise exception 'Escolha uma conta (caixa/banco) válida.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.'; end if;
  if p_data is null then raise exception 'Informe a data.'; end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_titulos set status = 'pago', conta_id = p_conta, data_baixa = p_data, valor_baixa = round(p_valor, 2) where id = p_titulo;
  insert into public.fin_movimentos (empresa_id, conta_id, titulo_id, tipo, valor, data, descricao)
  values (v_emp, p_conta, p_titulo, case when t.tipo = 'pagar' then 'saida' else 'entrada' end, round(p_valor, 2), p_data, t.descricao);
  perform set_config('gestcel.fin', '', true);
end $$;
grant execute on function public.fin_baixar(uuid, uuid, date, numeric) to authenticated;

create or replace function public.fin_estornar(p_titulo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); t public.fin_titulos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into t from public.fin_titulos where id = p_titulo and empresa_id = v_emp for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if t.status <> 'pago' then raise exception 'Esta conta não está baixada.'; end if;
  perform set_config('gestcel.fin', '1', true);
  delete from public.fin_movimentos where titulo_id = p_titulo;
  update public.fin_titulos set status = 'aberto', conta_id = null, data_baixa = null, valor_baixa = null where id = p_titulo;
  perform set_config('gestcel.fin', '', true);
end $$;
grant execute on function public.fin_estornar(uuid) to authenticated;

revoke execute on function public.fin_baixar(uuid, uuid, date, numeric) from public, anon;
revoke execute on function public.fin_estornar(uuid) from public, anon;
grant execute on function public.fin_baixar(uuid, uuid, date, numeric) to authenticated;
grant execute on function public.fin_estornar(uuid) to authenticated;
-- vencimento pode ficar em branco (conta sem data ainda)
alter table public.fin_titulos alter column vencimento drop not null;

-- corrigir a baixa de uma conta já paga/recebida (outra conta, data ou valor)
create or replace function public.fin_mudar_baixa(p_titulo uuid, p_conta uuid, p_data date, p_valor numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); t public.fin_titulos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into t from public.fin_titulos where id = p_titulo and empresa_id = v_emp for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if t.status <> 'pago' then raise exception 'Esta conta ainda não foi baixada.'; end if;
  if not exists (select 1 from public.fin_contas where id = p_conta and empresa_id = v_emp and (ativa or id = t.conta_id)) then raise exception 'Escolha uma conta válida.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.'; end if;
  if p_data is null then raise exception 'Informe a data.'; end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_titulos set conta_id = p_conta, data_baixa = p_data, valor_baixa = round(p_valor, 2) where id = p_titulo;
  update public.fin_movimentos set conta_id = p_conta, data = p_data, valor = round(p_valor, 2) where titulo_id = p_titulo;
  perform set_config('gestcel.fin', '', true);
end $$;
revoke execute on function public.fin_mudar_baixa(uuid, uuid, date, numeric) from public, anon;
grant execute on function public.fin_mudar_baixa(uuid, uuid, date, numeric) to authenticated;
