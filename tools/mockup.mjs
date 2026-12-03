/**
 * Puts a poster into a photo of a room — the "see it on a wall" image the
 * shop shows next to each print.
 *
 * William makes the room once, in Photoshop or Blender, as a flat image with
 * the inside of the frame painted pure green (#00FF00) — the way a smart
 * object is marked out in a mock-up file. Optionally a second image, the same
 * size, holds the light on top: glare on the glass, the frame's shadow,
 * painted on transparency. This finds the green, fits the artwork into it
 * (filling it, like a print cut to the mount), lays the room back over it
 * with the green made transparent — so the frame's edges sit over the print —
 * and the light over all of it.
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

export async function composeMockup(art, room, lights, out, { maxEdge = 1800 } = {}) {
  const { data, info } = await sharp(room).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;

  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const k = greenness(data[i], data[i + 1], data[i + 2]);
      if (k > HARD) {
        data[i + 3] = 0;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      } else if (k > SOFT) {
        // Partly green: let the print show through, and take the green cast
        // out of what remains.
        data[i + 3] = Math.round(data[i + 3] * (1 - (k - SOFT) / (HARD - SOFT)));
        data[i + 1] = Math.max(data[i], data[i + 2]);
      }
    }
  }
  if (maxX < 0) throw new Error(`no green area found in ${room}`);

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const print = await sharp(art).resize(boxW, boxH, { fit: 'cover' }).toBuffer();
  const roomWithHole = await sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();

  const layers = [
  { input: print, left: minX, top: minY },
  { input: roomWithHole, left: 0, top: 0 }];

  if (lights) layers.push({ input: await sharp(lights).resize(width, height, { fit: 'fill' }).toBuffer(), left: 0, top: 0 });

  const flat = await sharp({ create: { width, height, channels: 3, background: '#000000' } }).
  composite(layers).
  png().
  toBuffer();

  await sharp(flat).
  resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true }).
  webp({ quality: 84, effort: 5 }).
  toFile(out);

  return { frame: { x: minX, y: minY, width: boxW, height: boxH }, room: { width, height } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 3 || args.length === 4) {
    const [art, room, lights, out] = args.length === 3 ? [args[0], args[1], null, args[2]] : args;
    const result = await composeMockup(art, room, lights, out);
    console.log(`frame ${result.frame.width}x${result.frame.height} at ${result.frame.x},${result.frame.y} -> ${out}`);
  }
}
