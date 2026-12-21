import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState } from
'react';
import { shopApi } from '../lib/shop/api';
import {
  designOf,
  lineKey,
  shipCountries,
  shippingFor,
  unitsInCart,
  type CartItem,
  type CartLine,
  type CartTotals,
  type Product,
  type ResolvedCartLine,
  type ShipCountry,
  type ShippingRates } from
'../lib/shop/types';
import { lang, t } from '../i18n';

const STORAGE_KEY = 'wv.cart.v1';
const COUNTRY_KEY = 'wv.cart.country';

/** A first guess at where to deliver, from the language being read. */
function readCountry(): ShipCountry {
  try {
    const stored = localStorage.getItem(COUNTRY_KEY);
    if (shipCountries.includes(stored as ShipCountry)) return stored as ShipCountry;
  } catch {
    // Falls through to the guess.
  }
  return lang === 'de' ? 'DE' : lang === 'es' ? 'ES' : 'FR';
}

interface CartContextValue {
  products: Product[];
  loading: boolean;
  /** Catalogue failed to load; the shop shows this rather than an empty grid. */
  error: string | null;
  lines: ResolvedCartLine[];
  totals: CartTotals;
  /** Where the order is going; the shipping fee depends on it. */
  country: ShipCountry;
  setCountry: (country: ShipCountry) => void;
  shipping: ShippingRates;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** Opens the cart. False when what is left in stock is all in it already. */
  add: (item: CartItem, quantity?: number) => boolean;
  setQuantity: (item: CartItem, quantity: number) => void;
  remove: (item: CartItem) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function readStored(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Anything malformed is dropped rather than trusted: this survived a page
    // reload, and the catalogue may have changed underneath it since.
    return parsed.
    filter(
      (l): l is CartLine =>
      typeof l?.productId === 'string' &&
      typeof l?.variantId === 'string' &&
      Number.isFinite(l?.quantity) &&
      l.quantity > 0
    ).
    map(({ productId, variantId, designId, quantity }) => ({
      productId,
      variantId,
      // Missing from carts saved before pieces came in several designs.
      designId: typeof designId === 'string' ? designId : '',
      quantity
    }));
  } catch {
    return [];
  }
}

/**
 * Joins lines back to what they stand for. One whose piece, format or design
 * has since disappeared is left out, instead of crashing the drawer.
 */
function resolve(raw: CartLine[], products: Product[]): ResolvedCartLine[] {
  return raw.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    const variant = product?.variants.find((v) => v.id === line.variantId);
    const design = product ? designOf(product, line.designId) : undefined;
    if (!product || !variant || design === undefined) return [];
    return [{ ...line, product, variant, design, lineTotalCents: variant.priceCents * line.quantity }];
  });
}

/**
 * Writes the design into lines saved before their piece had any, so one pick
 * is one line, whether it was made before or since.
 */
function settle(raw: CartLine[], products: Product[]): CartLine[] {
  const out = new Map<string, CartLine>();
  for (const line of raw) {
    const product = products.find((p) => p.id === line.productId);
    const design = product ? designOf(product, line.designId) : undefined;
    const settled = design === undefined ? line : { ...line, designId: design?.id ?? '' };
    const same = out.get(lineKey(settled));
    out.set(lineKey(settled), same ? { ...same, quantity: same.quantity + line.quantity } : settled);
  }
  return [...out.values()];
}

export function CartProvider({ children }: {children: React.ReactNode;}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [raw, setRaw] = useState<CartLine[]>(readStored);
  const [isOpen, setIsOpen] = useState(false);
  const [country, setCountryState] = useState<ShipCountry>(readCountry);
  const [shipping, setShipping] = useState<ShippingRates>({
    franceCents: 0,
    europeCents: 0,
    freeFromCents: 0
  });

  useEffect(() => {
    let alive = true;
    shopApi.getShipping().then((rates) => {
      if (alive) setShipping(rates);
    }).catch(() => {
      // Keeps the zero default; the payment page states the real fee.
    });
    return () => {
      alive = false;
    };
  }, []);

  const setCountry = useCallback((next: ShipCountry) => {
    setCountryState(next);
    try {
      localStorage.setItem(COUNTRY_KEY, next);
    } catch {
      // Not worth breaking the cart over.
    }
  }, []);

  useEffect(() => {
    let alive = true;
    shopApi.
    listProducts().
    then((list) => {
      if (!alive) return;
      setProducts(list);
      setRaw((prev) => settle(prev, list));
    }).
    catch((e: unknown) => {
      if (alive) setError(e instanceof Error ? e.message : t.store.unavailable);
    }).
    finally(() => {
      if (alive) setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(raw));
    } catch {
      // Private browsing and full quotas both land here; losing persistence is
      // not worth breaking the cart over.
    }
  }, [raw]);

  const lines = useMemo(() => resolve(raw, products), [raw, products]);

  const totals = useMemo<CartTotals>(() => {
    const subtotalCents = lines.reduce((n, l) => n + l.lineTotalCents, 0);
    const shippingCents = lines.length ? shippingFor(shipping, country, subtotalCents) : 0;
    return {
      itemCount: lines.reduce((n, l) => n + l.quantity, 0),
      subtotalCents,
      shippingCents,
      totalCents: subtotalCents + shippingCents,
      currency: lines[0]?.product.currency ?? 'EUR',
    };
  }, [lines, shipping, country]);

  const add = useCallback(
    ({ productId, variantId, designId }: CartItem, quantity = 1) => {
      setIsOpen(true);
      const stock = products.
      find((p) => p.id === productId)?.
      variants.find((v) => v.id === variantId)?.stock ?? null;
      const taken = stock === null ? quantity : Math.min(quantity, stock - unitsInCart(lines, productId, variantId));
      if (taken <= 0) return false;

      const key = lineKey({ productId, variantId, designId });
      setRaw((prev) =>
      prev.some((l) => lineKey(l) === key) ?
      prev.map((l) => lineKey(l) === key ? { ...l, quantity: l.quantity + taken } : l) :
      [...prev, { productId, variantId, designId, quantity: taken }]
      );
      return true;
    },
    [products, lines]
  );

  const setQuantity = useCallback((item: CartItem, quantity: number) => {
    const key = lineKey(item);
    setRaw((prev) =>
    quantity <= 0 ?
    prev.filter((l) => lineKey(l) !== key) :
    prev.map((l) => lineKey(l) === key ? { ...l, quantity } : l)
    );
  }, []);

  const remove = useCallback((item: CartItem) => {
    const key = lineKey(item);
    setRaw((prev) => prev.filter((l) => lineKey(l) !== key));
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      products,
      loading,
      error,
      lines,
      totals,
      country,
      setCountry,
      shipping,
      isOpen,
      open: () => setIsOpen(true),
      close: () => setIsOpen(false),
      add,
      setQuantity,
      remove,
      clear: () => setRaw([]),
    }),
    [products, loading, error, lines, totals, country, setCountry, shipping, isOpen, add, setQuantity, remove]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within a CartProvider');
  return ctx;
}
