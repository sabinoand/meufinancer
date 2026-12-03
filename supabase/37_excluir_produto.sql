-- GestCel — Parte 37: excluir produto (só se nunca foi usado em pedido ou estoque)
create or replace function public.excluir_produto(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); v_papel text := public.meu_papel(); v_nome text;
begin
  if v_papel not in ('admin','cel','fornecedor') then raise exception 'Sem permissão.'; end if;
  if v_papel = 'fornecedor' and not coalesce(public.tem_modulo('fichas'), false) then raise exception 'Sem permissão.'; end if;
  select nome into v_nome from public.cadeiras where id = p_id;
  if v_nome is null then raise exception 'Produto não encontrado.'; end if;
  if exists (select 1 from public.pedido_itens where cadeira_id = p_id) then raise exception '“%” já foi usado em pedidos e não pode ser excluído.', v_nome; end if;
  if exists (select 1 from public.estoque_mov where cadeira_id = p_id) then raise exception '“%” tem movimentos de estoque e não pode ser excluído.', v_nome; end if;
  if exists (select 1 from public.fichas where cadeira_id = p_id and empresa_id is distinct from v_emp) then raise exception '“%” tem composição de outra empresa e não pode ser excluído.', v_nome; end if;
  delete from public.cadeiras where id = p_id;
end $$;
revoke all on function public.excluir_produto(uuid) from public, anon;
grant execute on function public.excluir_produto(uuid) to authenticated;
