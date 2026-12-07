-- GestCel — Parte 41: módulo Entregas (documento de entrega em 2 vias, com a saída do estoque)

-- dados que saem no cabeçalho do documento (logo, CNPJ, endereço, telefone)
create table if not exists public.empresa_docs (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  logo text, cnpj text, endereco text, telefone text,
  updated_at timestamptz not null default now()
);
alter table public.empresa_docs enable row level security;
drop policy if exists empresa_docs_ver on public.empresa_docs;
create policy empresa_docs_ver on public.empresa_docs for select to authenticated
  using (public.meu_papel() = 'admin' or empresa_id = public.minha_empresa());

create or replace function public.salvar_dados_empresa(p jsonb, p_empresa uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid;
begin
  if public.meu_papel() = 'admin' then v_emp := p_empresa;
  elsif public.meu_papel() = 'fornecedor' then v_emp := public.minha_empresa();
  end if;
  if v_emp is null then raise exception 'Sem permissão.'; end if;
  if p ? 'logo' and coalesce(p->>'logo', '') <> '' then
    if left(p->>'logo', 11) <> 'data:image/' or length(p->>'logo') > 600000 then raise exception 'Logo inválida ou grande demais.'; end if;
  end if;
  insert into public.empresa_docs (empresa_id) values (v_emp) on conflict do nothing;
  update public.empresa_docs set
    logo = case when p ? 'logo' then nullif(p->>'logo', '') else logo end,
    cnpj = case when p ? 'cnpj' then nullif(trim(p->>'cnpj'), '') else cnpj end,
    endereco = case when p ? 'endereco' then nullif(trim(p->>'endereco'), '') else endereco end,
    telefone = case when p ? 'telefone' then nullif(trim(p->>'telefone'), '') else telefone end,
    updated_at = now()
  where empresa_id = v_emp;
end $$;
grant execute on function public.salvar_dados_empresa(jsonb, uuid) to authenticated;

create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  numero integer not null,
  data date not null default current_date,
  destinatario text not null default 'Cel Móveis',
  recebedor text,
  motorista text,
  veiculo text,
  pedido_ref text,
  observacao text,
  status text not null default 'emitida' check (status in ('emitida','assinada','cancelada')),
  assinada_em date,
  assinada_por text,
  criado_por uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (empresa_id, numero)
);
create table if not exists public.entrega_itens (
  id uuid primary key default gen_random_uuid(),
  entrega_id uuid not null references public.entregas(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id),
  cadeira_id uuid references public.cadeiras(id) on delete set null,
  cor_id uuid references public.cores(id) on delete set null,
  produto text not null,
  tecido text,
  caixas integer not null check (caixas > 0),
  cadeiras integer not null default 0,
  mov_id uuid references public.estoque_mov(id) on delete set null
);
create index if not exists entrega_itens_ent_idx on public.entrega_itens(entrega_id);
alter table public.entregas enable row level security;
alter table public.entrega_itens enable row level security;
drop policy if exists entregas_ver on public.entregas;
drop policy if exists entrega_itens_ver on public.entrega_itens;
create policy entregas_ver on public.entregas for select to authenticated
  using (public.meu_papel() = 'admin' or empresa_id = public.minha_empresa());
create policy entrega_itens_ver on public.entrega_itens for select to authenticated
  using (public.meu_papel() = 'admin' or empresa_id = public.minha_empresa());
-- módulo "entregas" também é garantido no banco
do $$ declare t text; begin
  foreach t in array array['entregas','entrega_itens','empresa_docs'] loop
    execute format('drop policy if exists modulo_%1$s on public.%1$I', t);
    execute format('create policy modulo_%1$s on public.%1$I as restrictive for all to authenticated using (coalesce(public.tem_modulo(''entregas''), false)) with check (coalesce(public.tem_modulo(''entregas''), false))', t);
  end loop;
end $$;

-- as empresas e usuários que já têm Estoque passam a ter Entregas
update public.empresas set modulos = array_append(modulos, 'entregas') where 'estoque' = any(modulos) and not 'entregas' = any(modulos);
update public.perfis set modulos = array_append(modulos, 'entregas') where modulos is not null and 'estoque' = any(modulos) and not 'entregas' = any(modulos);
alter table public.empresas alter column modulos set default
  array['pedidos','calendario','estoque','materia','requisicoes','fichas','carregamento','entregas','solicitacoes','rh','financeiro'];

-- cria a entrega e já dá a saída no estoque (tudo ou nada)
create or replace function public.criar_entrega(p jsonb, p_itens jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); v_num int; v_id uuid; it jsonb; v_cad public.cadeiras; v_cor public.cores;
        v_mov json; v_tokens int := 0; v_n int;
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
    v_mov := public.movimentar_estoque(v_cad.id, v_cor.id, 'saida', v_n, null, 'Entrega nº ' || v_num, coalesce((it->>'etiquetas')::boolean, false));
    v_tokens := v_tokens + coalesce(json_array_length(v_mov->'tokens'), 0);
    insert into public.entrega_itens (entrega_id, empresa_id, cadeira_id, cor_id, produto, tecido, caixas, cadeiras, mov_id)
    values (v_id, v_emp, v_cad.id, v_cor.id, v_cad.nome, 'Tecido ' || v_cor.numero || coalesce(' – ' || v_cor.nome, ''), v_n,
            v_n * coalesce(v_cad.qtd_cadeiras, 0), (v_mov->>'mov_id')::uuid);
  end loop;
  return json_build_object('id', v_id, 'numero', v_num, 'etiquetas', v_tokens);
end $$;
grant execute on function public.criar_entrega(jsonb, jsonb) to authenticated;

-- assinada / de volta para emitida
create or replace function public.entrega_assinar(p_id uuid, p_assinada boolean, p_data date, p_nome text)
returns void language plpgsql security definer set search_path = public as $$
declare e public.entregas;
begin
  select * into e from public.entregas where id = p_id;
  if not found or e.empresa_id is distinct from public.minha_empresa() or public.meu_papel() <> 'fornecedor' then raise exception 'Sem permissão.'; end if;
  if e.status = 'cancelada' then raise exception 'Entrega cancelada.'; end if;
  update public.entregas set status = case when p_assinada then 'assinada' else 'emitida' end,
    assinada_em = case when p_assinada then coalesce(p_data, current_date) end,
    assinada_por = case when p_assinada then nullif(trim(p_nome), '') end where id = p_id;
end $$;
grant execute on function public.entrega_assinar(uuid, boolean, date, text) to authenticated;

-- cancela e devolve as caixas para o estoque
create or replace function public.cancelar_entrega(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.entregas; r record;
begin
  select * into e from public.entregas where id = p_id;
  if not found or e.empresa_id is distinct from public.minha_empresa() or public.meu_papel() <> 'fornecedor' then raise exception 'Sem permissão.'; end if;
  if e.status = 'cancelada' then return; end if;
  if e.status = 'assinada' then raise exception 'Esta entrega já foi assinada. Reabra antes de cancelar.'; end if;
  for r in select mov_id from public.entrega_itens where entrega_id = p_id and mov_id is not null loop
    perform public.excluir_movimento(r.mov_id);
  end loop;
  update public.entrega_itens set mov_id = null where entrega_id = p_id;
  update public.entregas set status = 'cancelada' where id = p_id;
end $$;
grant execute on function public.cancelar_entrega(uuid) to authenticated;
