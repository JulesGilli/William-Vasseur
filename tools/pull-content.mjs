/**
 * Usage: node tools/pull-content.mjs
 *
 * Runs before every build. Fetches what William has published — projects and
 * the home page's text — writes it to src/data/content.json, and brings every
 * uploaded file the content mentions into public/media/. Raw exports are made
 * fit for the web on the way: 3D by tools/optimise-model.mjs, pictures as WebP,
 * a project's videos by tools/video.mjs.
 *
 * The site never talks to the database at runtime: it is built from this
 * file, so it stays static, fast, and up while the database sleeps.
 *
 * Media references: a value starting with "/" is a file already in the
 * repository and passes through untouched; anything else is a key in the
 * "media" storage bucket, downloaded here and rewritten to "/media/<key>".
 * A key names one upload for good, so what is already here is never fetched
 * again; the deploy keeps the folder between builds for the same reason.
 *
 * When the database cannot be reached: in CI the build fails, so a stale
 * snapshot is never deployed over newer published content; locally it warns
 * and keeps the committed content.json, so the site still runs offline.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { composeMockup, fitness, readRoom } from './mockup.mjs';
import { coverFrom, ensureFfmpeg, prepareVideo } from './video.mjs';

// Both are public by design — the publishable key ships in every page.
const URL = process.env.SUPABASE_URL ?? 'https://jgxguuviojnwjideytyb.supabase.co';
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_BQ-X9n353xfbdy-CqFqeVg_0E4s2YXW';

const OUT = 'src/data/content.json';
const MEDIA = 'public/media';
const strict = Boolean(process.env.CI);

async function rest(path) {
  const res = await fetch(`${URL}/rest/v1/${path}`, { headers: { apikey: KEY } });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
}

/** Everything in public/media this content uses; the rest is swept at the end. */
const used = new Set();
const onSite = (sitePath) => {
  const file = join('public', sitePath);
  used.add(file);
  return file;
};

const RAW_IMAGE = /\.(png|jpe?g)$/i;

/**
 * Bring one storage object into public/media, once. Returns its site path.
 *
 * A render comes out of Blender or Unreal as a PNG of up to 14 MB. As WebP, at
 * the same dimensions, it is some seven times lighter and keeps its grain:
 * the "text" preset and a high quality, because the usual settings smooth the
 * fine texture off a render. `asIs` is for the room templates, whose green has to stay exactly green.
 */
async function fetchMedia(key, { optimise = false, asIs = false } = {}) {
  const image = !asIs && RAW_IMAGE.test(key);
  const sitePath = `/media/${image ? key.replace(RAW_IMAGE, '.webp') : key}`;
  const target = onSite(sitePath);
  if (!existsSync(target)) {
    const res = await fetch(`${URL}/storage/v1/object/public/media/${encodeURI(key)}`);
    if (!res.ok) throw new Error(`media "${key}" → HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    await mkdir(dirname(target), { recursive: true });

    if (optimise) {
      // A raw Blender export goes through the same pipeline as every model
      // already on the site, so an upload lands in the same weight class.
      const raw = join(tmpdir(), `raw-${process.pid}-${key.replace(/[^\w.-]/g, '_')}`);
      await writeFile(raw, bytes);
      execFileSync(process.execPath, ['tools/optimise-model.mjs', raw, target], { stdio: 'inherit' });
    } else if (image) {
      // rotate(): a phone photo is stored sideways, with a note to turn it.
      await sharp(bytes).rotate().webp({ quality: 94, preset: 'text', smartSubsample: true, smartDeblock: true, effort: 5 }).toFile(target);
    } else {
      await writeFile(target, bytes);
    }
    console.log(`  media  ${key}${optimise ? ' (optimised)' : image ? ' (as WebP)' : ''}`);
  }
  return sitePath;
}

/** Where a reference lives on the site; an upload used twice is fetched once. */
const fetched = new Map();
const resolve = (ref, options) => {
  if (!ref || ref.startsWith('/')) return ref;
  if (!fetched.has(ref)) fetched.set(ref, fetchMedia(ref, options));
  return fetched.get(ref);
};

/** One conversion at a time: each already uses every core there is. */
let converting = Promise.resolve();

/**
 * A project's video, ready to stream, and a cover taken from it. Null when the
 * file cannot be read: one bad export must not hold back the whole publish.
 */
function resolveVideo(ref, title) {
  const base = `/media/${ref.replace(/\.\w+$/, '')}`;
  const video = { src: `${base}.web.mp4`, cover: `${base}.cover.webp` };
  const file = onSite(video.src);
  const cover = onSite(video.cover);

  const job = converting.then(async () => {
    if (existsSync(file) && existsSync(cover)) return video;
    ensureFfmpeg();
    const res = await fetch(`${URL}/storage/v1/object/public/media/${encodeURI(ref)}`);
    if (!res.ok) throw new Error(`media "${ref}" → HTTP ${res.status}`);
    const raw = join(tmpdir(), `raw-${process.pid}-${ref.replace(/[^\w.-]/g, '_')}`);
    const half = `${raw}.half.mp4`;
    await writeFile(raw, Buffer.from(await res.arrayBuffer()));
    await mkdir(dirname(file), { recursive: true });
    try {
      // Finished elsewhere, then copied in: a build cut short must not leave
      // half a video for the next one to take as done.
      const { asIs } = await prepareVideo(raw, half);
      await coverFrom(half, cover);
      await copyFile(half, `${file}.part`);
      await rename(`${file}.part`, file);
      console.log(`  video  ${ref}${asIs ? '' : ' (converted)'}`);
      return video;
    } catch (error) {
      console.warn(`::warning::video "${ref}" left out of "${title}": ${String(error.message).slice(0, 300)}`);
      return null;
    } finally {
      await Promise.all([raw, half].map((path) => rm(path, { force: true })));
    }
  });
  converting = job.catch(() => {});
  return job;
}

/** Names a made file after what it was made from, so a change makes a new one. */
const hashOf = (...parts) => createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 8);

/** William's room templates — tall, wide, square — as far as he has made them. */
async function readRooms(templates = {}) {
  const rooms = [];
  for (const shape of ['portrait', 'landscape', 'square']) {
    const { room, lights } = templates[shape] ?? {};
    if (!room) continue;
    const file = await resolve(room, { asIs: true });
    const light = lights ? await resolve(lights, { asIs: true }) : '';
    try {
      rooms.push({ shape, file, light, ...(await readRoom(join('public', file))) });
    } catch (error) {
      // One unusable template must not hold back everything else he published.
      console.warn(`  mockup ${shape} room left out: ${error.message}`);
    }
  }
  return rooms;
}

/**
 * A poster's room photo, composed from William's templates (tools/mockup.mjs),
 * in whichever frame is closest to the artwork's own shape.
 */
async function mockupFor(name, image, rooms) {
  if (!rooms.length) return undefined;
  const art = join('public', image);
  const size = await sharp(art).metadata();
  const room = rooms.reduce((best, r) => fitness(size, r.hole) > fitness(size, best.hole) ? r : best);

  const sitePath = `/media/mockups/${name}-${hashOf(image, room.file, room.light, 'v2')}.webp`;
  const target = onSite(sitePath);
  if (!existsSync(target)) {
    await mkdir(dirname(target), { recursive: true });
    await composeMockup(art, room, room.light ? join('public', room.light) : null, target);
    console.log(`  mockup ${name} (${room.shape} room)`);
  }
  return sitePath;
}

/** The small square a design is picked by. */
async function thumbFor(image) {
  const sitePath = `/media/thumbs/${hashOf(image, 'v1')}.webp`;
  const target = onSite(sitePath);
  if (!existsSync(target)) {
    await mkdir(dirname(target), { recursive: true });
    await sharp(join('public', image)).resize(112, 112, { fit: 'cover' }).webp({ quality: 82 }).toFile(target);
  }
  return sitePath;
}

/** "1920 × 1080", read from the file itself, so nobody has to type it. */
async function measure(sitePath) {
  const { width, height } = await sharp(join('public', sitePath)).metadata();
  return `${width} × ${height}`;
}

/** Drops what earlier content used and this one does not. */
async function sweep(folder) {
  if (!existsSync(folder)) return;
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) await sweep(path);
    else if (!used.has(path)) await rm(path);
  }
}

async function pull() {
  const [projects, blocks, products] = await Promise.all([
    rest('projects?select=*&published=eq.true&order=position'),
    rest('site_content?select=key,value'),
    // The catalogue as the shop function serves it: the same shape the store
    // renders, so the build and the live checkout can never disagree on it.
    fetch(`${URL}/functions/v1/shop/products`).then((res) => {
      if (!res.ok) throw new Error(`shop/products → HTTP ${res.status}`);
      return res.json();
    })
  ]);

  const site = Object.fromEntries(blocks.map((b) => [b.key, b.value]));

  await Promise.all(projects.map(async (p) => {
    p.poster = await resolve(p.poster);
    p.model = await resolve(p.model, { optimise: true });
    for (const r of p.renders) {
      r.src = await resolve(r.src);
      if (!r.size) r.size = await measure(r.src);
    }
    const videos = await Promise.all((p.videos ?? []).map(async ({ src, poster, ...rest }) => {
      const video = await resolveVideo(src, p.title);
      if (!video) return null;
      return {
        ...rest,
        src: video.src,
        poster: poster ? await resolve(poster) : video.cover,
        size: await measure(video.cover)
      };
    }));
    p.videos = videos.filter(Boolean);
    for (const s of p.stages) {
      s.image = await resolve(s.image);
      if (s.video) {
        const video = await resolveVideo(s.video, p.title);
        s.video = video?.src ?? null;
        s.image ||= video?.cover;
      }
    }
    // "Buy this poster" goes once the poster has left the shop.
    for (const link of ['shop_poster', 'shop_figurine']) {
      if (!products.some((product) => product.id === p[link])) p[link] = null;
    }
  }));

  if (site.hero?.piece) {
    site.hero.piece.poster = await resolve(site.hero.piece.poster);
    site.hero.piece.model = await resolve(site.hero.piece.model, { optimise: true });
  }
  if (site.about) site.about.portrait = await resolve(site.about.portrait);
  for (const s of site.process?.stages ?? []) {
    s.image = await resolve(s.image);
    if (s.video) s.video = await resolve(s.video);
  }

  // Room templates, brought down like any other upload, then used up here:
  // the site only ever sees the finished mock-ups.
  const rooms = await readRooms(site.mockup);
  delete site.mockup;

  /** The pictures of a product, or of one of its designs. */
  const dress = async (piece, name, isPrint) => {
    piece.image = await resolve(piece.image);
    piece.model = (await resolve(piece.model, { optimise: true })) ?? undefined;
    // One William made himself wins; otherwise prints get one composed.
    piece.mockup = piece.mockup ?
    await resolve(piece.mockup) :
    isPrint ? await mockupFor(name, piece.image, rooms) : undefined;
  };

  await Promise.all(products.map(async (product) => {
    const isPrint = product.family === 'Poster';
    const designs = product.designs ?? [];
    for (const design of designs) {
      await dress(design, `${product.id}-${design.id}`, isPrint);
      design.thumb = await thumbFor(design.image);
    }
    // With designs, the product is shown as its first one.
    if (designs.length) Object.assign(product, (({ image, model, mockup }) => ({ image, model, mockup }))(designs[0]));
    else await dress(product, product.id, isPrint);
  }));

  // Only the fields the site renders: no timestamps, so an unchanged
  // publish produces an unchanged file. A project's translations sit in
  // their own column; here they join the "_i18n" convention the rest of the
  // content already follows (see src/i18n/localize.ts).
  const clean = projects.map(({ updated_at, published, position, i18n, ...rest }) => ({
    ...rest,
    _i18n: i18n ?? {}
  }));
  await writeFile(OUT, JSON.stringify({ projects: clean, site, products }, null, 2) + '\n');
  await sweep(MEDIA);
  console.log(
    `content: ${clean.length} projects, ${blocks.length} text blocks, ${products.length} products → ${OUT}`
  );
}

try {
  await pull();
} catch (error) {
  if (strict) {
    console.error(`content: could not pull published content (${error.message}).`);
    console.error('Refusing to build from a snapshot that may be older than what is published.');
    process.exit(1);
  }
  console.warn(`content: ${error.message} — keeping the committed ${OUT}.`);
}
