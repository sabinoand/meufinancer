-- GestCel — Parte 28: transferência entre contas, lançamento avulso, folha e avisos lidos

-- movimento pode existir sem conta a pagar/receber (avulso) ou fazer parte de uma transferência
alter table public.fin_movimentos alter column titulo_id drop not null;
alter table public.fin_movimentos add column transferencia_id uuid;
alter table public.fin_movimentos add column categoria_id uuid references public.fin_categorias(id) on delete set null;
alter table public.fin_movimentos add constraint fin_mov_origem_ck check (titulo_id is null or transferencia_id is null);
create index fin_mov_transf_idx on public.fin_movimentos (transferencia_id) where transferencia_id is not null;
create index fin_mov_data_idx on public.fin_movimentos (empresa_id, data);

alter table public.fin_recorrencias add column folha boolean not null default false;

-- transferência: sai de uma conta e entra na outra; não conta como pagamento nem recebimento
create or replace function public.fin_transferir(p_origem uuid, p_destino uuid, p_valor numeric, p_data date, p_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); o public.fin_contas%rowtype; d public.fin_contas%rowtype; v_t uuid := gen_random_uuid();
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  if p_origem is null or p_destino is null or p_origem = p_destino then raise exception 'Escolha duas contas diferentes.'; end if;
  select * into o from public.fin_contas where id = p_origem and empresa_id = v_emp and ativa;
  if not found then raise exception 'Conta de origem inválida.'; end if;
  select * into d from public.fin_contas where id = p_destino and empresa_id = v_emp and ativa;
  if not found then raise exception 'Conta de destino inválida.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.'; end if;
  if p_data is null then raise exception 'Informe a data.'; end if;
  if p_obs is not null and length(p_obs) > 100 then raise exception 'Observação muito longa.'; end if;
  insert into public.fin_movimentos (empresa_id, conta_id, transferencia_id, tipo, valor, data, descricao)
  values (v_emp, o.id, v_t, 'saida', round(p_valor, 2), p_data, left('Transferência para ' || d.nome || coalesce(' — ' || nullif(trim(p_obs), ''), ''), 160)),
         (v_emp, d.id, v_t, 'entrada', round(p_valor, 2), p_data, left('Transferência de ' || o.nome || coalesce(' — ' || nullif(trim(p_obs), ''), ''), 160));
end $$;

-- lançamento avulso: entrada ou saída direto na conta, sem criar conta a pagar/receber antes
create or replace function public.fin_lancar_avulso(p_conta uuid, p_tipo text, p_valor numeric, p_data date, p_descricao text, p_forma text default null, p_categoria uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa();
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  if p_tipo not in ('entrada','saida') then raise exception 'Tipo inválido.'; end if;
  if not exists (select 1 from public.fin_contas where id = p_conta and empresa_id = v_emp and ativa) then raise exception 'Escolha uma conta válida.'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Informe o valor.'; end if;
  if p_data is null then raise exception 'Informe a data.'; end if;
  if p_descricao is null or length(trim(p_descricao)) = 0 or length(p_descricao) > 120 then raise exception 'Informe a descrição.'; end if;
  if p_forma is not null and p_forma not in ('dinheiro','pix','cartao','cheque','outro') then raise exception 'Forma inválida.'; end if;
  if p_categoria is not null and not exists (
    select 1 from public.fin_categorias c join public.fin_grupos g on g.id = c.grupo_id
    where c.id = p_categoria and c.empresa_id = v_emp and g.tipo = case when p_tipo = 'saida' then 'pagar' else 'receber' end) then raise exception 'Categoria inválida.'; end if;
  insert into public.fin_movimentos (empresa_id, conta_id, tipo, valor, data, descricao, forma, categoria_id)
  values (v_emp, p_conta, p_tipo, round(p_valor, 2), p_data, trim(p_descricao), p_forma, p_categoria);
end $$;

-- apagar um avulso ou uma transferência (as baixas de contas se desfazem pelo estorno)
create or replace function public.fin_excluir_movimento(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); m public.fin_movimentos%rowtype;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into m from public.fin_movimentos where id = p_id and empresa_id = v_emp for update;
  if not found then raise exception 'Lançamento não encontrado.'; end if;
  if m.titulo_id is not null then raise exception 'Este lançamento vem de uma conta a pagar/receber: desfaça a baixa nela.'; end if;
  if m.transferencia_id is not null then delete from public.fin_movimentos where transferencia_id = m.transferencia_id and empresa_id = v_emp;
  else delete from public.fin_movimentos where id = p_id; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['fin_transferir(uuid,uuid,numeric,date,text)','fin_lancar_avulso(uuid,text,numeric,date,text,text,uuid)','fin_excluir_movimento(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- avisos já lidos (cada pessoa marca os seus)
create table public.avisos_lidos (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  chave text not null check (length(chave) between 1 and 120),
  lido_em timestamptz not null default now(),
  primary key (user_id, chave)
);
alter table public.avisos_lidos enable row level security;
create policy "avisos_lidos_meus" on public.avisos_lidos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
