-- GestCel — Parte 49: a terceirizada marca as próprias caixas como entregues (enquanto a Cel não usa o sistema)
-- registrar_recebimento / desfazer_recebimento passam a aceitar a terceirizada dona do pedido.
-- Baixas vindas de uma entrega só se desfazem cancelando a entrega.

create or replace function public.registrar_recebimento(p_item uuid, p_caixas int, p_data date, p_obs text)
returns void language plpgsql security definer set search_path = public as $$
declare v_item public.pedido_itens; v_status text; v_emp uuid;
begin
  select * into v_item from public.pedido_itens where id = p_item for update;
  if not found then raise exception 'Item não encontrado.'; end if;
  select status, empresa_id into v_status, v_emp from public.pedidos where id = v_item.pedido_id;
  if not (public.meu_papel() in ('admin','cel') or (public.meu_papel() = 'fornecedor' and v_emp = public.minha_empresa())) then
    raise exception 'Sem permissão.';
  end if;
  if v_status = 'cancelado' then raise exception 'Pedido cancelado.'; end if;
  if p_caixas is null or p_caixas < 1 then raise exception 'Informe a quantidade de caixas.'; end if;
  if v_item.caixas_recebidas + p_caixas > v_item.caixas then
    raise exception 'Quantidade maior que o que falta (faltam % caixas).', v_item.caixas - v_item.caixas_recebidas;
  end if;
  insert into public.recebimentos (item_id, caixas, data_recebimento, observacao)
  values (p_item, p_caixas, coalesce(p_data, current_date), nullif(trim(p_obs), ''));
  perform public.recalcular_item(p_item);
end $$;

create or replace function public.desfazer_recebimento(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_item uuid; v_ent uuid; v_emp uuid;
begin
  select r.item_id, r.entrega_id, pd.empresa_id into v_item, v_ent, v_emp
    from public.recebimentos r join public.pedido_itens i on i.id = r.item_id join public.pedidos pd on pd.id = i.pedido_id where r.id = p_id;
  if v_item is null then return; end if;
  if not (public.meu_papel() in ('admin','cel') or (public.meu_papel() = 'fornecedor' and v_emp = public.minha_empresa())) then
    raise exception 'Sem permissão.';
  end if;
  if v_ent is not null then raise exception 'Esta baixa veio de uma entrega. Para desfazer, cancele a entrega.'; end if;
  delete from public.recebimentos where id = p_id;
  perform public.recalcular_item(v_item);
end $$;
grant execute on function public.registrar_recebimento(uuid,int,date,text) to authenticated;
grant execute on function public.desfazer_recebimento(uuid) to authenticated;
