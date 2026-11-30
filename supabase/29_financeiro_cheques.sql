-- GestCel — Parte 29: carteira de cheques (recebidos e emitidos)
-- Cheque só mexe no saldo quando é COMPENSADO. Compensar/desfazer só pelas funções abaixo.

create table public.fin_cheques (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  tipo text not null check (tipo in ('recebido','emitido')),
  numero text check (numero is null or length(numero) <= 20),
  banco text check (banco is null or length(banco) <= 40),
  pessoa text check (pessoa is null or length(pessoa) <= 80),          -- recebido: quem entregou; emitido: favorecido
  valor numeric(14,2) not null check (valor > 0 and valor < 1e11),
  data_emissao date,
  bom_para date,                                                        -- data combinada para depositar/compensar
  status text not null default 'carteira' check (status in ('carteira','depositado','emitido','compensado','devolvido','repassado','cancelado')),
  data_compensacao date,
  conta_id uuid references public.fin_contas(id) on delete restrict,   -- conta onde compensou
  titulo_id uuid references public.fin_titulos(id) on delete set null, -- conta a pagar/receber que este cheque paga
  observacao text check (observacao is null or length(observacao) <= 300),
  created_at timestamptz not null default now(),
  check ((tipo = 'recebido' and status in ('carteira','depositado','compensado','devolvido','repassado'))
      or (tipo = 'emitido' and status in ('emitido','compensado','devolvido','cancelado'))),
  check ((status = 'compensado') = (data_compensacao is not null and conta_id is not null))
);
create index fin_cheques_idx on public.fin_cheques (empresa_id, status, bom_para);

alter table public.fin_movimentos add column cheque_id uuid references public.fin_cheques(id) on delete cascade;
alter table public.fin_movimentos add constraint fin_mov_origem2_ck check (cheque_id is null or (titulo_id is null and transferencia_id is null));

alter table public.fin_cheques enable row level security;
create policy "fin_cheques_admin_ver" on public.fin_cheques for select to authenticated using (public.meu_papel() = 'admin');
create policy "fin_cheques_proprio" on public.fin_cheques for all to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa())
  with check (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa()
    and (titulo_id is null or exists (select 1 from public.fin_titulos t where t.id = titulo_id and t.empresa_id = fin_cheques.empresa_id)));

-- o app não consegue marcar "compensado" nem mexer em cheque compensado: só as funções
create or replace function public.fin_proteger_cheque() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('gestcel.fin', true), '') = '1' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'compensado' then raise exception 'Use "Compensar" para dar baixa no cheque.'; end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.empresa_id is distinct from old.empresa_id or new.tipo is distinct from old.tipo then raise exception 'Não é possível mudar o tipo do cheque.'; end if;
    if new.status = 'compensado' or old.status = 'compensado' then
      if new.status is distinct from old.status or new.valor is distinct from old.valor or new.conta_id is distinct from old.conta_id
         or new.data_compensacao is distinct from old.data_compensacao or new.titulo_id is distinct from old.titulo_id then
        raise exception 'Cheque compensado: use "Desfazer compensação" antes de alterar.';
      end if;
    end if;
    return new;
  else
    if old.status = 'compensado' then raise exception 'Desfaça a compensação antes de excluir o cheque.'; end if;
    return old;
  end if;
end $$;
create trigger fin_cheques_proteger before insert or update or delete on public.fin_cheques for each row execute function public.fin_proteger_cheque();

-- compensar: entra (recebido) ou sai (emitido) da conta. Se o cheque paga uma conta a pagar/receber, dá baixa nela.
create or replace function public.fin_cheque_compensar(p_cheque uuid, p_conta uuid, p_data date)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); c public.fin_cheques%rowtype; t public.fin_titulos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into c from public.fin_cheques where id = p_cheque and empresa_id = v_emp for update;
  if not found then raise exception 'Cheque não encontrado.'; end if;
  if c.status not in ('carteira','depositado','emitido') then raise exception 'Este cheque não está em aberto.'; end if;
  if not exists (select 1 from public.fin_contas where id = p_conta and empresa_id = v_emp and ativa) then raise exception 'Escolha uma conta válida.'; end if;
  if p_data is null then raise exception 'Informe a data.'; end if;
  if c.titulo_id is not null then select * into t from public.fin_titulos where id = c.titulo_id and empresa_id = v_emp for update; end if;
  if c.titulo_id is not null and found and t.status = 'aberto' then
    perform public.fin_baixar(t.id, p_conta, p_data, c.valor, 'cheque');
  else
    insert into public.fin_movimentos (empresa_id, conta_id, cheque_id, tipo, valor, data, descricao, forma)
    values (v_emp, p_conta, c.id, case when c.tipo = 'recebido' then 'entrada' else 'saida' end, c.valor, p_data,
            left('Cheque ' || coalesce(c.numero || ' ', '') || case when c.tipo = 'recebido' then 'de ' else 'para ' end || coalesce(c.pessoa, 'sem nome'), 160), 'cheque');
  end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_cheques set status = 'compensado', conta_id = p_conta, data_compensacao = p_data where id = c.id;
  perform set_config('gestcel.fin', '', true);
end $$;

create or replace function public.fin_cheque_desfazer(p_cheque uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); c public.fin_cheques%rowtype; t public.fin_titulos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into c from public.fin_cheques where id = p_cheque and empresa_id = v_emp for update;
  if not found then raise exception 'Cheque não encontrado.'; end if;
  if c.status <> 'compensado' then raise exception 'Este cheque não está compensado.'; end if;
  delete from public.fin_movimentos where cheque_id = c.id;
  if c.titulo_id is not null then
    select * into t from public.fin_titulos where id = c.titulo_id and empresa_id = v_emp for update;
    if found and t.status = 'pago' and t.conta_id = c.conta_id and t.data_baixa = c.data_compensacao and t.forma = 'cheque' then perform public.fin_estornar(t.id); end if;
  end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_cheques set status = case when tipo = 'recebido' then 'carteira' else 'emitido' end, conta_id = null, data_compensacao = null where id = c.id;
  perform set_config('gestcel.fin', '', true);
end $$;

-- avulso/transferência: movimento de cheque só se desfaz pelo cheque
create or replace function public.fin_excluir_movimento(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); m public.fin_movimentos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into m from public.fin_movimentos where id = p_id and empresa_id = v_emp for update;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  if m.titulo_id is not null then raise exception 'Este lançamento vem de uma conta a pagar/receber: desfaça a baixa nela.'; end if;
  if m.cheque_id is not null then raise exception 'Este lançamento vem de um cheque: use "Desfazer compensação" em Cheques.'; end if;
  if m.transferencia_id is not null then delete from public.fin_movimentos where transferencia_id = m.transferencia_id and empresa_id = v_emp;
  else delete from public.fin_movimentos where id = p_id; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['fin_cheque_compensar(uuid,uuid,date)','fin_cheque_desfazer(uuid)','fin_excluir_movimento(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
