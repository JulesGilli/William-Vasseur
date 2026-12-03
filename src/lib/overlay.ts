import { useEffect, useRef } from 'react';

/**
 * Every window that opens over the page — the project and product pop-ups,
 * the enlarged image, the cart, the contact form — goes through here.
 *
 * They used to each lock the page's scroll on opening and put back whatever
 * they had found on closing. With two open at once that went wrong: add to
 * cart from a product's pop-up and the cart opens on top of it; close the
 * pop-up, then the cart, and the cart "restores" the lock the pop-up had set.
 * The page then stayed frozen until a reload, which is the scroll bug William
 * kept hitting. Here the lock is counted instead: the page scrolls again when
 * the last window closes, in whatever order they close.
 *
 * Escape goes to the window on top only, so closing the enlarged image does
 * not also close the project behind it.
 */
const stack: symbol[] = [];
let lockedOverflow = '';

export function useOverlay(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = Symbol('overlay');
    if (stack.length === 0) {
      lockedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    stack.push(id);

    // Every open window hears the key; only the one on top acts on it. React
    // applies the resulting state change after the event, so the stack is
    // still as it was for the windows below.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === id) close.current();
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      const at = stack.indexOf(id);
      if (at !== -1) stack.splice(at, 1);
      if (stack.length === 0) document.body.style.overflow = lockedOverflow;
    };
  }, [open]);
}

