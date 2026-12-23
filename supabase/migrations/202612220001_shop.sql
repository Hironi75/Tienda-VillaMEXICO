create table public.profiles (
 id uuid primary key references auth.users, name text not null, email text not null,
 role text not null check (role in ('admin','cashier')), active boolean not null default true
);
create function public.shop_role() returns text language sql stable security definer set search_path = '' as $$
 select role from public.profiles where id = auth.uid() and active
$$;
create table public.categories (id uuid primary key default gen_random_uuid(), name text not null unique check (btrim(name) <> ''));
create table public.products (
 id uuid primary key default gen_random_uuid(), category_id uuid not null references public.categories,
 name text not null check (btrim(name) <> ''), presentation text not null, price numeric(12,2) not null check (price > 0),
 stock integer not null default 0 check (stock >= 0), cost numeric(18,8) not null default 0,
 cost_version uuid not null default gen_random_uuid(), photo text, archived boolean not null default false
);
create table public.cost_versions (
 id uuid primary key, product_id uuid not null references public.products, cost numeric(18,8) not null,
 price numeric(12,2) not null, name text not null, presentation text not null
);
create table public.movements (
 id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products,
 kind text not null check (kind in ('compra','venta','ajuste')), quantity integer not null check (quantity <> 0),
 unit_cost numeric(18,8), purchase_date date, reason text, operator uuid not null references public.profiles,
 sale_id uuid, created_at timestamptz not null default now()
);
create table public.device_leases (
 id uuid primary key default gen_random_uuid(), owner uuid not null references public.profiles,
 device uuid not null, issued_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '24 hours'
);
create table public.sales (
 id uuid primary key, cashier uuid not null references public.profiles, cashier_name text not null,
 sold_at timestamptz not null, received_at timestamptz not null default now(), status text not null
 check (status in ('confirmed','review')), issues jsonb not null default '[]', needs_cost_review boolean not null default false,
 revoked boolean not null default false, total numeric(18,2) not null default 0, cost_total numeric(18,2) not null default 0
);
create index sales_sold_at_idx on public.sales(sold_at desc);
create table public.sale_lines (
 sale_id uuid references public.sales, product_id uuid references public.products, name text not null,
 presentation text not null, quantity integer not null check (quantity > 0), price numeric(12,2) not null check (price > 0),
 unit_cost numeric(18,8) not null, cost_version uuid not null references public.cost_versions,
 primary key (sale_id,product_id)
);
create table public.cost_corrections (
 id uuid primary key default gen_random_uuid(), sale_id uuid not null, product_id uuid not null,
 previous_cost numeric(18,8) not null, new_cost numeric(18,8) not null, reason text not null,
 operator uuid not null references public.profiles, created_at timestamptz not null default now(),
 foreign key (sale_id,product_id) references public.sale_lines
);
do $$ declare t text; begin
 foreach t in array array['profiles','categories','products','cost_versions','movements','device_leases','sales','sale_lines','cost_corrections'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 end loop;
end $$;
grant select on public.profiles, public.categories, public.movements, public.cost_corrections to authenticated;
grant insert on public.categories to authenticated;
create policy profile_read on public.profiles for select to authenticated using (public.shop_role()='admin' or (id=auth.uid() and active));
create policy category_read on public.categories for select to authenticated using (public.shop_role() is not null);
create policy category_insert on public.categories for insert to authenticated with check (public.shop_role()='admin');
create policy movement_read on public.movements for select to authenticated using (public.shop_role()='admin');
create policy correction_read on public.cost_corrections for select to authenticated using (public.shop_role()='admin');

create function public.require_admin() returns void language plpgsql security definer set search_path='' as $$
begin if public.shop_role() is distinct from 'admin' then raise exception 'Se requiere una cuenta administradora'; end if; end $$;

create function public.catalog() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.shop_role() is null then raise exception 'Cuenta sin acceso'; end if;
 return coalesce((select jsonb_agg(to_jsonb(p)-'cost' order by p.name) from public.products p
 where not p.archived or public.shop_role()='admin'),'[]');
end $$;

create function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare product public.products;
begin
 perform public.require_admin();
 if nullif(p->>'id','') is null then
 insert into public.products(category_id,name,presentation,price,photo)
 values ((p->>'category_id')::uuid,trim(p->>'name'),trim(p->>'presentation'),(p->>'price')::numeric,p->>'photo') returning * into product;
 insert into public.cost_versions values(product.cost_version,product.id,0,product.price,product.name,product.presentation);
 else
 update public.products set category_id=(p->>'category_id')::uuid,name=trim(p->>'name'),presentation=trim(p->>'presentation'),
 price=(p->>'price')::numeric,photo=p->>'photo',archived=coalesce((p->>'archived')::boolean,false),
 cost_version=case when (name,presentation,price) is distinct from
 (trim(p->>'name'),trim(p->>'presentation'),(p->>'price')::numeric(12,2)) then gen_random_uuid() else cost_version end
 where id=(p->>'id')::uuid returning * into strict product;
 insert into public.cost_versions values(product.cost_version,product.id,product.cost,product.price,product.name,product.presentation)
 on conflict (id) do nothing;
 end if;
 return product.id;
end $$;

create function public.stock_entry(p_product uuid,p_quantity integer,p_cost numeric,p_date date,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.products; v_cost numeric(18,8); v_version uuid;
begin
 perform public.require_admin();
 select * into strict p from public.products where id=p_product for update;
 if p_quantity=0 or p.stock::bigint+p_quantity<0 then raise exception 'Cantidad incompatible con las existencias'; end if;
 if p_cost is not null then
 if p_quantity<1 or p_cost<0 or p_cost<>round(p_cost,2) or p_date is null then raise exception 'Compra inválida'; end if;
 v_cost:=round((p.stock*p.cost+p_quantity*p_cost)/(p.stock::numeric+p_quantity),8);
 if v_cost<>p.cost then
 v_version:=gen_random_uuid();
 insert into public.cost_versions values(v_version,p_product,v_cost,p.price,p.name,p.presentation);
 end if;
 elsif nullif(trim(p_reason),'') is null then raise exception 'Indica el motivo del ajuste';
 end if;
 update public.products set stock=stock+p_quantity,cost=coalesce(v_cost,cost),cost_version=coalesce(v_version,cost_version) where id=p_product;
 insert into public.movements(product_id,kind,quantity,unit_cost,purchase_date,reason,operator)
 values (p_product,case when p_cost is null then 'ajuste' else 'compra' end,p_quantity,p_cost,p_date,p_reason,auth.uid());
end $$;

create function public.open_device(p_device uuid) returns public.device_leases language plpgsql security definer set search_path='' as $$
declare l public.device_leases;
begin
 if public.shop_role() is null then raise exception 'Cuenta sin acceso'; end if;
 select * into l from public.device_leases where owner=auth.uid() and device=p_device and expires_at>now()+interval '1 hour'
 order by issued_at desc limit 1;
 if not found then insert into public.device_leases(owner,device) values(auth.uid(),p_device) returning * into l; end if;
 return l;
end $$;

-- Both ingestion and resolution lock the entire product set, in product ID order.
create function public.apply_sale(p_id uuid,p_approve boolean) returns text language plpgsql security definer set search_path='' as $$
declare s public.sales; v_issues jsonb;
begin
 select * into strict s from public.sales where id=p_id for update;
 if s.status='confirmed' then return s.status; end if;
 perform p.id from public.products p join public.sale_lines l on l.product_id=p.id where l.sale_id=p_id order by p.id for update of p;
 select coalesce(jsonb_agg(jsonb_build_object('product',l.name,'requested',l.quantity,'available',p.stock)),'[]')
 into v_issues from public.sale_lines l join public.products p on p.id=l.product_id where l.sale_id=p_id and p.stock<l.quantity;
 if v_issues<>'[]' or (s.revoked and not p_approve) then
 update public.sales set issues=v_issues where id=p_id;
 return 'review';
 end if;
 update public.products p set stock=p.stock-l.quantity from public.sale_lines l where l.sale_id=p_id and p.id=l.product_id;
 insert into public.movements(product_id,kind,quantity,unit_cost,operator,sale_id)
 select product_id,'venta',-quantity,unit_cost,auth.uid(),sale_id from public.sale_lines where sale_id=p_id;
 update public.sales set status='confirmed',issues='[]' where id=p_id;
 return 'confirmed';
end $$;

create function public.submit_sale(p jsonb,p_review boolean default false) returns text language plpgsql security definer set search_path='' as $$
declare l public.device_leases; s public.sales; i jsonb; pr public.products; version public.cost_versions;
 v_id uuid:=(p->>'id')::uuid; v_at timestamptz:=(p->>'sold_at')::timestamptz; v_owner public.profiles;
 v_mismatch boolean:=false; v_line_count integer;
begin
 if p_review then perform public.require_admin();
 elsif public.shop_role() is null then raise exception 'Cuenta sin acceso'; end if;
 select * into strict l from public.device_leases where id=(p->>'lease')::uuid and device=(p->>'device')::uuid;
 if not p_review and l.owner<>auth.uid() then raise exception 'La venta pertenece a otra cuenta'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_id::text,0));
 select * into s from public.sales where id=v_id;
 if found then
 if s.cashier<>l.owner then raise exception 'Identificador en uso'; end if;
 return s.status;
 end if;
 select * into strict v_owner from public.profiles where id=l.owner for share;
 if not p_review and not v_owner.active then raise exception 'Cuenta sin acceso'; end if;
 v_line_count:=jsonb_array_length(p->'lines');
 if v_at is null or v_at<l.issued_at-interval '5 minutes' or v_at>least(l.expires_at,now()+interval '5 minutes')
 or v_line_count is null or v_line_count not between 1 and 250 then raise exception 'Ticket fuera de la autorización del dispositivo'; end if;
 insert into public.sales(id,cashier,cashier_name,sold_at,status,revoked)
 values(v_id,l.owner,v_owner.name,v_at,'review',p_review or not v_owner.active);
 perform pr2.id from public.products pr2 where pr2.id in
 (select (x->>'product_id')::uuid from jsonb_array_elements(p->'lines') x) order by pr2.id for update;
 for i in select * from jsonb_array_elements(p->'lines') loop
 select * into strict pr from public.products where id=(i->>'product_id')::uuid;
 select * into strict version from public.cost_versions where id=(i->>'cost_version')::uuid and product_id=pr.id;
 if (i->>'price')::numeric is distinct from version.price or (i->>'quantity')::integer not between 1 and 100000 then
 raise exception 'Partida inválida'; end if;
 insert into public.sale_lines values(v_id,pr.id,version.name,version.presentation,
 (i->>'quantity')::integer,version.price,version.cost,version.id);
 v_mismatch:=v_mismatch or version.cost<>pr.cost;
 end loop;
 update public.sales set needs_cost_review=v_mismatch,
 total=(select sum(quantity*price) from public.sale_lines where sale_id=v_id),
 cost_total=(select round(sum(quantity*unit_cost),2) from public.sale_lines where sale_id=v_id) where id=v_id;
 if p_review then return 'review'; end if;
 return public.apply_sale(v_id,false);
end $$;

create function public.resolve_sale(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
begin perform public.require_admin(); return public.apply_sale(p_id,true); end $$;
create function public.correct_cost(p_id uuid,p_product uuid,p_cost numeric,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare old_cost numeric;
begin
 perform public.require_admin();
 if p_cost is null or p_cost<0 or nullif(trim(p_reason),'') is null then raise exception 'Indica costo y motivo'; end if;
 perform id from public.sales where id=p_id for update;
 select unit_cost into strict old_cost from public.sale_lines where sale_id=p_id and product_id=p_product;
 insert into public.cost_corrections(sale_id,product_id,previous_cost,new_cost,reason,operator)
 values(p_id,p_product,old_cost,p_cost,p_reason,auth.uid());
 update public.sale_lines set unit_cost=p_cost where sale_id=p_id and product_id=p_product;
 update public.sales set cost_total=(select round(sum(quantity*unit_cost),2) from public.sale_lines where sale_id=p_id) where id=p_id;
end $$;

create function public.review_cost(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.require_admin();
 if nullif(trim(p_reason),'') is null then raise exception 'Indica el motivo'; end if;
 insert into public.cost_corrections(sale_id,product_id,previous_cost,new_cost,reason,operator)
 select sale_id,product_id,unit_cost,unit_cost,p_reason,auth.uid() from public.sale_lines where sale_id=p_id;
 update public.sales set needs_cost_review=false where id=p_id;
end $$;

create function public.sales_history(p_from date,p_to date,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare administrator boolean:=public.shop_role() is not distinct from 'admin'; output jsonb;
begin
 if public.shop_role() is null then raise exception 'Cuenta sin acceso'; end if;
 select jsonb_build_object(
 'tickets',coalesce((select jsonb_agg(
 (case when administrator then to_jsonb(s) else to_jsonb(s)-'cost_total'-'needs_cost_review' end)
 || jsonb_build_object('lines',(select jsonb_agg(case when administrator then to_jsonb(l) else to_jsonb(l)-'unit_cost' end order by l.name)
 from public.sale_lines l where l.sale_id=s.id)) order by s.sold_at desc,s.id desc)
 from (select * from public.sales f where (administrator or f.cashier=auth.uid())
 and f.sold_at>=p_from::timestamp at time zone 'America/La_Paz'
 and f.sold_at<(p_to+1)::timestamp at time zone 'America/La_Paz'
 and (p_before is null or (f.sold_at,f.id)<(p_before,p_before_id))
 order by f.sold_at desc,f.id desc limit 100) s),'[]'),
 'totals',(select jsonb_build_object('count',count(*) filter(where status='confirmed'),
 'total',coalesce(sum(total) filter(where status='confirmed'),0),
 'cost',case when administrator then coalesce(sum(cost_total) filter(where status='confirmed'),0) end,
 'profit',case when administrator then coalesce(sum(total-cost_total) filter(where status='confirmed'),0) end,
 'review',coalesce(sum(total) filter(where status='review'),0))
 from public.sales where (administrator or cashier=auth.uid())
 and sold_at>=p_from::timestamp at time zone 'America/La_Paz'
 and sold_at<(p_to+1)::timestamp at time zone 'America/La_Paz'),
 'days',case when administrator then coalesce((select jsonb_agg(to_jsonb(d) order by d.day desc)
 from (select (sold_at at time zone 'America/La_Paz')::date as day,count(*) as count,
 sum(total) as total,sum(cost_total) as cost,sum(total-cost_total) as profit
 from public.sales where status='confirmed'
 and sold_at>=p_from::timestamp at time zone 'America/La_Paz'
 and sold_at<(p_to+1)::timestamp at time zone 'America/La_Paz'
 group by 1) d),'[]') else '[]'::jsonb end) into output;
 return output;
end $$;

create function public.disable_cashier(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.require_admin();
 update public.profiles set active=false where id=p_id and role='cashier';
 if not found then raise exception 'Cajero no encontrado'; end if;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('product-photos','product-photos',false,5242880,array['image/jpeg','image/png','image/webp','image/avif']);
create policy photos_read on storage.objects for select to authenticated using(bucket_id='product-photos' and public.shop_role() is not null);
create policy photos_insert on storage.objects for insert to authenticated with check(bucket_id='product-photos' and public.shop_role()='admin');

revoke execute on function public.shop_role(),public.require_admin(),public.catalog(),public.save_product(jsonb),
 public.stock_entry(uuid,integer,numeric,date,text),public.open_device(uuid),public.apply_sale(uuid,boolean),
 public.submit_sale(jsonb,boolean),public.resolve_sale(uuid),public.correct_cost(uuid,uuid,numeric,text),
 public.review_cost(uuid,text),public.sales_history(date,date,timestamptz,uuid),public.disable_cashier(uuid) from public,anon,authenticated;
grant execute on function public.shop_role(),public.catalog(),public.save_product(jsonb),
 public.stock_entry(uuid,integer,numeric,date,text),public.open_device(uuid),public.submit_sale(jsonb,boolean),
 public.resolve_sale(uuid),public.correct_cost(uuid,uuid,numeric,text),public.review_cost(uuid,text),
 public.sales_history(date,date,timestamptz,uuid),public.disable_cashier(uuid) to authenticated;

create function public.ticket_detail(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare administrator boolean:=public.shop_role() is not distinct from 'admin'; detail jsonb;
begin
 if public.shop_role() is null then raise exception 'Cuenta sin acceso'; end if;
 select (case when administrator then to_jsonb(s) else to_jsonb(s)-'cost_total'-'needs_cost_review' end)
 || jsonb_build_object('lines',(select jsonb_agg(case when administrator then to_jsonb(l) else to_jsonb(l)-'unit_cost' end order by l.name)
 from public.sale_lines l where l.sale_id=s.id)) into detail from public.sales s where id=p_id and (administrator or cashier=auth.uid());
 return detail;
end $$;
revoke execute on function public.ticket_detail(uuid) from public,anon,authenticated;
grant execute on function public.ticket_detail(uuid) to authenticated;
