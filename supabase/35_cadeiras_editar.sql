-- GestCel — Parte 35: terceirizada pode renomear cadeira (lista compartilhada)
create policy "cadeiras_forn_editar" on public.cadeiras for update to authenticated using (public.meu_papel() = 'fornecedor') with check (public.meu_papel() = 'fornecedor');
