-- GestCel — Parte 26: forma de pagamento (dinheiro, pix, cartão, cheque) e conta do tipo cheque
alter table public.fin_contas drop constraint fin_contas_tipo_check;
alter table public.fin_contas add constraint fin_contas_tipo_check check (tipo in ('banco','caixa','cheque','poupanca','outro'));
alter table public.fin_titulos add column forma text check (forma is null or forma in ('dinheiro','pix','cartao','cheque','outro'));
alter table public.fin_movimentos add column forma text check (forma is null or forma in ('dinheiro','pix','cartao','cheque','outro'));

drop function if exists public.fin_baixar(uuid, uuid, date, numeric);
drop function if exists public.fin_mudar_baixa(uuid, uuid, date, numeric);

create or replace function public.fin_baixar(p_titulo uuid, p_conta uuid, p_data date, p_valor numeric, p_forma text)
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
  if p_forma is null or p_forma not in ('dinheiro','pix','cartao','cheque','outro') then raise exception 'Escolha como foi pago.'; end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_titulos set status = 'pago', conta_id = p_conta, data_baixa = p_data, valor_baixa = round(p_valor, 2), forma = p_forma where id = p_titulo;
  insert into public.fin_movimentos (empresa_id, conta_id, titulo_id, tipo, valor, data, descricao, forma)
  values (v_emp, p_conta, p_titulo, case when t.tipo = 'pagar' then 'saida' else 'entrada' end, round(p_valor, 2), p_data, t.descricao, p_forma);
  perform set_config('gestcel.fin', '', true);
end $$;

create or replace function public.fin_mudar_baixa(p_titulo uuid, p_conta uuid, p_data date, p_valor numeric, p_forma text)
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
  if p_forma is not null and p_forma not in ('dinheiro','pix','cartao','cheque','outro') then raise exception 'Forma de pagamento inválida.'; end if;
  perform set_config('gestcel.fin', '1', true);
  update public.fin_titulos set conta_id = p_conta, data_baixa = p_data, valor_baixa = round(p_valor, 2), forma = p_forma where id = p_titulo;
  update public.fin_movimentos set conta_id = p_conta, data = p_data, valor = round(p_valor, 2), forma = p_forma where titulo_id = p_titulo;
  perform set_config('gestcel.fin', '', true);
end $$;

create or replace function public.fin_proteger_titulo() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('gestcel.fin', true), '') = '1' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'aberto' or new.forma is not null then raise exception 'Use a baixa para marcar como pago.'; end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status or new.conta_id is distinct from old.conta_id or new.forma is distinct from old.forma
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
  update public.fin_titulos set status = 'aberto', conta_id = null, data_baixa = null, valor_baixa = null, forma = null where id = p_titulo;
  perform set_config('gestcel.fin', '', true);
end $$;

revoke execute on function public.fin_baixar(uuid, uuid, date, numeric, text) from public, anon;
revoke execute on function public.fin_mudar_baixa(uuid, uuid, date, numeric, text) from public, anon;
grant execute on function public.fin_baixar(uuid, uuid, date, numeric, text) to authenticated;
grant execute on function public.fin_mudar_baixa(uuid, uuid, date, numeric, text) to authenticated;
