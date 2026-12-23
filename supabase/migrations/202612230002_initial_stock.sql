create function public.create_product_with_stock(p jsonb, p_quantity integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare product_id uuid;
begin
 perform public.require_admin();
 if nullif(p->>'id','') is not null or p_quantity is null or p_quantity not between 1 and 100000 then
   raise exception 'Indica una cantidad inicial válida para un producto nuevo';
 end if;
 product_id:=public.save_product(p);
 perform public.stock_entry(product_id,p_quantity,null,null,'Inventario inicial');
 return product_id;
end $$;

revoke execute on function public.create_product_with_stock(jsonb,integer) from public,anon,authenticated;
grant execute on function public.create_product_with_stock(jsonb,integer) to authenticated;
