/**
 * Shop domain types.
 *
 * Money is integer minor units (cents) throughout — never a float, and never a
 * pre-formatted string. Formatting happens at the edge, in `formatPrice`.
 */

export type Currency = 'EUR';

export interface ProductVariant {
  id: string;
  /** What the buyer picks between, e.g. "50 × 70 cm". */
  label: string;
  priceCents: number;
  sku: string;
  /** Units on hand. `null` means made to order rather than unlimited. */
  stock: number | null;
}

/**
 * A version of a piece: a colour, another take on a poster. It changes what
 * the buyer sees and receives, never the price or the stock, which stay with
 * the format.
 */
export interface ProductDesign {
  id: string;
  label: string;
  /** Hex, for the swatch. Without one the picker shows the picture. */
  color?: string;
  image: string;
  model?: string;
  mockup?: string;
  /** A small copy of the picture for the picker, made at publish time. */
  thumb?: string;
}

/**
 * What a piece physically is. Fixed rather than parsed back out of `kind`,
 * which is a free-text line meant for reading, not for filtering on.
 */
export const productFamilies = ["Poster", "Figurine", "Diorama"] as const;

export type ProductFamily = (typeof productFamilies)[number];

export interface Product {
  id: string;
  ref: string;
  name: string;
  /** Category line, e.g. "Poster · Fine art print". */
  kind: string;
  /** Which shelf it belongs on, for the filters. */
  family: ProductFamily;
  blurb: string;
  /** Materials and finish, shown under the name. */
  spec: string;
  image: string;
  /** Present when the piece can be turned around in 3D before buying. */
  model?: string;
  /** The print on a wall, to help picture it at home. */
  mockup?: string;
  currency: Currency;
  /** In the order offered; the first is what the fields above show. Empty for one version. */
  designs: ProductDesign[];
  variants: ProductVariant[];
  /** Free-text dispatch estimate, e.g. "Ships in 5–7 days". */
  leadTime: string;
}

/** What was picked: which piece, in which format, in which design. */
export interface CartItem {
  productId: string;
  variantId: string;
  /** Empty for a piece that comes in one version. */
  designId: string;
}

/** A line as the cart stores it: identifiers and a quantity, nothing derived. */
export interface CartLine extends CartItem {
  quantity: number;
}

/** A line joined back to its product, variant and design, ready to render. */
export interface ResolvedCartLine extends CartLine {
  product: Product;
  variant: ProductVariant;
  design: ProductDesign | null;
  lineTotalCents: number;
}

export interface CartTotals {
  itemCount: number;
  subtotalCents: number;
  /** For the country currently chosen; zero when it is free. */
  shippingCents: number;
  totalCents: number;
  currency: Currency;
}

export type CheckoutResult =
{status: 'redirect';url: string;} |
{status: 'unavailable';reason: string;};

/**
 * The seam a real backend plugs into. Everything the UI needs from a server
 * goes through here, so swapping the mock for an API is one implementation.
 */
export interface ShopApi {
  listProducts(): Promise<Product[]>;
  /** What delivery costs right now, so the cart never quotes a stale fee. */
  getShipping(): Promise<ShippingRates>;
  /** Server-side price and stock check; the client's totals are never trusted. */
  createCheckout(lines: CartLine[], country: ShipCountry): Promise<CheckoutResult>;
}

/** Where the shop delivers. Mirrors COUNTRIES in the shop function. */
export const shipCountries = ['FR', 'BE', 'LU', 'DE', 'ES', 'IT', 'NL', 'PT', 'AT', 'IE'] as const;

export type ShipCountry = (typeof shipCountries)[number];

export interface ShippingRates {
  franceCents: number;
  europeCents: number;
  /** Order value from which shipping is free; 0 means never. */
  freeFromCents: number;
}

/** The same rule the shop function charges by. */
export function shippingFor(rates: ShippingRates, country: ShipCountry, subtotalCents: number): number {
  if (rates.freeFromCents > 0 && subtotalCents >= rates.freeFromCents) return 0;
  return country === 'FR' ? rates.franceCents : rates.europeCents;
}

const LOCALE = 'fr-FR';

export function formatPrice(cents: number, currency: Currency = 'EUR'): string {
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency,
    // Whole-euro prices read better without trailing zeroes.
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function cheapestVariant(product: Product): ProductVariant {
  return product.variants.reduce((a, b) => a.priceCents <= b.priceCents ? a : b);
}

export function isInStock(variant: ProductVariant): boolean {
  return variant.stock === null || variant.stock > 0;
}

/**
 * The id the editor gives the version a piece already had when its first
 * other design is added, so a cart from before then still means the right
 * one. Mirrors ORIGINAL in the shop function.
 */
const ORIGINAL = 'original';

/** The design an id means: null for a one-version piece, undefined when it is not sold. */
export function designOf(product: Product, id: string): ProductDesign | null | undefined {
  if (product.designs.length === 0) return id === '' || id === ORIGINAL ? null : undefined;
  return product.designs.find((d) => d.id === (id || ORIGINAL));
}

/** How many of one format are in the cart: every design of it draws on the same stock. */
export function unitsInCart(lines: CartLine[], productId: string, variantId: string): number {
  return lines.
  filter((l) => l.productId === productId && l.variantId === variantId).
  reduce((n, l) => n + l.quantity, 0);
}

export function lineKey(line: CartItem): string {
  return `${line.productId}:${line.variantId}:${line.designId}`;
}
