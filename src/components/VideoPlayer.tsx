import { useEffect, useRef, useState } from 'react';
import { PlayIcon } from 'lucide-react';
import { t } from '../i18n';

interface VideoPlayerProps {
  src: string;
  /** Shown until the video is played. */
  poster: string;
  /** What the video is, e.g. "Navana — Turntable". */
  label: string;
  /** "1920 × 1080": holds the frame's shape before anything has loaded. */
  size?: string;
  className?: string;
}

/**
 * A video that costs nothing until it is wanted: only its cover is loaded,
 * and not a byte of the film before the visitor presses play. A project can
 * then carry several without opening any slower.
 */
export function VideoPlayer({ src, poster, label, size, className = '' }: VideoPlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  // The play button leaves once pressed; the keyboard moves on to the video.
  useEffect(() => {
    if (started) video.current?.focus({ preventScroll: true });
  }, [started]);

  return (
    <div className="relative">
      <video
        ref={video}
        src={src}
        poster={poster}
        preload="none"
        controls={started}
        playsInline
        aria-label={label}
        style={{ aspectRatio: size?.replace('×', '/') }}
        onPlay={() => {
          // One at a time, or their sounds pile up.
          for (const other of document.querySelectorAll('video')) {
            if (other !== video.current) other.pause();
          }
        }}
        className={`w-full object-contain outline-none ${className}`} />

      {started ?
      null :
      <button
        type="button"
        aria-label={t.projects.play(label)}
        onClick={() => {
          setStarted(true);
          video.current?.play().catch(() => {
            // Refused only when the file cannot be played, and the controls
            // then say so themselves.
          });
        }}
        className="group absolute inset-0 flex items-center justify-center">

          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ink text-bg transition-transform duration-300 group-hover:scale-105">
            <PlayIcon className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
          </span>
        </button>
      }
    </div>);

}
