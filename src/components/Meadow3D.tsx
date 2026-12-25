import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../pip/useReducedMotion';

/**
 * The 3D meadow behind everything. three.js loads lazily; until then (or without
 * WebGL) the world's CSS sky gradient shows through.
 */
/** `followPointer`: tilt the camera toward the pointer (the game screen). Off on the start page. */
export function Meadow3D({ followPointer = true }: { followPointer?: boolean } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let cleanup = () => {};

    import('../scene/meadow')
      .then(({ createMeadow }) => {
        if (disposed) return;
        let meadow: ReturnType<typeof createMeadow>;
        try {
          meadow = createMeadow(canvas, { still: reduced });
        } catch {
          return; // no WebGL: keep the CSS sky
        }
        const box = canvas.parentElement!;
        const ro = new ResizeObserver(() => meadow.resize(box.clientWidth, box.clientHeight));
        ro.observe(box);
        meadow.resize(box.clientWidth, box.clientHeight);
        meadow.start();
        canvas.classList.add('is-ready');

        const onMove = (e: PointerEvent) => meadow.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
        const onVis = () => (document.hidden ? meadow.stop() : meadow.start());
        if (followPointer) window.addEventListener('pointermove', onMove);
        document.addEventListener('visibilitychange', onVis);
        cleanup = () => {
          ro.disconnect();
          window.removeEventListener('pointermove', onMove);
          document.removeEventListener('visibilitychange', onVis);
          meadow.dispose();
        };
      })
      .catch(() => {});

    return () => {
      disposed = true;
      cleanup();
    };
  }, [reduced, followPointer]);

  return <canvas ref={canvasRef} className="meadow3d" aria-hidden="true" />;
}
