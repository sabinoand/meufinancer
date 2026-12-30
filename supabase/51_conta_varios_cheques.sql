-- GestCel — Parte 51: uma conta paga com VÁRIOS cheques
-- A conta só é baixada quando o ÚLTIMO cheque dela é compensado. Cada cheque compensado antes disso
-- move o saldo sozinho (movimento do cheque). Conta com um cheque só continua igual a antes.

create or replace function public.fin_cheque_compensar(p_cheque uuid, p_conta uuid, p_data date)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); c public.fin_cheques%rowtype; t public.fin_titulos%rowtype;
        v_outros int := 0; v_abertos int := 0; v_soma numeric := 0;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into c from public.fin_cheques where id = p_cheque and empresa_id = v_emp for update;
  if not found then raise exception 'Cheque não encontrado.'; end if;
  if c.status not in ('carteira','depositado','emitido') then raise exception 'Este cheque não está em aberto.'; end if;
  if not exists (select 1 from public.fin_contas where id = p_conta and empresa_id = v_emp and ativa) then raise exception 'Escolha uma conta válida.'; end if;
  if p_data is null then raise exception 'Informe a data.'; end if;
  if c.titulo_id is not null then
    select * into t from public.fin_titulos where id = c.titulo_id and empresa_id = v_emp for update;
    select count(*), count(*) filter (where status in ('carteira','depositado','emitido')), coalesce(sum(valor) filter (where status = 'compensado'), 0)
      into v_outros, v_abertos, v_soma
      from public.fin_cheques where titulo_id = c.titulo_id and id <> c.id and status in ('carteira','depositado','emitido','compensado');
  end if;

  if c.titulo_id is not null and t.id is not null and t.status = 'aberto' and v_outros = 0 then
    -- um cheque só para a conta: baixa a conta inteira (como sempre foi)
    perform public.fin_baixar(t.id, p_conta, p_data, c.valor, 'cheque');
  else
    insert into public.fin_movimentos (empresa_id, conta_id, cheque_id, tipo, valor, data, descricao, forma)
    values (v_emp, p_conta, c.id, case when c.tipo = 'recebido' then 'entrada' else 'saida' end, c.valor, p_data,
            left('Cheque ' || coalesce(c.numero || ' ', '') || case when c.tipo = 'recebido' then 'de ' else 'para ' end || coalesce(c.pessoa, 'sem nome'), 160), 'cheque');
    -- era o último cheque em aberto da conta: marca a conta como paga (o dinheiro já saiu pelos movimentos dos cheques)
    if c.titulo_id is not null and t.id is not null and t.status = 'aberto' and v_abertos = 0 then
      perform set_config('gestcel.fin', '1', true);
      update public.fin_titulos set status = 'pago', conta_id = p_conta, data_baixa = p_data, valor_baixa = round(v_soma + c.valor, 2), forma = 'cheque' where id = t.id;
      perform set_config('gestcel.fin', '', true);
    end if;
  end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_cheques set status = 'compensado', conta_id = p_conta, data_compensacao = p_data where id = c.id;
  perform set_config('gestcel.fin', '', true);
end $$;

create or replace function public.fin_cheque_desfazer(p_cheque uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); c public.fin_cheques%rowtype; t public.fin_titulos%rowtype; v_outros int := 0;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  select * into c from public.fin_cheques where id = p_cheque and empresa_id = v_emp for update;
  if not found then raise exception 'Cheque não encontrado.'; end if;
  if c.status <> 'compensado' then raise exception 'Este cheque não está compensado.'; end if;
  delete from public.fin_movimentos where cheque_id = c.id;
  if c.titulo_id is not null then
    select * into t from public.fin_titulos where id = c.titulo_id and empresa_id = v_emp for update;
    select count(*) into v_outros from public.fin_cheques where titulo_id = c.titulo_id and id <> c.id and status in ('carteira','depositado','emitido','compensado');
    if t.status = 'pago' and t.forma = 'cheque'
       and ((t.conta_id = c.conta_id and t.data_baixa = c.data_compensacao) or v_outros > 0) then
      perform public.fin_estornar(t.id);
    end if;
  end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_cheques set status = case when tipo = 'recebido' then 'carteira' else 'emitido' end, conta_id = null, data_compensacao = null where id = c.id;
  perform set_config('gestcel.fin', '', true);
end $$;

do $$
declare f text;
begin
  foreach f in array array['fin_cheque_compensar(uuid,uuid,date)','fin_cheque_desfazer(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
