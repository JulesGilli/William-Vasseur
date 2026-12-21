/**
 * Makes an uploaded video fit to stream: MP4 with H.264, which every browser
 * plays, its index at the front so it starts before it has finished loading,
 * and at most 1080p.
 *
 * Needs ffmpeg. The deploy machine has none, so it is installed there the
 * first time a build has a new video to prepare, and never otherwise.
 */
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';

const run = promisify(execFile);
const BIG = { maxBuffer: 64 * 1024 * 1024 };

/** Longest side allowed: 1920 × 1080 lying down, 1080 × 1920 standing up. */
const LONGEST = 1920;
/** A file already lighter than this is repackaged, not compressed a second time. */
const LIGHT_ENOUGH = 9_000_000;

let ready = false;
/** Throws when ffmpeg cannot be had: that is the machine's fault, not the video's. */
export function ensureFfmpeg() {
  if (ready) return;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    if (!process.env.CI) throw new Error('ffmpeg is needed to prepare a video: install it, or leave this to the deploy');
    execFileSync('sudo', ['apt-get', 'update', '-qq'], { stdio: 'inherit' });
    execFileSync('sudo', ['apt-get', 'install', '-y', '-qq', '--no-install-recommends', 'ffmpeg'], { stdio: 'inherit' });
  }
  ready = true;
}

async function probe(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], BIG);
  const { streams, format } = JSON.parse(stdout);
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!video) throw new Error('no picture in this file');
  return { video, audio: streams.find((s) => s.codec_type === 'audio'), format };
}

export async function prepareVideo(input, output) {
  const { video, audio, format } = await probe(input);
  const asIs =
    video.codec_name === 'h264' &&
    video.pix_fmt === 'yuv420p' &&
    Math.max(video.width, video.height) <= LONGEST &&
    Number(format.bit_rate) <= LIGHT_ENOUGH;

  const picture = asIs ?
    ['-c:v', 'copy'] :
    [
      '-vf', `scale='min(${LONGEST},iw)':'min(${LONGEST},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p`,
      '-fpsmax', '60',
      // Constant quality, with a ceiling: a grainy render would otherwise
      // take whatever it is given.
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-maxrate', '8M', '-bufsize', '16M'
    ];
  const sound = !audio ? ['-an'] : audio.codec_name === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k'];

  await run('ffmpeg', [
    '-v', 'error', '-y', '-i', input,
    '-map', `0:${video.index}`, ...(audio ? ['-map', `0:${audio.index}`] : []),
    ...picture, ...sound,
    '-map_metadata', '-1', '-movflags', '+faststart', output
  ], BIG);
  return { asIs };
}

/** A cover for a video without one: a frame a little way in, as films tend to open on black. */
export async function coverFrom(video, output) {
  const { video: picture, format } = await probe(video);
  // Many exports do not say how their colours are coded. Browsers then take
  // anything of 720 lines and up as BT.709; ffmpeg would not, and the cover
  // would shift in colour the moment the film starts.
  const unsaid = !picture.color_space || picture.color_space === 'unknown';
  const matrix = unsaid && picture.height >= 720 ? 'bt709' : 'auto';
  const at = Math.min(5, Number(format.duration || 0) * 0.2);
  const { stdout } = await run(
    'ffmpeg',
    ['-v', 'error', '-ss', String(at), '-i', video, '-vf', `scale=in_color_matrix=${matrix}`, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'],
    { ...BIG, encoding: 'buffer' }
  );
  await sharp(stdout).webp({ quality: 86 }).toFile(output);
}
