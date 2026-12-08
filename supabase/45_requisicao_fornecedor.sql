-- GestCel — Parte 45: requisição pode ser de outro fornecedor (acerto com a Cel depois)
alter table public.requisicoes add column if not exists fornecedor text check (fornecedor is null or length(trim(fornecedor)) between 1 and 120);
comment on column public.requisicoes.fornecedor is 'null = retirado na Cel Móveis; texto = nome do outro fornecedor (valor a acertar com a Cel)';
