-- GestCel — Parte 43: valor unitário opcional na peça da composição (para itens sem vínculo com o estoque)
alter table public.ficha_pecas add column if not exists valor_unit numeric(12,4) check (valor_unit is null or valor_unit >= 0);
