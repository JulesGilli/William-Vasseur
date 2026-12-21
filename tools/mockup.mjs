/**
 * Puts a poster into a photo of a room — the "see it on a wall" image the
 * shop shows next to each print.
 *
 * William makes the room once, in Photoshop or Blender, as a flat image with
 * the inside of the frame painted pure green (#00FF00) — the way a smart
 * object is marked out in a mock-up file. Optionally a second image, the same
 * size, holds the light on top: glare on the glass, the frame's shadow,
 * painted on transparency. This finds the green, fits the artwork into it,
 * lays the room back over it with the green made transparent — so the frame's
 * edges sit over the print — and the light over all of it.
 *
 * The artwork fills the opening like a print cut to the mount, which loses a
 * sliver at the edges when the two shapes differ slightly. When they differ a
 * lot — a square print and only a tall frame to put it in — it is mounted
 * whole on the passe-partout instead, the way a framer would.
 *
 * Seen from the front only; a frame shot at an angle would need its four
 * corners, not a rectangle.
 *
 *   node tools/mockup.mjs art.webp room.png [lights.png] out.webp
 */
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

/** How green a pixel is: how far its green rises above its red and blue. */
const greenness = (r, g, b) => g - Math.max(r, b);
// Fully keyed above this; feathered between SOFT and HARD, so the anti-aliased
// rim of the green does not leave a green line around the print.
const HARD = 100;
const SOFT = 40;

/** Cropping may cost up to a quarter of the artwork; past that it is mounted whole. */
const KEEP = 0.75;
/** The mount when the template shows none around the green. */
const PAPER = { r: 240, g: 238, b: 234 };

/** A room template, read once: its green keyed out, and where the green was. */
export async function readRoom(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;

  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (greenness(data[i], data[i + 1], data[i + 2]) <= HARD) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error(`no green area found in ${file}`);

  const mount = mountColour(data, width, height, { minX, minY, maxX, maxY });

  for (let i = 0; i < data.length; i += 4) {
    const k = greenness(data[i], data[i + 1], data[i + 2]);
    if (k > HARD) {
      data[i + 3] = 0;
    } else if (k > SOFT) {
      // Partly green: let the print show through, and take the green cast out
      // of what remains.
      data[i + 3] = Math.round(data[i + 3] * (1 - (k - SOFT) / (HARD - SOFT)));
      data[i + 1] = Math.max(data[i], data[i + 2]);
    }
  }

  return {
    width,
    height,
    hole: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
    mount,
    cutout: await sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer()
  };
}

/** The colour of the passe-partout: the middle value of a thin band around the green. */
function mountColour(data, width, height, { minX, minY, maxX, maxY }) {
  const seen = [[], [], []];
  const look = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    if (greenness(data[i], data[i + 1], data[i + 2]) > SOFT / 4) return;
    for (let c = 0; c < 3; c++) seen[c].push(data[i + c]);
  };
  for (let d = 4; d <= 8; d++) {
    for (let x = minX; x <= maxX; x++) look(x, minY - d), look(x, maxY + d);
    for (let y = minY; y <= maxY; y++) look(minX - d, y), look(maxX + d, y);
  }
  if (!seen[0].length) return PAPER;
  const [r, g, b] = seen.map((v) => v.sort((a, z) => a - z)[v.length >> 1]);
  // Dark means the green runs right up to the frame: there is no mount to match.
  return (r + g + b) / 3 > 150 ? { r, g, b } : PAPER;
}

/** How much of an artwork survives being cropped to an opening: 1 is all of it. */
export function fitness(art, hole) {
  const a = art.width / art.height;
  const b = hole.width / hole.height;
  return Math.min(a, b) / Math.max(a, b);
}

export async function composeMockup(art, room, lights, out, { maxEdge = 1800 } = {}) {
  const { width, height, hole, mount, cutout } = room;
  const whole = fitness(await sharp(art).metadata(), hole) < KEEP;
  const print = await sharp(art).
  // A cut-out prints on white paper, not on black.
  flatten({ background: '#ffffff' }).
  resize(hole.width, hole.height, whole ? { fit: 'contain', background: mount } : { fit: 'cover' }).
  toBuffer();

  const layers = [
  { input: print, left: hole.x, top: hole.y },
  { input: cutout, left: 0, top: 0 }];

  if (lights) layers.push({ input: await sharp(lights).resize(width, height, { fit: 'fill' }).toBuffer(), left: 0, top: 0 });

  const flat = await sharp({ create: { width, height, channels: 3, background: '#000000' } }).
  composite(layers).
  png().
  toBuffer();

  await sharp(flat).
  resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true }).
  webp({ quality: 84, effort: 5 }).
  toFile(out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 3 || args.length === 4) {
    const [art, file, lights, out] = args.length === 3 ? [args[0], args[1], null, args[2]] : args;
    const room = await readRoom(file);
    await composeMockup(art, room, lights, out);
    console.log(`frame ${room.hole.width}x${room.hole.height} at ${room.hole.x},${room.hole.y} -> ${out}`);
  }
}
