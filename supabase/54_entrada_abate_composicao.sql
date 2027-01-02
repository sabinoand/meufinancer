-- GestCel — Parte 54: entrada de caixas prontas pode abater a composição do estoque de matéria-prima
-- Cada baixa de material fica ligada à entrada (estoque_mov_id): desfazer a entrada devolve o material sozinho.

alter table public.materia_mov add column if not exists estoque_mov_id uuid references public.estoque_mov(id) on delete cascade;
create index if not exists materia_mov_estoque_mov_idx on public.materia_mov (estoque_mov_id) where estoque_mov_id is not null;

create or replace function public.entrada_estoque_abatendo(p_cadeira uuid, p_cor uuid, p_caixas integer, p_obs text, p_consumos jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); v_res json; v_mov uuid; c jsonb; m public.materias; v_q numeric; v_saldo numeric; v_n int := 0;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  if p_consumos is null or jsonb_typeof(p_consumos) <> 'array' then raise exception 'Lista de materiais inválida.'; end if;
  if jsonb_array_length(p_consumos) > 60 then raise exception 'Materiais demais.'; end if;
  v_res := public.movimentar_estoque(p_cadeira, p_cor, 'entrada', p_caixas, null, p_obs, false);
  v_mov := (v_res ->> 'mov_id')::uuid;
  for c in select * from jsonb_array_elements(p_consumos) loop
    v_q := nullif(c ->> 'qtd', '')::numeric;
    if v_q is null or v_q <= 0 then continue; end if;
    select * into m from public.materias where id = (c ->> 'materia_id')::uuid;
    if not found or m.empresa_id is distinct from v_emp then raise exception 'Material não encontrado.'; end if;
    perform pg_advisory_xact_lock(hashtext(m.id::text));
    select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0) into v_saldo from public.materia_mov where materia_id = m.id;
    if v_q > v_saldo then raise exception 'Estoque insuficiente de % (precisa de %, saldo %).', m.nome, v_q, v_saldo; end if;
    insert into public.materia_mov (empresa_id, materia_id, tipo, quantidade, valor_unit, observacao, data, estoque_mov_id)
    values (v_emp, m.id, 'saida', v_q, m.valor, left('Caixas prontas: ' || p_caixas || ' cx', 160), current_date, v_mov);
    v_n := v_n + 1;
  end loop;
  return json_build_object('mov_id', v_mov, 'abatidos', v_n);
end $$;
revoke execute on function public.entrada_estoque_abatendo(uuid, uuid, integer, text, jsonb) from public, anon;
grant execute on function public.entrada_estoque_abatendo(uuid, uuid, integer, text, jsonb) to authenticated;
