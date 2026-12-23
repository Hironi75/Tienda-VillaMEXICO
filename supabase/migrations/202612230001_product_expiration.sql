    alter table public.products add column expires_on date;

    create or replace function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
    declare product public.products;
    begin
    perform public.require_admin();
    if nullif(p->>'id','') is null then
    insert into public.products(category_id,name,presentation,price,photo,expires_on)
    values ((p->>'category_id')::uuid,trim(p->>'name'),trim(p->>'presentation'),(p->>'price')::numeric,p->>'photo',
    nullif(p->>'expires_on','')::date) returning * into product;
    insert into public.cost_versions values(product.cost_version,product.id,0,product.price,product.name,product.presentation);
    else
    update public.products set category_id=(p->>'category_id')::uuid,name=trim(p->>'name'),presentation=trim(p->>'presentation'),
    price=(p->>'price')::numeric,photo=p->>'photo',archived=coalesce((p->>'archived')::boolean,false),
    expires_on=case when p ? 'expires_on' then nullif(p->>'expires_on','')::date else expires_on end,
    cost_version=case when (name,presentation,price) is distinct from
    (trim(p->>'name'),trim(p->>'presentation'),(p->>'price')::numeric(12,2)) then gen_random_uuid() else cost_version end
    where id=(p->>'id')::uuid returning * into strict product;
    insert into public.cost_versions values(product.cost_version,product.id,product.cost,product.price,product.name,product.presentation)
    on conflict (id) do nothing;
    end if;
    return product.id;
    end $$;
