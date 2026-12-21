import { asset } from '../lib/asset';
import { content } from './content';
import type { Product } from '../lib/shop/types';

/**
 * The catalogue as William last published it, shaped exactly like the
 * payload the shop function returns — so the static store and the live one
 * render the same thing, and switching between them changes nothing above.
 *
 * Prices and stock here are a snapshot for display. Checkout always re-reads
 * both from the database, so a sale can never go through at a stale price.
 */
const file = (path: string | undefined) => path ? asset(path) : undefined;

export const products: Product[] = content.products.map((p) => ({
  ...p,
  image: asset(p.image),
  model: file(p.model),
  mockup: file(p.mockup),
  designs: (p.designs ?? []).map((d) => ({
    ...d,
    image: asset(d.image),
    model: file(d.model),
    mockup: file(d.mockup),
    thumb: file(d.thumb)
  }))
}));
