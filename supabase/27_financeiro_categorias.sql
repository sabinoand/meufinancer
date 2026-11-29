-- GestCel — Parte 27: grupos e categorias do Financeiro + pagamentos que se repetem (quinzenal, 5º dia útil, mensal)

create table public.fin_grupos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  tipo text not null check (tipo in ('pagar','receber')),
  nome text not null check (length(trim(nome)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index fin_grupos_uq on public.fin_grupos (empresa_id, tipo, lower(trim(nome)));

create table public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  grupo_id uuid not null references public.fin_grupos(id) on delete restrict,
  nome text not null check (length(trim(nome)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index fin_categorias_uq on public.fin_categorias (grupo_id, lower(trim(nome)));

-- regra que cria contas sozinha: mensal (dia fixo), quinzenal (a cada 15 dias corridos) ou n-ésimo dia útil do mês
create table public.fin_recorrencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  tipo text not null check (tipo in ('pagar','receber')),
  descricao text not null check (length(trim(descricao)) between 1 and 120),
  pessoa text check (pessoa is null or length(pessoa) <= 80),
  valor numeric(14,2) not null check (valor > 0 and valor < 1e11),
  categoria_id uuid references public.fin_categorias(id) on delete set null,
  regra text not null check (regra in ('mensal','quinzenal','dia_util')),
  dia int check (dia between 1 and 31),         -- regra mensal
  n_util int check (n_util between 1 and 23),   -- regra dia_util
  inicio date not null,                          -- primeiro vencimento (quinzenal conta de 15 em 15 a partir dele)
  ativa boolean not null default true,
  gerado_ate date,                               -- até onde as contas já foram criadas
  created_at timestamptz not null default now(),
  check ((regra = 'mensal' and dia is not null) or (regra = 'dia_util' and n_util is not null) or regra = 'quinzenal')
);

alter table public.fin_titulos add column categoria_id uuid references public.fin_categorias(id) on delete set null;
alter table public.fin_titulos add column recorrencia_id uuid references public.fin_recorrencias(id) on delete set null;
create unique index fin_titulos_rec_uq on public.fin_titulos (recorrencia_id, vencimento) where recorrencia_id is not null;
create index fin_titulos_cat_idx on public.fin_titulos (categoria_id);

do $$
declare t text;
begin
  foreach t in array array['fin_grupos','fin_categorias','fin_recorrencias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s_admin_ver" on public.%I for select to authenticated using (public.meu_papel() = ''admin'')', t, t);
    execute format('create policy "%s_proprio" on public.%I for all to authenticated using (public.meu_papel() = ''fornecedor'' and empresa_id = public.minha_empresa()) with check (public.meu_papel() = ''fornecedor'' and empresa_id = public.minha_empresa())', t, t);
  end loop;
end $$;
-- categoria/grupo e recorrência sempre da própria empresa
create or replace function public.fin_checar_vinculos() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'fin_categorias' then
    if not exists (select 1 from public.fin_grupos g where g.id = new.grupo_id and g.empresa_id = new.empresa_id) then raise exception 'Grupo inválido.'; end if;
  else
    if new.categoria_id is not null and not exists (select 1 from public.fin_categorias c where c.id = new.categoria_id and c.empresa_id = new.empresa_id) then raise exception 'Categoria inválida.'; end if;
  end if;
  return new;
end $$;
create trigger fin_categorias_vinculo before insert or update on public.fin_categorias for each row execute function public.fin_checar_vinculos();
create trigger fin_titulos_vinculo before insert or update of categoria_id on public.fin_titulos for each row execute function public.fin_checar_vinculos();
create trigger fin_recorr_vinculo before insert or update of categoria_id on public.fin_recorrencias for each row execute function public.fin_checar_vinculos();

-- feriados nacionais do ano (fixos + Sexta-feira Santa)
create or replace function public.fin_feriados(p_ano int) returns setof date language plpgsql immutable set search_path = public as $$
declare a int := p_ano % 19; b int := p_ano / 100; c int := p_ano % 100; d int := b / 4; e int := b % 4; f int := (b + 8) / 25;
  g int := (b - f + 1) / 3; h int := (19 * a + b - d - g + 15) % 30; i int := c / 4; k int := c % 4; l int := (32 + 2 * e + 2 * i - h - k) % 7;
  m int := (a + 11 * h + 22 * l) / 451; mes int := (h + l - 7 * m + 114) / 31; dia int := ((h + l - 7 * m + 114) % 31) + 1; pascoa date;
begin
  pascoa := make_date(p_ano, mes, dia);
  return next make_date(p_ano, 1, 1); return next pascoa - 2; return next make_date(p_ano, 4, 21); return next make_date(p_ano, 5, 1);
  return next make_date(p_ano, 9, 7); return next make_date(p_ano, 10, 12); return next make_date(p_ano, 11, 2); return next make_date(p_ano, 11, 15);
  return next make_date(p_ano, 11, 20); return next make_date(p_ano, 12, 25);
end $$;

-- n-ésimo dia útil do mês (segunda a sábado, sem feriado nacional — regra do pagamento de salário)
create or replace function public.fin_dia_util(p_ano int, p_mes int, p_n int) returns date language plpgsql immutable set search_path = public as $$
declare d date := make_date(p_ano, p_mes, 1); cont int := 0; fer date[];
begin
  select array_agg(x) into fer from public.fin_feriados(p_ano) x;
  loop
    if extract(dow from d) <> 0 and not (d = any(fer)) then cont := cont + 1; if cont = p_n then return d; end if; end if;
    d := d + 1;
  end loop;
end $$;

-- cria as contas das regras ativas até X dias à frente (só o que ainda não foi criado; apagar uma conta não a recria)
create or replace function public.fin_gerar_recorrencias(p_dias int default 60) returns int language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.minha_empresa(); r public.fin_recorrencias%rowtype; lim date := current_date + greatest(least(coalesce(p_dias, 60), 400), 1);
  de date; d date; n int := 0; m date; dm date; li int;
begin
  if public.meu_papel() <> 'fornecedor' or v_emp is null then raise exception 'Sem permissão.'; end if;
  for r in select * from public.fin_recorrencias where empresa_id = v_emp and ativa for update loop
    de := coalesce(r.gerado_ate + 1, r.inicio);
    if de < r.inicio then de := r.inicio; end if;
    if r.regra = 'quinzenal' then
      d := r.inicio; while d <= lim loop
        if d >= de then insert into public.fin_titulos (empresa_id, tipo, descricao, pessoa, valor, vencimento, categoria_id, recorrencia_id) values (v_emp, r.tipo, r.descricao, r.pessoa, r.valor, d, r.categoria_id, r.id) on conflict do nothing; get diagnostics li = row_count; n := n + li; end if;
        d := d + 15; end loop;
    else
      m := date_trunc('month', de)::date;
      while m <= lim loop
        if r.regra = 'mensal' then dm := m + (least(r.dia, extract(day from (m + interval '1 month - 1 day'))::int) - 1);
        else dm := public.fin_dia_util(extract(year from m)::int, extract(month from m)::int, r.n_util); end if;
        if dm >= de and dm <= lim then insert into public.fin_titulos (empresa_id, tipo, descricao, pessoa, valor, vencimento, categoria_id, recorrencia_id) values (v_emp, r.tipo, r.descricao, r.pessoa, r.valor, dm, r.categoria_id, r.id) on conflict do nothing; get diagnostics li = row_count; n := n + li; end if;
        m := (m + interval '1 month')::date;
      end loop;
    end if;
    update public.fin_recorrencias set gerado_ate = lim where id = r.id;
  end loop;
  return n;
end $$;
revoke execute on function public.fin_gerar_recorrencias(int) from public, anon;
grant execute on function public.fin_gerar_recorrencias(int) to authenticated;
revoke execute on function public.fin_dia_util(int, int, int) from public, anon;
revoke execute on function public.fin_feriados(int) from public, anon;
grant execute on function public.fin_dia_util(int, int, int) to authenticated;
grant execute on function public.fin_feriados(int) to authenticated;

-- categorias de texto livre que já existiam passam a ser categorias do grupo "Outros"
insert into public.fin_grupos (empresa_id, tipo, nome)
select distinct empresa_id, tipo, 'Outros' from public.fin_titulos where categoria is not null and trim(categoria) <> '';
insert into public.fin_categorias (empresa_id, grupo_id, nome)
select distinct t.empresa_id, g.id, trim(t.categoria) from public.fin_titulos t
join public.fin_grupos g on g.empresa_id = t.empresa_id and g.tipo = t.tipo and g.nome = 'Outros'
where t.categoria is not null and trim(t.categoria) <> '';
update public.fin_titulos t set categoria_id = c.id from public.fin_categorias c join public.fin_grupos g on g.id = c.grupo_id
where t.categoria is not null and g.empresa_id = t.empresa_id and g.tipo = t.tipo and g.nome = 'Outros' and lower(c.nome) = lower(trim(t.categoria)) and c.empresa_id = t.empresa_id;
