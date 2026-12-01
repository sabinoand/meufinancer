-- GestCel — Parte 33: módulos por empresa e permissões por usuário

-- quais módulos cada terceirizada pode usar (as já existentes continuam com todos)
alter table public.empresas add column if not exists modulos text[] not null
  default array['pedidos','calendario','estoque','materia','requisicoes','fichas','carregamento','solicitacoes','rh','financeiro'];
-- por usuário: null = todos os módulos da empresa; ver_valores = pode ver preços e totais
alter table public.perfis add column if not exists modulos text[];
alter table public.perfis add column if not exists ver_valores boolean not null default true;

create or replace function public.tem_modulo(m text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when p.papel <> 'fornecedor' then true
              else coalesce(m = any(e.modulos), false) and (p.modulos is null or m = any(p.modulos)) end
  from public.perfis p left join public.empresas e on e.id = p.empresa_id
  where p.user_id = auth.uid() and p.ativo
$$;
revoke all on function public.tem_modulo(text) from public, anon;
grant execute on function public.tem_modulo(text) to authenticated;

create or replace function public.exigir_modulo() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(public.tem_modulo(tg_argv[0]), false) then
    raise exception 'Seu usuário não tem acesso a este módulo.';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('financeiro', array['fin_contas','fin_titulos','fin_movimentos','fin_grupos','fin_categorias','fin_recorrencias','fin_cheques']),
    ('rh', array['rh_setores','rh_funcionarios','rh_ausencias','rh_exames','rh_epi_tipos','rh_epi_trocas','rh_epi_nao_usa','rh_ponto','rh_vales','rh_vale_parcelas']),
    ('requisicoes', array['requisicoes','requisicao_itens']),
    ('materia', array['materias','materia_mov','materia_grupos']),
    ('estoque', array['estoque_mov']),
    ('fichas', array['fichas','ficha_pecas']),
    ('carregamento', array['caminhoes','caixas_tipo','carregamentos','carregamento_itens']),
    ('solicitacoes', array['solicitacoes','solicitacao_itens'])
  ) as t(modulo, tabelas) loop
    for i in 1 .. array_length(r.tabelas, 1) loop
      execute format('drop policy if exists modulo_%1$s on public.%1$I', r.tabelas[i]);
      execute format('create policy modulo_%1$s on public.%1$I as restrictive for all to authenticated using (coalesce(public.tem_modulo(%2$L), false)) with check (coalesce(public.tem_modulo(%2$L), false))', r.tabelas[i], r.modulo);
      -- gravações feitas por funções do sistema também respeitam o módulo (só financeiro e RH)
      if r.modulo in ('financeiro','rh') then
        execute format('drop trigger if exists exigir_modulo on public.%I', r.tabelas[i]);
        execute format('create trigger exigir_modulo before insert or update or delete on public.%I for each row execute function public.exigir_modulo(%L)', r.tabelas[i], r.modulo);
      end if;
    end loop;
  end loop;
end $$;
