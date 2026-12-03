import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckIcon, XIcon } from 'lucide-react';
import { lang, t } from '../i18n';
import { site } from '../data/content';
import { useOverlay } from '../lib/overlay';
import { legalReady } from '../lib/legal';
import { FUNCTIONS_URL } from '../lib/backend';

export type ContactKind = 'commission' | 'order' | 'collab' | 'other';
const KINDS: ContactKind[] = ['commission', 'order', 'collab', 'other'];

// Outside the provider there is no window to open; the default does nothing.
const ContactContext = createContext<(kind?: ContactKind) => void>(() => undefined);

/** Opens the contact window from anywhere: the footer, the commission block. */
export function useContact() {
  return useContext(ContactContext);
}

export function ContactProvider({ children }: {children: ReactNode;}) {
  const [kind, setKind] = useState<ContactKind | null>(null);
  const open = useCallback((next: ContactKind = 'other') => setKind(next), []);
  return (
    <ContactContext.Provider value={open}>
      {children}
      <ContactDialog kind={kind} onClose={() => setKind(null)} />
    </ContactContext.Provider>);

}

type State = 'idle' | 'sending' | 'sent' | 'error';

/**
 * A short form instead of a mail link: William gets every request in the same
 * shape, in one mail with a searchable subject, and in the editor's Messages
 * tab. A mail link also did nothing for visitors without a mail app set up.
 */
function ContactDialog({ kind, onClose }: {kind: ContactKind | null;onClose: () => void;}) {
  const reduced = useReducedMotion();
  const open = kind !== null;
  useOverlay(open, onClose);

  return createPortal(
    <AnimatePresence>
      {kind ?
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t.contact.title}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, pointerEvents: 'none' }}
        transition={{ duration: reduced ? 0.01 : 0.3 }}
        onClick={onClose}
        className="fixed inset-0 z-[120] overflow-y-auto bg-bg/80 backdrop-blur-xl">

          <motion.div
          initial={{ opacity: 0, y: reduced ? 0 : 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.45, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="mx-auto my-6 w-full max-w-xl border border-line bg-bg px-5 py-5 sm:my-16 sm:px-8 sm:py-7">

            <Form initialKind={kind} onClose={onClose} />
          </motion.div>
        </motion.div> :
      null}
    </AnimatePresence>,
    document.body
  );
}

function Form({ initialKind, onClose }: {initialKind: ContactKind;onClose: () => void;}) {
  const [kind, setKind] = useState<ContactKind>(initialKind);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [budget, setBudget] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState<{text: string;offerEmail: boolean;} | null>(null);
  const openedAt = useRef(Date.now());
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('sending');
    setError(null);
    try {
      const res = await fetch(`${FUNCTIONS_URL}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          name,
          email,
          budget: kind === 'commission' ? budget : '',
          message,
          website,
          lang,
          page: window.location.pathname.replace(import.meta.env.BASE_URL, '/'),
          elapsed: Date.now() - openedAt.current
        })
      });
      if (res.ok) {
        setState('sent');
        return;
      }
      const { error: code } = (await res.json().catch(() => ({}))) as {error?: string;};
      setError(
        code === 'email' ?
        { text: t.contact.badEmail, offerEmail: false } :
        code === 'message' ?
        { text: t.contact.shortMessage, offerEmail: false } :
        { text: code === 'busy' ? t.contact.busy : t.contact.failed, offerEmail: true }
      );
      setState('error');
    } catch {
      setError({ text: t.contact.failed, offerEmail: true });
      setState('error');
    }
  };

  const header =
  <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
      <div>
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted">{t.contact.eyebrow}</span>
        <h2 className="mt-1 font-display text-xl tracking-tight sm:text-2xl">{t.contact.title}</h2>
      </div>
      <button
      type="button"
      onClick={onClose}
      aria-label={t.projects.close}
      className="flex h-8 w-8 shrink-0 items-center justify-center border border-line text-muted transition-colors hover:border-ink hover:text-ink">

        <XIcon className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>;


  if (state === 'sent') {
    return (
      <>
        {header}
        <div role="status" className="flex flex-col items-start gap-4 py-8">
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-ink">
            <CheckIcon className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-sm leading-relaxed">{t.contact.sent}</p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-ink px-5 py-2 text-sm transition-colors hover:bg-ink hover:text-bg">

            {t.projects.close}
          </button>
        </div>
      </>);

  }

  const field = 'mt-1.5 w-full border border-line bg-surface/40 px-3 py-2 text-sm outline-none transition-colors focus:border-ink';
  const label = 'font-mono text-[10px] uppercase tracking-[0.18em] text-muted';

  return (
    <>
      {header}
      <form onSubmit={submit} className="flex flex-col gap-4 pt-5" noValidate={false}>
        <fieldset>
          <legend className={label}>{t.contact.kindLabel}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {KINDS.map((k) =>
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
              kind === k ? 'border-ink text-ink' : 'border-line text-muted hover:border-ink hover:text-ink'}`
              }>

                {t.contact.kinds[k]}
              </button>
            )}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={label}>{t.contact.name}</span>
            <input
              ref={first}
              id="contact-name"
              required
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={field} />

          </label>
          <label className="block">
            <span className={label}>{t.contact.email}</span>
            <input
              id="contact-email"
              type="email"
              required
              maxLength={200}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={field} />

          </label>
        </div>

        {kind === 'commission' ?
        <label className="block">
            <span className={label}>{t.contact.budget}</span>
            <input
            id="contact-budget"
            maxLength={100}
            placeholder={t.contact.budgetHint}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            className={field} />

          </label> :
        null}

        <label className="block">
          <span className={label}>{t.contact.message}</span>
          <textarea
            id="contact-message"
            required
            minLength={10}
            maxLength={5000}
            rows={6}
            placeholder={kind === 'commission' ? t.contact.commissionHint : undefined}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={`${field} leading-relaxed`} />

        </label>

        {/* Left empty by people, who never see it; filled in by bots. */}
        <label aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>

        {error ?
        <p role="alert" className="border border-line px-3 py-2 text-sm">
            {error.text}
            {error.offerEmail ? <> <span className="select-all font-mono text-[12px] text-muted">{site.contact.email}</span></> : null}
          </p> :
        null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="max-w-xs text-[11px] leading-relaxed text-muted">
            {t.contact.privacy}{' '}
            {legalReady ?
            <Link to="/privacy" onClick={onClose} className="underline underline-offset-2 hover:text-ink">
                {t.footer.privacy}
              </Link> :
            null}
          </p>
          <button
            type="submit"
            disabled={state === 'sending'}
            className="rounded-full bg-ink px-6 py-3 font-display text-sm tracking-tight text-bg transition-opacity disabled:opacity-50">

            {state === 'sending' ? t.contact.sending : t.contact.send}
          </button>
        </div>
      </form>
    </>);

}
