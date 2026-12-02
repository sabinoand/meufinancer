-- GestCel — Parte 34: por enquanto cada terceirizada lança e controla os próprios pedidos
create policy "pedidos_forn_inserir" on public.pedidos for insert to authenticated
  with check (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa());
create policy "pedidos_forn_editar" on public.pedidos for update to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa())
  with check (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa());
create policy "pedidos_forn_excluir" on public.pedidos for delete to authenticated
  using (public.meu_papel() = 'fornecedor' and empresa_id = public.minha_empresa());

create policy "itens_forn_escreve" on public.pedido_itens for all to authenticated
  using (public.meu_papel() = 'fornecedor' and exists (select 1 from public.pedidos p where p.id = pedido_id and p.empresa_id = public.minha_empresa()))
  with check (public.meu_papel() = 'fornecedor' and exists (select 1 from public.pedidos p where p.id = pedido_id and p.empresa_id = public.minha_empresa()));

-- cadastrar cadeira e tecido novos (a lista é compartilhada; editar e apagar continua com Cel/administrador)
create policy "cadeiras_forn_criar" on public.cadeiras for insert to authenticated with check (public.meu_papel() = 'fornecedor');
create policy "cores_forn_criar" on public.cores for insert to authenticated with check (public.meu_papel() = 'fornecedor');
