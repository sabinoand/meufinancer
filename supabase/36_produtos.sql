-- GestCel — Parte 36: "cadeira" vira PRODUTO (caixa com nome, tecido e quantidade de cadeiras)
alter table public.cadeiras add column if not exists nome_base text;
alter table public.cadeiras add column if not exists cor_id uuid references public.cores(id);
alter table public.cadeiras add column if not exists qtd_cadeiras integer check (qtd_cadeiras is null or qtd_cadeiras > 0);
comment on table public.cadeiras is 'Produtos: caixa com nome, tecido e quantidade de cadeiras (a tabela manteve o nome antigo)';
