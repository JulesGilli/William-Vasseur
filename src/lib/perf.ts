/**
 * Whether this browser draws WebGL without a graphics card.
 *
 * Brave and Chrome fall back to a software renderer (SwiftShader) when
 * hardware acceleration is off or the GPU is blocklisted. Everything still
 * works, but each animated shader and each 3D frame is then computed by the
 * processor, and the whole page lags: what William saw in Brave on his
 * computer and not on his phone. In that case the site draws less — still
 * backgrounds, no shadows, no blur behind the header — rather than stutter.
 *
 * `?lite` in the address forces it, to check whether a slow browser gets
 * faster: if it does, the graphics card is the cause.
 */
let cached: boolean | null = null;

export function lowPower(): boolean {
  if (cached !== null) return cached;
  cached = detect();
  if (cached) document.documentElement.classList.add('lite');
  return cached;
}

function detect(): boolean {
  try {
    if (new URLSearchParams(window.location.search).has('lite')) return true;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl');
    if (!gl) return true;
    // Some privacy settings hide the real renderer; then this says nothing
    // and the frame-time checks in the animations take over.
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

/**
 * Watches an animation's frame times and calls `onSlow` once if, past the
 * first second, frames average slower than 30 per second over two seconds.
 * Returns the per-frame tick to call with each frame's timestamp.
 */
export function slowFrameWatch(onSlow: () => void) {
  let last = 0;
  let start = 0;
  let total = 0;
  let frames = 0;
  let done = false;
  return (now: number) => {
    if (done) return;
    if (last === 0) {
      last = start = now;
      return;
    }
    const delta = now - last;
    last = now;
    // The first second carries loading work; a hidden tab's long gaps say
    // nothing about the machine.
    if (now - start < 1000 || delta > 250) return;
    total += delta;
    frames += 1;
    if (total < 2000) return;
    done = true;
    if (total / frames > 33) onSlow();
  };
}
