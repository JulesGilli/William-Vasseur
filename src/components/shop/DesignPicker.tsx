import type { ProductDesign } from '../../lib/shop/types';
import { t } from '../../i18n';

interface DesignPickerProps {
  designs: ProductDesign[];
  /** The one on show. */
  value: ProductDesign;
  onChange: (id: string) => void;
  /** The pop-up has room for larger squares than a card. */
  large?: boolean;
  className?: string;
}

/** Fetched as the pointer reaches a square, so the click swaps at once. */
const preload = (design: ProductDesign) => {
  new Image().src = design.image;
};

/**
 * The versions a piece comes in, as a row of squares: the colour where there
 * is one, otherwise the picture itself. The name of the one on show is in the
 * heading, so the squares can stay small.
 */
export function DesignPicker({ designs, value, onChange, large = false, className = '' }: DesignPickerProps) {
  return (
    <fieldset className={className}>
      <legend className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
        {t.store.design} — <span className="text-ink">{value.label}</span>
      </legend>
      <div className={`flex flex-wrap ${large ? 'mt-3 gap-2.5' : 'mt-2 gap-2'}`}>
        {designs.map((design) => {
          const active = design.id === value.id;
          return (
            <button
              key={design.id}
              type="button"
              onClick={() => onChange(design.id)}
              onPointerEnter={() => preload(design)}
              onFocus={() => preload(design)}
              aria-pressed={active}
              aria-label={design.label}
              title={design.label}
              className={`border p-[3px] transition-colors ${large ? 'h-14 w-14' : 'h-9 w-9'} ${
              active ? 'border-ink' : 'border-line hover:border-muted'}`
              }>

              {design.color ?
              <span aria-hidden="true" className="block h-full w-full" style={{ backgroundColor: design.color }} /> :
              <img src={design.thumb ?? design.image} alt="" loading="lazy" className="h-full w-full object-cover" />}
            </button>);

        })}
      </div>
    </fieldset>);

}
