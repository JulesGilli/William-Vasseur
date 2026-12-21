import { InstagramIcon, MailIcon, SendIcon, TriangleIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { site } from '../data/content';
import { t } from '../i18n';
import { legalReady } from '../lib/legal';
import { useContact } from './ContactDialog';

export function Footer() {
  const contact = useContact();
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-4 py-8 sm:px-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-display text-sm tracking-tight">
            {t.footer.title}
          </p>
          <p className="mt-2 font-mono text-[11px] text-muted">
            {t.footer.credit}
          </p>
          {/* A shop has to say who is selling and on what terms. Held back
              until William has filled those details in, so the footer never
              links to pages with blanks in them. */}
          {legalReady ?
          <nav aria-label={t.footer.legal} className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
              <Link to="/legal" className="transition-colors hover:text-ink">{t.footer.legal}</Link>
              <Link to="/terms" className="transition-colors hover:text-ink">{t.footer.terms}</Link>
              <Link to="/privacy" className="transition-colors hover:text-ink">{t.footer.privacy}</Link>
            </nav> :
          null}
        </div>

        {/* Lined up from the top: both headings on one line, both first rows
            under them, whatever else a column holds below. */}
        <div className="flex flex-wrap items-start gap-8">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
              {t.footer.social}
            </p>
            <div className="mt-2 flex items-center gap-4">
              <a
                href={site.contact.artstation}
                target="_blank"
                rel="noreferrer"
                aria-label={t.footer.artstation}
                className="text-muted transition-colors hover:text-ink">

                <TriangleIcon className="h-5 w-5" aria-hidden="true" />
              </a>
              <a
                href={site.contact.instagram}
                target="_blank"
                rel="noreferrer"
                aria-label={t.footer.instagram}
                className="text-muted transition-colors hover:text-ink">

                <InstagramIcon className="h-5 w-5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
              {t.footer.contact}
            </p>
            <a
              href={`mailto:${site.contact.email}`}
              // As tall as the icon row beside it, at the same distance below its heading.
              className="mt-2 flex h-5 items-center gap-2 text-sm transition-opacity hover:opacity-70">
              
              <MailIcon className="h-4 w-4" aria-hidden="true" />
              {site.contact.email}
            </a>
            <button
              type="button"
              onClick={() => contact()}
              className="mt-3 inline-flex items-center gap-2 border border-line px-3 py-1.5 text-sm transition-colors hover:border-ink">

              <SendIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {t.contact.write}
            </button>
          </div>
        </div>
      </div>
    </footer>);

}