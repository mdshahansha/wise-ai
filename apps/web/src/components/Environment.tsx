import { useEffect, useRef } from 'react';
import { useThemeStore } from '../theme/themeStore';

const PARTICLES = 60;
/** Slow ambient drift, in CSS pixels per frame. Kept under 0.3 so it never pulls the eye. */
const MAX_SPEED = 0.25;

/**
 * Doomsday environment: sparse embers rising slowly through the torchlit hall.
 * Decorative only. Off for other looks, for reduced motion, and while the tab is hidden.
 */
export function Environment() {
  const skin = useThemeStore((s) => s.skin);
  const resolved = useThemeStore((s) => s.resolved);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (skin !== 'doomsday' || !canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const dots = Array.from({ length: PARTICLES }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.4 + Math.random() * 1.1,
      vx: (Math.random() - 0.5) * MAX_SPEED,
      vy: -Math.random() * MAX_SPEED,
      a: 0.15 + Math.random() * 0.45,
    }));
    const tint = resolved === 'dark' ? '232, 176, 74' : '138, 100, 18';

    let frame = 0;
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.x += d.vx;
        d.y += d.vy;
        if (d.y < -4) { d.y = h + 4; d.x = Math.random() * w; }
        if (d.x < -4) d.x = w + 4;
        if (d.x > w + 4) d.x = -4;
        // Embers cool as they rise: brightest low, fading toward the top.
        const lit = d.y / h;
        ctx.globalAlpha = d.a * (0.35 + 0.65 * lit) * (resolved === 'dark' ? 1 : 0.5);
        ctx.fillStyle = `rgb(${tint})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      ctx.clearRect(0, 0, w, h);
    };
  }, [skin, resolved]);

  if (skin !== 'doomsday') return null;
  return <canvas ref={ref} className="environment" aria-hidden="true" />;
}
