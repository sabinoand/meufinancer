alter table public.cadeiras add column if not exists tipo_caixa text not null default '2' check (tipo_caixa in ('2','2pe','4'));
update public.cadeiras set tipo_caixa = case when qtd_cadeiras = 4 then '4' else '2' end;
insert into public.cores (numero, ativo)
select s.n, true from (values ('167'),('169/99'),('177'),('178'),('180'),('181'),('192'),('193'),('194'),('195'),('82/168'),('84/169')) s(n)
where not exists (select 1 from public.cores c where c.numero = s.n);
