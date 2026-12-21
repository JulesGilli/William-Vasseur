import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MinusIcon, PlusIcon, ShoppingBagIcon, XIcon } from 'lucide-react';
import { useCart } from '../../contexts/CartContext';
import { shopApi } from '../../lib/shop/api';
import { Link } from 'react-router-dom';
import { formatPrice, isInStock, lineKey, shipCountries, unitsInCart, type ShipCountry } from '../../lib/shop/types';
import { t } from '../../i18n';
import { legalReady, vatExempt } from '../../lib/legal';
import { useOverlay } from '../../lib/overlay';

export function CartDrawer() {
  const reduced = useReducedMotion();
  const { isOpen, close, lines, totals, setQuantity, remove, country, setCountry, shipping } = useCart();
  const [checkingOut, setCheckingOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useOverlay(isOpen, close);

  // A stale message from a previous attempt would be misleading next time.
  useEffect(() => {
    if (!isOpen) setNotice(null);
  }, [isOpen]);

  const checkout = async () => {
    setCheckingOut(true);
    setNotice(null);
    try {
      // Only identifiers and quantities go out; the server does the pricing.
      const result = await shopApi.createCheckout(
        lines.map(({ productId, variantId, designId, quantity }) => ({
          productId,
          variantId,
          designId,
          quantity,
        })),
        country
      );
      if (result.status === 'redirect') {
        window.location.href = result.url;
      } else {
        setNotice(result.reason);
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : t.cart.failed);
    } finally {
      setCheckingOut(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {isOpen ?
      <motion.div
        // Above the pop-ups (z-100): "Add to cart" in a product's pop-up opens
        // the cart, and it used to open underneath, out of sight.
        className="fixed inset-0 z-[110]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, pointerEvents: 'none' }}
        transition={{ duration: reduced ? 0.01 : 0.25 }}>

          <div
          className="absolute inset-0 bg-bg/70 backdrop-blur-sm"
          onClick={close}
          aria-hidden="true" />


          <motion.aside
          role="dialog"
          aria-modal="true"
          aria-label={t.cart.aria}
          initial={{ x: reduced ? 0 : '100%' }}
          animate={{ x: 0 }}
          exit={{ x: reduced ? 0 : '100%' }}
          transition={{ duration: reduced ? 0.01 : 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-line bg-bg">

            <header className="flex items-center justify-between border-b border-line px-5 py-4">
              <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted">
                {t.cart.header(totals.itemCount)}
              </span>
              <button
              type="button"
              onClick={close}
              aria-label={t.cart.close}
              className="flex h-8 w-8 items-center justify-center border border-line text-muted transition-colors hover:border-ink hover:text-ink">

                <XIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>

            {lines.length === 0 ?
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
                <ShoppingBagIcon className="h-6 w-6 text-muted" aria-hidden="true" />
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
                  {t.cart.empty}
                </p>
              </div> :

          <ul className="flex-1 divide-y divide-line overflow-y-auto">
                {lines.map((line) =>
            <li key={lineKey(line)} className="flex gap-4 p-5">
                    <div className="h-20 w-20 shrink-0 border border-line bg-surface/40">
                      <img
                  src={(line.design ?? line.product).image}
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-contain p-1.5" />

                    </div>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-display text-sm tracking-tight">
                          {line.product.name.toUpperCase()}
                        </span>
                        <span className="font-sans text-sm font-medium tabular-nums">
                          {formatPrice(line.lineTotalCents, line.product.currency)}
                        </span>
                      </div>

                      <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                        {line.design && line.product.designs.length > 1 ? `${line.design.label} · ` : null}
                        {line.variant.label} ·{' '}
                        {formatPrice(line.variant.priceCents, line.product.currency)} {t.cart.each}
                      </span>

                      {!isInStock(line.variant) ?
                <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink">
                          {t.cart.outOfStock}
                        </span> :
                null}

                      <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                        <div className="flex items-center border border-line">
                          <Step
                    label={t.cart.decrease(line.product.name)}
                    onClick={() => setQuantity(line, line.quantity - 1)}>

                            <MinusIcon className="h-3 w-3" aria-hidden="true" />
                          </Step>
                          <span className="min-w-8 text-center font-mono text-xs">
                            {line.quantity}
                          </span>
                          <Step
                    label={t.cart.increase(line.product.name)}
                    disabled={
                    line.variant.stock !== null &&
                    unitsInCart(lines, line.productId, line.variantId) >= line.variant.stock
                    }
                    onClick={() => setQuantity(line, line.quantity + 1)}>

                            <PlusIcon className="h-3 w-3" aria-hidden="true" />
                          </Step>
                        </div>

                        <button
                  type="button"
                  onClick={() => remove(line)}
                  className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted underline-offset-4 transition-colors hover:text-ink hover:underline">

                          {t.cart.remove}
                        </button>
                      </div>
                    </div>
                  </li>
            )}
              </ul>
          }

            <footer className="border-t border-line p-5">
              {/* Everything the order will cost, before the payment page: a
                  total that only appears there is how carts get abandoned.

                  Set on a centre line, labels ending where amounts begin, as
                  William preferred: across the full width of the drawer the eye
                  lost which figure went with which line. A row lights up as a
                  whole under the pointer, and the amounts are in Inter: the
                  display face drew the euro sign close enough to a pound
                  sign to be read as one. */}
              <dl className="grid grid-cols-[1fr_auto_1fr] items-center font-mono text-[10px] uppercase tracking-[0.2em]">
                <Row label={t.cart.subtotal}>
                  <Amount cents={totals.subtotalCents} />
                </Row>
                <Row label={<label htmlFor="cart-country">{t.cart.deliverTo}</label>}>
                  <select
                  id="cart-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value as ShipCountry)}
                  className="-my-1 cursor-pointer border border-line bg-bg px-2 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink outline-none focus-visible:border-ink">

                    {shipCountries.map((code) =>
                  <option key={code} value={code}>{t.cart.countries[code]}</option>
                  )}
                  </select>
                </Row>
                <Row label={t.cart.shipping}>
                  {totals.shippingCents === 0 ?
                <span className="font-sans text-sm normal-case tracking-normal">{t.cart.free}</span> :
                <Amount cents={totals.shippingCents} />}
                </Row>
                <Row label={t.cart.total} total>
                  <Amount cents={totals.totalCents} large />
                </Row>
              </dl>
              {shipping.freeFromCents > 0 && totals.shippingCents > 0 ?
            <p className="mt-1 text-center font-mono text-[10px] tracking-[0.08em] text-muted">
                  {t.cart.freeFrom(formatPrice(shipping.freeFromCents, totals.currency))}
                </p> :
            null}
              {vatExempt ?
            <p className="mt-1 text-center font-mono text-[10px] tracking-[0.06em] text-muted">{t.cart.vat}</p> :
            null}

              {notice ?
            <p
              role="status"
              className="mt-4 border border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">

                  {notice}
                </p> :
            null}

              <button
              type="button"
              onClick={checkout}
              disabled={lines.length === 0 || checkingOut}
              className="group relative mt-4 flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-ink px-6 py-3.5 font-display text-sm tracking-tight text-bg transition-opacity disabled:cursor-not-allowed disabled:opacity-40">

                <span
                aria-hidden="true"
                className="absolute inset-0 -translate-x-full bg-muted/30 transition-transform duration-500 ease-out group-hover:translate-x-0" />

                <span className="relative">
                  {checkingOut ? t.cart.starting : t.cart.checkout}
                </span>
              </button>
              {legalReady ?
            <p className="mt-3 text-center text-[11px] text-muted">
                  {t.cart.terms}{' '}
                  <Link to="/terms" onClick={close} className="underline underline-offset-2 hover:text-ink">
                    {t.cart.termsLink}
                  </Link>
                  .
                </p> :
            null}
            </footer>
          </motion.aside>
        </motion.div> :
      null}
    </AnimatePresence>,
    document.body
  );
}

/**
 * One line of the summary: label right-aligned up to the centre, a short rule
 * across it, the value from the centre on. The whole line answers the pointer,
 * so label and amount read as one thing.
 */
function Row({ label, children, total = false }: {label: React.ReactNode;children: React.ReactNode;total?: boolean;}) {
  return (
    <div
      className={`group col-span-3 grid grid-cols-subgrid items-center gap-x-3 px-2 transition-colors hover:bg-surface/60 ${
      total ? 'mt-2 border-t border-line py-3' : 'py-1.5'}`
      }>

      <dt className={`text-right ${total ? 'text-ink' : 'text-muted'}`}>{label}</dt>
      <span aria-hidden="true" className="h-px w-6 bg-line transition-colors group-hover:bg-ink" />
      <dd className="text-left text-ink">{children}</dd>
    </div>);

}

function Amount({ cents, large = false }: {cents: number;large?: boolean;}) {
  return (
    <span className={`font-sans normal-case tracking-normal tabular-nums ${large ? 'text-lg font-semibold' : 'text-sm'}`}>
      {formatPrice(cents)}
    </span>);

}

function Step({
  children,
  label,
  onClick,
  disabled
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex h-7 w-7 items-center justify-center text-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-30">

      {children}
    </button>);

}
