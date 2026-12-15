-- GestCel — Parte 50: devolução de material (crédito no acerto)
-- requisicoes.devolucao = true: os itens têm valor unitário negativo e abatem do total de requisições no Acerto.
alter table public.requisicoes add column if not exists devolucao boolean not null default false;
alter table public.requisicao_itens drop constraint if exists requisicao_itens_valor_unit_check;
alter table public.requisicao_itens add constraint requisicao_itens_valor_unit_check check (valor_unit between -9999999 and 9999999);

create or replace function public.req_item_sinal() returns trigger language plpgsql as $$
declare v_dev boolean;
begin
  select devolucao into v_dev from public.requisicoes where id = new.requisicao_id;
  if coalesce(v_dev, false) and new.valor_unit > 0 then raise exception 'Em devolução o valor deve ser negativo (crédito).'; end if;
  if not coalesce(v_dev, false) and new.valor_unit < 0 then raise exception 'Valor negativo só é permitido em devolução.'; end if;
  return new;
end $$;
drop trigger if exists req_item_sinal on public.requisicao_itens;
create trigger req_item_sinal before insert or update on public.requisicao_itens for each row execute function public.req_item_sinal();
