-- GestCel — Parte 42: valor de cada caixa (por empresa) + valor gravado em cada item de entrega

create table if not exists public.produto_valores (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  cadeira_id uuid not null references public.cadeiras(id) on delete cascade,
  valor numeric(12,2) not null check (valor >= 0),
  updated_at timestamptz not null default now(),
  primary key (empresa_id, cadeira_id)
);
alter table public.produto_valores enable row level security;
drop policy if exists produto_valores_ver on public.produto_valores;
create policy produto_valores_ver on public.produto_valores for select to authenticated
  using (public.meu_papel() = 'admin' or empresa_id = public.minha_empresa());

-- define (ou limpa, se vazio) o valor da caixa de um produto para a empresa do usuário
create or replace function public.definir_valor_caixa(p_cadeira uuid, p_valor numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa();
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from public.cadeiras where id = p_cadeira) then raise exception 'Produto inválido.'; end if;
  if p_valor is null then
    delete from public.produto_valores where empresa_id = v_emp and cadeira_id = p_cadeira;
  else
    if p_valor < 0 or p_valor > 9999999 then raise exception 'Valor inválido.'; end if;
    insert into public.produto_valores (empresa_id, cadeira_id, valor) values (v_emp, p_cadeira, round(p_valor, 2))
    on conflict (empresa_id, cadeira_id) do update set valor = excluded.valor, updated_at = now();
  end if;
end $$;
grant execute on function public.definir_valor_caixa(uuid, numeric) to authenticated;

-- valor da caixa no momento da entrega (não muda se o preço mudar depois)
alter table public.entrega_itens add column if not exists valor_unit numeric(12,2);

create or replace function public.criar_entrega(p jsonb, p_itens jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); v_num int; v_id uuid; it jsonb; v_cad public.cadeiras; v_cor public.cores;
        v_mov json; v_tokens int := 0; v_n int; v_val numeric;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  if not coalesce(public.tem_modulo('entregas'), false) then raise exception 'Seu usuário não tem acesso a este módulo.'; end if;
  if p_itens is null or jsonb_array_length(p_itens) = 0 then raise exception 'Inclua pelo menos um item na entrega.'; end if;
  if jsonb_array_length(p_itens) > 60 then raise exception 'No máximo 60 itens por entrega.'; end if;
  perform pg_advisory_xact_lock(hashtext('entrega' || v_emp::text));
  select coalesce(max(numero), 0) + 1 into v_num from public.entregas where empresa_id = v_emp;
  insert into public.entregas (empresa_id, numero, data, destinatario, recebedor, motorista, veiculo, pedido_ref, observacao)
  values (v_emp, v_num, coalesce(nullif(p->>'data', '')::date, current_date), coalesce(nullif(trim(p->>'destinatario'), ''), 'Cel Móveis'),
          nullif(trim(p->>'recebedor'), ''), nullif(trim(p->>'motorista'), ''), nullif(trim(p->>'veiculo'), ''),
          nullif(trim(p->>'pedido_ref'), ''), nullif(trim(p->>'observacao'), ''))
  returning id into v_id;
  for it in select * from jsonb_array_elements(p_itens) loop
    v_n := (it->>'caixas')::int;
    select * into v_cad from public.cadeiras where id = (it->>'cadeira_id')::uuid;
    select * into v_cor from public.cores where id = (it->>'cor_id')::uuid;
    if v_cad.id is null or v_cor.id is null then raise exception 'Produto ou tecido inválido.'; end if;
    -- valor informado no item; se não veio, usa o valor cadastrado no produto
    if nullif(trim(coalesce(it->>'valor', '')), '') is not null then
      v_val := (it->>'valor')::numeric;
      if v_val < 0 or v_val > 9999999 then raise exception 'Valor inválido.'; end if;
    else
      select valor into v_val from public.produto_valores where empresa_id = v_emp and cadeira_id = v_cad.id;
    end if;
    v_mov := public.movimentar_estoque(v_cad.id, v_cor.id, 'saida', v_n, null, 'Entrega nº ' || v_num, coalesce((it->>'etiquetas')::boolean, false));
    v_tokens := v_tokens + coalesce(json_array_length(v_mov->'tokens'), 0);
    insert into public.entrega_itens (entrega_id, empresa_id, cadeira_id, cor_id, produto, tecido, caixas, cadeiras, mov_id, valor_unit)
    values (v_id, v_emp, v_cad.id, v_cor.id, v_cad.nome, 'Tecido ' || v_cor.numero || coalesce(' – ' || v_cor.nome, ''), v_n,
            v_n * coalesce(v_cad.qtd_cadeiras, 0), (v_mov->>'mov_id')::uuid, case when v_val is null then null else round(v_val, 2) end);
  end loop;
  return json_build_object('id', v_id, 'numero', v_num, 'etiquetas', v_tokens);
end $$;
grant execute on function public.criar_entrega(jsonb, jsonb) to authenticated;
