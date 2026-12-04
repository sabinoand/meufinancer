-- Produto passa a ser só nome + tipo de caixa; o tecido vem do pedido/estoque.
-- Metragem diferente por tecido (opcional) em ficha_peca_tecidos.
create table if not exists public.ficha_peca_tecidos (
  id uuid primary key default gen_random_uuid(),
  peca_id uuid not null references public.ficha_pecas(id) on delete cascade,
  empresa_id uuid not null,
  cor_id uuid not null references public.cores(id),
  quantidade numeric not null check (quantidade > 0),
  created_at timestamptz not null default now(),
  unique (peca_id, cor_id)
);
alter table public.ficha_peca_tecidos enable row level security;
create policy modulo_ficha_peca_tecidos on public.ficha_peca_tecidos as restrictive for all
  using (coalesce(tem_modulo('fichas'), false)) with check (coalesce(tem_modulo('fichas'), false));
create policy fpt_admin_ver on public.ficha_peca_tecidos for select using (meu_papel() = 'admin');
create policy fpt_proprias on public.ficha_peca_tecidos for all
  using (meu_papel() = 'fornecedor' and empresa_id = minha_empresa())
  with check (meu_papel() = 'fornecedor' and empresa_id = minha_empresa()
    and exists (select 1 from public.ficha_pecas p where p.id = peca_id and p.empresa_id = ficha_peca_tecidos.empresa_id));

update public.cadeiras set nome = coalesce(nome_base, nome), cor_id = null where cor_id is not null;
