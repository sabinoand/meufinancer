-- GestCel — Parte 53: tira os "pares de estrutura" (encosto e assento ficam como dois itens separados, sem ligação)
drop function if exists public.movimentar_par(uuid, text, numeric, text, date);
drop table if exists public.materia_pares;
