-- Designs, taking a product off the shelf, and removing one for good.

-- The versions a product comes in — a colour, another take on a poster — each
-- with its own picture:
--   [{ id, label, color, image, mockup, model, _i18n }, …]
-- The first is the one shown first, and the product's own image, mockup and
-- model are kept equal to it. A design changes what the buyer sees and
-- receives, never the price or the stock, which stay with the format. Empty
-- for a product with one version.
alter table public.products add column designs jsonb not null default '[]';

-- Unticked in the editor, a product leaves the shop and keeps its history.
alter table public.products add column published boolean not null default true;

-- An order line says which design was bought. The label is copied, so the
-- order still reads right after the design is renamed or removed. The same
-- format can now be ordered in two designs, hence the wider key.
alter table public.order_items add column design text not null default '';
alter table public.order_items add column design_label text;
alter table public.order_items drop constraint order_items_pkey;
alter table public.order_items add primary key (order_id, sku, design);

-- One format in two designs is two lines for the same stock. The old version
-- joined the variant to each of them, and an UPDATE … FROM applies only one
-- match per row: two sold, one taken off. The lines are summed first now.
create or replace function public.consume_stock(p_order uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.variants v
  set stock = greatest(v.stock - bought.quantity, 0)
  from (
    select sku, sum(quantity)::int as quantity
    from public.order_items
    where order_id = p_order
    group by sku
  ) bought
  where bought.sku = v.sku
    and v.stock is not null;
$$;

-- An abandoned checkout leaves an unpaid order behind, and its lines point at
-- the product. Admins may clear those; a paid order is never deletable.
create policy "admins clear unpaid orders" on public.orders
  for delete to authenticated using (private.is_admin() and status <> 'paid');

-- The editor's "remove this product". Someone has bought it, or may be paying
-- for it right now (a Stripe checkout stays open for 24 hours): it is only
-- hidden, because the order refers to it. Otherwise it goes for good, along
-- with the unpaid orders that mention it.
create or replace function public.remove_product(p_id text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.order_items oi
    join public.variants v on v.sku = oi.sku
    join public.orders o on o.id = oi.order_id
    where v.product_id = p_id
      and (o.status = 'paid' or o.created_at > now() - interval '25 hours')
  ) then
    update public.products set published = false where id = p_id;
    return 'hidden';
  end if;

  delete from public.orders o
  where exists (
    select 1
    from public.order_items oi
    join public.variants v on v.sku = oi.sku
    where oi.order_id = o.id and v.product_id = p_id
  );
  delete from public.products where id = p_id;
  return 'deleted';
end;
$$;

revoke execute on function public.remove_product(text) from public, anon;
grant execute on function public.remove_product(text) to authenticated;
