import { products } from '../../data/products';
import { site } from '../../data/content';
import { lang, t } from '../../i18n';
import { designOf, type CartLine, type CheckoutResult, type Product, type ShipCountry, type ShippingRates, type ShopApi } from './types';

/**
 * The one file to replace when a backend exists.
 *
 * Everything the shop needs from a server is behind `ShopApi`, so the UI never
 * imports the catalogue directly and never assumes the data is local. Swapping
 * this for `fetch` calls changes nothing above it.
 */

/** Set to a backend origin to switch over, e.g. VITE_SHOP_API=https://api.example.com */
const API_BASE = import.meta.env.VITE_SHOP_API as string | undefined;

const NO_FEES: ShippingRates = { franceCents: 0, europeCents: 0, freeFromCents: 0 };

const localApi: ShopApi = {
  async listProducts() {
    return products;
  },

  async getShipping() {
    return site.shipping ?? NO_FEES;
  },

  async createCheckout() {
    // Deliberately not faked. Prices and stock have to be re-checked server
    // side and a payment session created there — a client cannot do either,
    // and pretending otherwise would hide the missing half of the feature.
    return {
      status: 'unavailable',
      reason: t.cart.noBackend,
    };
  },
};

const remoteApi = (base: string): ShopApi => ({
  async listProducts() {
    const res = await fetch(`${base}/products`);
    if (!res.ok) throw new Error(`${t.store.unavailable} (${res.status})`);
    const live = (await res.json()) as Product[];
    // What is shown is what was published: words and pictures change together,
    // at the next publish, and never point at a file the site does not have
    // yet. What is read live is what a sale depends on: whether the piece, the
    // format and the design are still sold, the price, and what is left.
    return products.flatMap((shown) => {
      const now = live.find((p) => p.id === shown.id);
      if (!now) return [];
      const variants = shown.variants.flatMap((v) => {
        const current = now.variants.find((c) => c.id === v.id);
        return current ? [{ ...v, priceCents: current.priceCents, stock: current.stock }] : [];
      });
      const designs = shown.designs.filter((d) => designOf(now, d.id) !== undefined);
      const stillSold = shown.designs.length ? designs.length > 0 : designOf(now, '') !== undefined;
      return variants.length && stillSold ? [{ ...shown, variants, designs }] : [];
    });
  },

  async getShipping() {
    const res = await fetch(`${base}/shipping`);
    // A failed lookup must not block the shop; the payment page states the
    // real fee either way.
    return res.ok ? ((await res.json()) as ShippingRates) : site.shipping ?? NO_FEES;
  },

  async createCheckout(lines: CartLine[], country: ShipCountry) {
    const res = await fetch(`${base}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Only identifiers and quantities travel: the server prices the order.
      // The language rides along so the payment page and its line items
      // read the same as the shop did.
      body: JSON.stringify({ lines, country, lang }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {product?: string;} | null;
      const name = products.find((p) => p.id === body?.product)?.name;
      return {
        status: 'unavailable',
        // 409: fewer left than the cart asks for. 410: not sold any more.
        reason:
        name && res.status === 409 ? t.cart.short(name) :
        name && res.status === 410 ? t.cart.gone(name) :
        t.cart.refused(res.status),
      };
    }
    const { url } = (await res.json()) as { url: string };
    return { status: 'redirect', url };
  },
});

export const shopApi: ShopApi = API_BASE ? remoteApi(API_BASE) : localApi;

export const isBackendConnected = Boolean(API_BASE);

export type { CheckoutResult };
