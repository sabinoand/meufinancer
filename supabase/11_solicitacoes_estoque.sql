-- GestCel — Parte 8b: ao concluir a solicitação baixa o estoque do almoxarifado;
-- a terceirizada pode lançar os itens recebidos no próprio estoque de matéria-prima.
alter table public.solicitacoes add column if not exists no_estoque_em timestamptz;

create or replace function public.atualizar_solicitacao(p_id uuid, p_acao text, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.solicitacoes; v_papel text := public.meu_papel(); r record; v_saldo numeric; v_emp text;
begin
  select * into s from public.solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.'; end if;

  if v_papel = 'fornecedor' then
    if s.empresa_id is distinct from public.minha_empresa() then raise exception 'Solicitação não encontrada.'; end if;
    if p_acao <> 'cancelar' then raise exception 'Sem permissão.'; end if;
    if s.status not in ('solicitado','confirmado') then raise exception 'Já está em separação ou finalizada; fale com o almoxarife.'; end if;
    update public.solicitacoes set status = 'cancelado', atualizado_em = now() where id = p_id;

  elsif v_papel = 'almoxarife' then
    if p_acao = 'confirmar' then
      if s.status <> 'solicitado' then raise exception 'Só dá para confirmar uma solicitação nova.'; end if;
      update public.solicitacoes set status = 'confirmado', confirmado_em = now(), atualizado_em = now(), motivo = null where id = p_id;
    elsif p_acao = 'recusar' then
      if s.status not in ('solicitado','confirmado') then raise exception 'Não dá para recusar neste status.'; end if;
      update public.solicitacoes set status = 'recusado', motivo = nullif(trim(p_motivo), ''), atualizado_em = now() where id = p_id;
    elsif p_acao = 'separar' then
      if s.status <> 'confirmado' then raise exception 'Confirme a solicitação antes de separar.'; end if;
      update public.solicitacoes set status = 'em_separacao', separacao_em = now(), atualizado_em = now() where id = p_id;
    elsif p_acao = 'concluir' then
      if s.status <> 'em_separacao' then raise exception 'Coloque em separação antes de concluir.'; end if;
      select nome into v_emp from public.empresas where id = s.empresa_id;
      -- baixa no estoque (tudo ou nada: se faltar algum item, nada é concluído)
      for r in select si.item_id, si.descricao, si.unidade, sum(si.quantidade) q
               from public.solicitacao_itens si where si.solicitacao_id = p_id group by 1,2,3 loop
        perform pg_advisory_xact_lock(hashtext(r.item_id::text));
        select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0) into v_saldo
          from public.almox_mov where item_id = r.item_id;
        if r.q > v_saldo then
          raise exception 'Estoque insuficiente de "%": pedido % %, em estoque % %. Registre a entrada no Almoxarifado e tente de novo.', r.descricao, r.q, r.unidade, v_saldo, r.unidade;
        end if;
        insert into public.almox_mov (item_id, tipo, quantidade, observacao, data)
        values (r.item_id, 'saida', r.q, 'Solicitação #' || s.numero || ' — ' || coalesce(v_emp, ''), current_date);
      end loop;
      update public.solicitacoes set status = 'concluido', concluido_em = now(), atualizado_em = now() where id = p_id;
    else
      raise exception 'Ação inválida.';
    end if;
  else
    raise exception 'Sem permissão.';
  end if;
end $$;

-- terceirizada lança no próprio estoque o material recebido (cria o item se ainda não existir)
create or replace function public.solicitacao_para_estoque(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.solicitacoes; v_emp uuid := public.minha_empresa(); r record; v_mat uuid; v_grupo uuid; a public.almox_itens;
begin
  if public.meu_papel() <> 'fornecedor' then raise exception 'Sem permissão.'; end if;
  select * into s from public.solicitacoes where id = p_id for update;
  if not found or s.empresa_id is distinct from v_emp then raise exception 'Solicitação não encontrada.'; end if;
  if s.status <> 'concluido' then raise exception 'Só dá para lançar no estoque depois de concluída.'; end if;
  if s.no_estoque_em is not null then raise exception 'Esta solicitação já foi lançada no seu estoque.'; end if;

  for r in select * from public.solicitacao_itens where solicitacao_id = p_id loop
    select * into a from public.almox_itens where id = r.item_id;
    select id into v_mat from public.materias where empresa_id = v_emp and lower(nome) = lower(r.descricao);
    if v_mat is null then
      v_grupo := null;
      if a.grupo is not null then
        select id into v_grupo from public.materia_grupos where empresa_id = v_emp and lower(nome) = lower(a.grupo);
        if v_grupo is null then
          insert into public.materia_grupos (empresa_id, nome) values (v_emp, a.grupo) returning id into v_grupo;
        end if;
      end if;
      insert into public.materias (empresa_id, nome, unidade, valor, grupo_id)
      values (v_emp, r.descricao, r.unidade, coalesce(a.valor, 0), v_grupo) returning id into v_mat;
    end if;
    insert into public.materia_mov (empresa_id, materia_id, tipo, quantidade, valor_unit, observacao, data)
    values (v_emp, v_mat, 'entrada', r.quantidade, coalesce(a.valor, 0), 'Solicitação #' || s.numero, current_date);
  end loop;
  update public.solicitacoes set no_estoque_em = now() where id = p_id;
end $$;

grant execute on function public.solicitacao_para_estoque(uuid) to authenticated;
