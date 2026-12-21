# Shop backend — runbook

The storefront in `src/` is static (GitHub Pages). Everything dynamic — the
catalogue, stock, orders and payment — lives in a Supabase project plus
Stripe Checkout. This folder is the whole backend: two SQL migrations and two
edge functions. Nothing here runs until it is deployed to a Supabase project.

## Who owns what (freelance setup)

The infrastructure belongs to the client, not the developer:

- **Stripe** — account created by **William** in his name (his business, his
  IBAN, his tax obligations; sale proceeds must never transit through anyone
  else). William invites the developer from
  *Settings → Team* with the **Developer** role.
- **Supabase** — organization created by **William** (free, just an email).
  He invites the developer from *Organization settings → Team* as
  **Administrator**, not Developer: the Developer role is read-only on
  organization resources and cannot apply migrations, deploy functions or set
  secrets, which is the whole of the checklist below. Administrator can do all
  of that while William keeps Owner — billing, transferring the project, and
  removing members stay his alone. The shop project is created inside his
  organization, so when the engagement ends he keeps everything by removing
  one member.

  Note that on the Free plan roles are organization-wide; project-scoped roles
  need the Team plan. With one project in the org that makes no difference.

## Where it lives

- Organization: **William Vasseur 3D Art** (William is Owner).
- Project: **william-vasseur-shop**, ref `jgxguuviojnwjideytyb`, region
  `eu-west-3` (Paris), Free plan.
- Shop API: `https://jgxguuviojnwjideytyb.supabase.co/functions/v1/shop`
- Webhook: `https://jgxguuviojnwjideytyb.supabase.co/functions/v1/stripe-webhook`

Steps 1 to 3 of the checklist below are done: schema and seed applied, both
functions deployed. `SITE_URL` is optional — the shop function falls back to
the GitHub Pages address — so the only secrets left are the two Stripe ones.

## William's editor

Served at `/William-Vasseur/admin/`. Content lives in `projects`,
`site_content` and the `media` bucket; every build pulls it
(`tools/pull-content.mjs`), so the public site never calls the database.

Setting up an editor account — done in the dashboard, never in chat:

1. *Authentication → Users → Add user → Create new user*: the person's
   email and a password they choose, **Auto Confirm** ticked.
2. Grant edit rights — in the SQL editor:
   `insert into admins select id from auth.users where email = '…';`
3. Recommended: *Authentication → Sign In / Providers* → turn off
   **Allow new users to sign up**. The access policies already refuse
   writes to anyone not in `admins`, but nobody needs an account here.

The Publish button calls the `publish` function, which asks GitHub to run
the deploy workflow. It needs one secret, `GITHUB_PUBLISH_TOKEN`: a
fine-grained GitHub token limited to this repository with
**Actions: read and write**, pasted into *Edge Functions → Secrets*.

`.github/workflows/keep-alive.yml` reads the database every third day so
the Free plan never pauses it, and re-enables its own schedule each run so
GitHub does not switch it off after 60 days without a commit.

### Languages

The site reads in English, French, German and Spanish. English is the base
text; the others are overlays stored with what they translate: every object
in the jsonb content carries its own `_i18n: { fr, de, es }`, and rows that
are columns (`projects`, `products`, `variants`) carry the same in an
`i18n` column. `src/i18n/localize.ts` folds one language in; anything
missing falls back to English. In the editor, the language bar turns every
screen into that language's translation sheet.

### Shipping and legal pages

Two more `site_content` rows, edited under *Livraison & légal*:

- `shipping` — `franceCents`, `europeCents`, `freeFromCents`. Read live at
  checkout like prices. The buyer picks a country in the cart and the
  payment page is held to that country.
- `legal` — the seller's name, SIRET, address, mediator. The legal notice,
  terms of sale and privacy pages are templates in `src/i18n/legal/` filled
  with these; the footer links to them only once name, SIRET and address
  are set. French is the reference text.

### Contact form

The site's "write to William" form posts to the `contact` function
(verify_jwt off), which keeps every message in `messages` — read, marked
and deleted in the editor's Messages tab — and, when `RESEND_API_KEY` is
set, mails it to William as one condensed message
(`[Site] <kind> — <name>`, reply-to the sender). Optional secrets:
`CONTACT_TO` (default: the legal or contact e-mail), `CONTACT_FROM`
(default `onboarding@resend.dev`, which Resend only delivers to the address
the Resend account was opened with). Abuse guards: a honeypot field, a
minimum time to write, three messages per sender per ten minutes (sender =
SHA-256 of IP and day, never stored raw).

### Posters on a wall

`site_content.mockup` holds William's room templates (a room image with the
frame's inside painted #00FF00, plus an optional transparent light layer,
for a portrait, a landscape and a square frame). At every publish
`tools/pull-content.mjs` composes each Poster-family product, or each of its
designs, into the frame closest to its shape with `tools/mockup.mjs`; its own
`mockup` upload wins.

### Designs, and products off the shelf

`products.designs` lists the versions a product comes in (see the migration
`20261221000001_product_designs.sql` for the shape). They change the picture,
never the price or stock. The first is shown first, and the editor keeps the
product's own pictures equal to it. `original` is the id of the version that
existed before the first design was added: an empty design in a cart means that
one. `order_items` records the design and its name.

`products.published = false` takes a product out of the shop. The editor's
delete button calls `remove_product()`, which deletes it, or hides it when an
order refers to it.

### Uploads

The editor sends pictures as WebP to spare the Free plan's 1 GB of storage, and
`tools/pull-content.mjs` converts whatever PNG or JPEG remains. The deploy
workflow caches `public/media`, so a publish downloads only what is new.

### Videos

`projects.videos`, and an optional `video` on a project's stage, play in the
project's pop-up. `tools/video.mjs` turns each upload into a 1080p H.264 MP4 at
publish time and takes a cover from it; the page loads the cover only, and the
film when the visitor presses play. It needs ffmpeg, which the deploy installs
by itself when there is a new video to convert. A file it cannot read is left
out, with a warning on the workflow run. The home page's timelapse is separate:
it is served exactly as uploaded, because it is scrubbed by the scroll.

## What it costs

Stripe has no monthly fee; it takes a cut per sale. Supabase stays on the
Free plan: its one drawback, pausing a project after about a week without
database activity, is what the keep-alive workflow prevents. What Free does
not include is automated backups — the content is rebuilt into the site at
every publish and payments live in Stripe, but the `orders` table has no
copy elsewhere.

## Go-live checklist

1. **Create the Supabase project** (in William's org, region `eu-west-3`).
2. **Apply the migrations** in order:
   `20260809000001_shop_schema.sql`, then `20260809000002_shop_seed.sql`.
3. **Deploy both functions** (`shop` and `stripe-webhook`), each with
   `verify_jwt` disabled — `shop` is a public catalogue/checkout API and the
   webhook authenticates with Stripe's signature instead.
4. **Set the secrets** on the project:
   - `STRIPE_SECRET_KEY` — from Stripe *Developers → API keys*
     (`sk_test_…` first; swap for `sk_live_…` at launch).
   - `SITE_URL` — `https://julesgilli.github.io/William-Vasseur`
     (or the final domain).
5. **Register the webhook** in Stripe *Developers → Webhooks*:
   - endpoint `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`
   - event `checkout.session.completed`
   - copy the signing secret into the `STRIPE_WEBHOOK_SECRET` project secret.
6. **Point the front at the backend**: set the repository variable
   `VITE_SHOP_API` (GitHub → repo *Settings → Secrets and variables →
   Actions → Variables*) to
   `https://<project-ref>.supabase.co/functions/v1/shop`.
   The deploy workflow passes it into the build; while it is unset the site
   keeps its current "storefront preview" behaviour.
7. **Test in Stripe test mode**: card `4242 4242 4242 4242`, any future date,
   any CVC. Check the order flips to `paid` in the `orders` table and stock
   drops in `variants`.

## Day-to-day for William

Everything goes through the editor; `docs/guide-editeur.html` is his manual.

- **Texts, projects, products, prices, stock, shipping fees, translations**:
  the editor, then *Publier*.
- **Orders**: the editor's *Commandes* screen. Shipping addresses live in the
  Stripe dashboard next to each payment.
- **Refunds / disputes**: handled entirely from the Stripe dashboard.
