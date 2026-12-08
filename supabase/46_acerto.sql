-- GestCel — Parte 46: Acerto com a Cel Móveis (entregas − requisições) e lançamento no Financeiro

create table if not exists public.acertos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  numero integer not null,
  titulo text check (titulo is null or length(titulo) <= 120),
  data date not null default current_date,
  obs text check (obs is null or length(obs) <= 500),
  total_entregas numeric(14,2) not null default 0,
  total_requisicoes numeric(14,2) not null default 0,
  saldo numeric(14,2) not null default 0,
  lancado boolean not null default false,
  parcelas jsonb not null default '[]'::jsonb,   -- [{valor, forma, data, conta_id, conta_nome, numero, banco, titulo_id, cheque_id}]
  criado_por uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (empresa_id, numero)
);
alter table public.acertos enable row level security;
drop policy if exists acertos_ver on public.acertos;
create policy acertos_ver on public.acertos for select to authenticated
  using (public.meu_papel() = 'admin' or empresa_id = public.minha_empresa());
drop policy if exists modulo_acertos on public.acertos;
create policy modulo_acertos on public.acertos as restrictive for all to authenticated
  using (coalesce(public.tem_modulo('acerto'), false)) with check (coalesce(public.tem_modulo('acerto'), false));

alter table public.entregas add column if not exists acerto_id uuid references public.acertos(id) on delete set null;
alter table public.requisicoes add column if not exists acerto_id uuid references public.acertos(id) on delete set null;
create index if not exists entregas_acerto_idx on public.entregas(acerto_id);
create index if not exists requisicoes_acerto_idx on public.requisicoes(acerto_id);

-- o que já entrou num acerto não pode mais ser alterado, cancelado ou apagado
create or replace function public.acerto_travar() returns trigger language plpgsql set search_path = public as $$
declare v uuid;
begin
  if coalesce(current_setting('gestcel.acerto', true), '') = '1' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_table_name = 'requisicao_itens' then
    select acerto_id into v from public.requisicoes where id = coalesce(case when tg_op = 'DELETE' then old.requisicao_id else new.requisicao_id end, old.requisicao_id);
  else
    v := old.acerto_id;
  end if;
  if v is not null then raise exception 'Este lançamento já está em um acerto. Desfaça o acerto para alterar.'; end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
drop trigger if exists acerto_travar on public.entregas;
create trigger acerto_travar before update or delete on public.entregas for each row execute function public.acerto_travar();
drop trigger if exists acerto_travar on public.requisicoes;
create trigger acerto_travar before update or delete on public.requisicoes for each row execute function public.acerto_travar();
drop trigger if exists acerto_travar on public.requisicao_itens;
create trigger acerto_travar before insert or update or delete on public.requisicao_itens for each row execute function public.acerto_travar();

create or replace function public.fechar_acerto(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_emp uuid := public.minha_empresa();
  v_ent uuid[]; v_req uuid[]; v_id uuid := gen_random_uuid(); v_num int;
  te numeric(14,2); tr numeric(14,2); sd numeric(14,2);
  v_data date := coalesce(nullif(p->>'data','')::date, current_date);
  v_lanc boolean := coalesce((p->>'lancar')::boolean, false);
  pa jsonb; pr jsonb; ps jsonb := '[]'::jsonb; soma numeric := 0; i int := 0;
  v_pessoa uuid; v_tit uuid; v_chq uuid; v_forma text; v_dt date; v_val numeric; v_conta uuid; v_cnome text; v_rot text;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  if not coalesce(public.tem_modulo('acerto'), false) then raise exception 'Seu usuário não tem acesso a este módulo.'; end if;
  select coalesce(array_agg(x::uuid), '{}') into v_ent from jsonb_array_elements_text(coalesce(p->'entregas', '[]'::jsonb)) x;
  select coalesce(array_agg(x::uuid), '{}') into v_req from jsonb_array_elements_text(coalesce(p->'requisicoes', '[]'::jsonb)) x;
  if cardinality(v_ent) + cardinality(v_req) = 0 then raise exception 'Marque ao menos uma entrega ou requisição.'; end if;
  perform 1 from public.empresas where id = v_emp for update;

  if (select count(*) from public.entregas where id = any(v_ent) and empresa_id = v_emp and acerto_id is null and status <> 'cancelada') <> cardinality(v_ent) then
    raise exception 'Alguma entrega não está mais disponível para acerto. Atualize a tela.'; end if;
  if (select count(*) from public.requisicoes where id = any(v_req) and empresa_id = v_emp and acerto_id is null and paga_em is null) <> cardinality(v_req) then
    raise exception 'Alguma requisição não está mais disponível para acerto. Atualize a tela.'; end if;

  select coalesce(round(sum(i.caixas * coalesce(i.valor_unit, 0)), 2), 0) into te from public.entrega_itens i where i.entrega_id = any(v_ent);
  select coalesce(round(sum(i.total), 2), 0) into tr from public.requisicao_itens i where i.requisicao_id = any(v_req);
  sd := te - tr;

  if v_lanc then
    if not coalesce(public.tem_modulo('financeiro'), false) then raise exception 'Seu usuário não tem acesso ao Financeiro.'; end if;
    if sd <= 0 then raise exception 'Só dá para lançar no Financeiro quando o valor final é positivo.'; end if;
    if jsonb_array_length(coalesce(p->'parcelas', '[]'::jsonb)) = 0 then raise exception 'Informe como o valor vai entrar.'; end if;
    for pa in select * from jsonb_array_elements(p->'parcelas') loop
      soma := soma + round((pa->>'valor')::numeric, 2);
    end loop;
    if soma <> sd then raise exception 'As entradas somam % e o valor final é %.', soma, sd; end if;
  end if;

  select coalesce(max(numero), 0) + 1 into v_num from public.acertos where empresa_id = v_emp;
  insert into public.acertos (id, empresa_id, numero, titulo, data, obs, total_entregas, total_requisicoes, saldo)
  values (v_id, v_emp, v_num, nullif(trim(p->>'titulo'), ''), v_data, nullif(trim(p->>'obs'), ''), te, tr, sd);

  perform set_config('gestcel.acerto', '1', true);
  update public.entregas set acerto_id = v_id where id = any(v_ent);
  update public.requisicoes set acerto_id = v_id, paga_em = v_data where id = any(v_req);
  perform set_config('gestcel.acerto', '', true);

  if v_lanc then
    select id into v_pessoa from public.fin_pessoas where empresa_id = v_emp and nome ilike 'cel m%veis%' order by ativo desc limit 1;
    perform set_config('gestcel.fin', '1', true);
    for pa in select * from jsonb_array_elements(p->'parcelas') loop
      i := i + 1;
      v_val := round((pa->>'valor')::numeric, 2);
      v_forma := coalesce(pa->>'forma', 'outro');
      if v_val <= 0 then raise exception 'Valor de entrada inválido.'; end if;
      if v_forma not in ('nota','cheque','pix','dinheiro','outro') then raise exception 'Forma de entrada inválida.'; end if;
      v_dt := nullif(pa->>'data', '')::date;
      if v_dt is null then raise exception 'Informe a data de entrada no caixa.'; end if;
      v_conta := nullif(pa->>'conta_id', '')::uuid; v_cnome := null;
      if v_conta is not null then
        select nome into v_cnome from public.fin_contas where id = v_conta and empresa_id = v_emp;
        if not found then raise exception 'Conta de destino inválida.'; end if;
      end if;
      v_rot := case v_forma when 'nota' then 'Nota / depósito em conta' when 'cheque' then 'Cheque' when 'pix' then 'Pix' when 'dinheiro' then 'Dinheiro' else 'Outro' end;
      insert into public.fin_titulos (empresa_id, tipo, descricao, pessoa, pessoa_id, valor, vencimento, observacao, origem_ref)
      values (v_emp, 'receber', left('Acerto nº ' || v_num || ' — ' || v_rot, 120), 'Cel Móveis', v_pessoa, v_val, v_dt,
              left('Acerto nº ' || v_num || '. Entra por: ' || v_rot || coalesce('. Conta: ' || v_cnome, ''), 300), 'acerto:' || v_id || ':' || i)
      returning id into v_tit;
      v_chq := null;
      if v_forma = 'cheque' then
        insert into public.fin_cheques (empresa_id, tipo, numero, banco, pessoa, valor, bom_para, status, titulo_id, observacao)
        values (v_emp, 'recebido', nullif(trim(pa->>'numero'), ''), nullif(trim(pa->>'banco'), ''), 'Cel Móveis', v_val, v_dt, 'carteira', v_tit, 'Acerto nº ' || v_num)
        returning id into v_chq;
      end if;
      ps := ps || jsonb_build_array(jsonb_build_object('valor', v_val, 'forma', v_forma, 'data', v_dt, 'conta_id', v_conta, 'conta_nome', v_cnome,
              'numero', nullif(trim(pa->>'numero'), ''), 'banco', nullif(trim(pa->>'banco'), ''), 'titulo_id', v_tit, 'cheque_id', v_chq));
    end loop;
    perform set_config('gestcel.fin', '', true);
    update public.acertos set lancado = true, parcelas = ps where id = v_id;
  end if;
  return v_id;
end $$;
grant execute on function public.fechar_acerto(jsonb) to authenticated;

create or replace function public.desfazer_acerto(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.acertos; pa jsonb; t public.fin_titulos; c public.fin_cheques;
begin
  select * into a from public.acertos where id = p_id;
  if not found or a.empresa_id is distinct from public.minha_empresa() or public.meu_papel() <> 'fornecedor' then raise exception 'Sem permissão.'; end if;
  if not coalesce(public.tem_modulo('acerto'), false) then raise exception 'Seu usuário não tem acesso a este módulo.'; end if;
  for pa in select * from jsonb_array_elements(a.parcelas) loop
    select * into t from public.fin_titulos where id = nullif(pa->>'titulo_id', '')::uuid;
    if found and t.status = 'pago' then raise exception 'Um valor deste acerto já foi recebido no Financeiro. Estorne a baixa antes de desfazer.'; end if;
    select * into c from public.fin_cheques where id = nullif(pa->>'cheque_id', '')::uuid;
    if found and c.status <> 'carteira' then raise exception 'Um cheque deste acerto já foi depositado ou compensado. Resolva no Financeiro antes de desfazer.'; end if;
  end loop;
  perform set_config('gestcel.fin', '1', true);
  for pa in select * from jsonb_array_elements(a.parcelas) loop
    delete from public.fin_cheques where id = nullif(pa->>'cheque_id', '')::uuid;
    delete from public.fin_titulos where id = nullif(pa->>'titulo_id', '')::uuid;
  end loop;
  perform set_config('gestcel.fin', '', true);
  perform set_config('gestcel.acerto', '1', true);
  update public.entregas set acerto_id = null where acerto_id = p_id;
  update public.requisicoes set acerto_id = null, paga_em = null where acerto_id = p_id;
  perform set_config('gestcel.acerto', '', true);
  delete from public.acertos where id = p_id;
end $$;
grant execute on function public.desfazer_acerto(uuid) to authenticated;

-- módulo "acerto": quem já tem entregas e requisições passa a ter
alter table public.empresas alter column modulos set default
  array['pedidos','calendario','estoque','materia','requisicoes','fichas','carregamento','entregas','solicitacoes','rh','financeiro','acerto'];
update public.empresas set modulos = array_append(modulos, 'acerto')
  where 'entregas' = any(modulos) and 'requisicoes' = any(modulos) and not ('acerto' = any(modulos));
update public.perfis set modulos = array_append(modulos, 'acerto')
  where modulos is not null and 'entregas' = any(modulos) and 'requisicoes' = any(modulos) and not ('acerto' = any(modulos));
