/**
 * Contact form — the site's "write to William" window posts here.
 *
 *   POST …/functions/v1/contact  { name, email, kind, message, budget?, lang?,
 *                                  page?, website, elapsed }
 *
 * Every message is kept in the messages table, which William reads in the
 * editor; when a mail service is configured it is also sent to him as one
 * condensed e-mail, with a subject he can search his inbox for
 * ("[Site] Projet sur mesure — Jeanne Martin") and the sender as reply-to.
 *
 * Deployed with verify_jwt off: the form is public. What stops abuse is
 * here — a hidden field bots fill in, a minimum time to write, and a few
 * messages per sender per ten minutes.
 *
 * Secrets (all optional; without the first, messages land in the editor only):
 *   RESEND_API_KEY  — a Resend key (resend.com, free up to 3,000 mails a month)
 *   CONTACT_TO      — who receives them; default: the site's contact e-mail
 *   CONTACT_FROM    — the sender; default "Site William Vasseur
 *                     <onboarding@resend.dev>", which Resend only delivers to
 *                     the address its account was opened with
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const KINDS = {
  commission: 'Projet sur mesure',
  order: 'Question sur une commande',
  collab: 'Collaboration',
  other: 'Autre',
} as const;
type Kind = keyof typeof KINDS;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** The sender's address, hashed with the day: rate limiting without a log of who. */
async function senderHash(req: Request): Promise<string> {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${day}`));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function recipient(): Promise<string | null> {
  const fixed = Deno.env.get('CONTACT_TO');
  if (fixed) return fixed;
  const { data } = await db.from('site_content').select('key, value').in('key', ['legal', 'contact']);
  const values = Object.fromEntries((data ?? []).map((r) => [r.key, r.value as Record<string, string>]));
  return values.legal?.email || values.contact?.email || null;
}

async function mail(row: {
  kind: Kind;
  name: string;
  email: string;
  message: string;
  budget: string;
  lang: string;
  page: string;
}): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const to = await recipient();
  if (!key || !to) return false;

  const when = new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' });
  const lines = [
    `${KINDS[row.kind]} — reçu le ${when}`,
    '',
    `Nom : ${row.name}`,
    `E-mail : ${row.email}`,
    ...(row.budget ? [`Budget : ${row.budget}`] : []),
    `Langue du site : ${row.lang.toUpperCase() || '—'}`,
    `Envoyé depuis : ${row.page || '—'}`,
    '',
    'Message :',
    row.message,
    '',
    '—',
    `Répondre à ce mail répond directement à ${row.name}.`,
    'Tous les messages sont aussi dans l’éditeur du site, onglet Messages.',
  ];

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('CONTACT_FROM') ?? 'Site William Vasseur <onboarding@resend.dev>',
      to: [to],
      reply_to: row.email,
      // Always the same shape, so one search finds every message of a kind.
      subject: `[Site] ${KINDS[row.kind]} — ${row.name}`,
      text: lines.join('\n'),
    }),
  });
  if (!res.ok) console.error('resend refused', res.status, await res.text());
  return res.ok;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: 'Invalid message' }, 400);

  // A bot fills in the field people never see, or posts the instant the form
  // appears. It is told the message went through, and nothing is kept.
  const elapsed = Number(body.elapsed);
  if (text(body.website, 200) || !Number.isFinite(elapsed) || elapsed < 2500) return json({ ok: true });

  const row = {
    kind: (Object.keys(KINDS).includes(String(body.kind)) ? body.kind : 'other') as Kind,
    name: text(body.name, 100),
    email: text(body.email, 200),
    message: text(body.message, 5000),
    budget: text(body.budget, 100),
    lang: text(body.lang, 5),
    page: text(body.page, 200),
  };
  if (!row.name) return json({ error: 'name' }, 400);
  if (!EMAIL.test(row.email)) return json({ error: 'email' }, 400);
  if (row.message.length < 10) return json({ error: 'message' }, 400);

  const ip_hash = await senderHash(req);
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [{ count: fromSender }, { count: overall }] = await Promise.all([
    db.from('messages').select('id', { count: 'exact', head: true }).eq('ip_hash', ip_hash).gte('created_at', tenMinutesAgo),
    db.from('messages').select('id', { count: 'exact', head: true }).gte('created_at', hourAgo),
  ]);
  if ((fromSender ?? 0) >= 3 || (overall ?? 0) >= 40) return json({ error: 'busy' }, 429);

  const { data: saved, error } = await db
    .from('messages')
    .insert({ ...row, budget: row.budget || null, ip_hash })
    .select('id')
    .single();
  if (error) {
    console.error('could not save message', error);
    return json({ error: 'save' }, 500);
  }

  if (await mail(row)) await db.from('messages').update({ emailed: true }).eq('id', saved.id);
  return json({ ok: true });
});
