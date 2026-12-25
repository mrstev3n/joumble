import { useEffect, useRef } from "react";

const palette = [
  "#dbf780",
  "#8ae6da",
  "#c1b3ff",
  "#ffbc84",
  "#ffabc6",
  "#a4caff",
];

/**
 * One burst of confetti when the final podium is revealed. Drawn on a canvas,
 * never blocks a click, and stays off when the viewer prefers reduced motion.
 */
export function Confetti({ delay = 900 }: { delay?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let raf = 0;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      el.width = el.clientWidth * ratio;
      el.height = el.clientHeight * ratio;
    };
    resize();
    window.addEventListener("resize", resize);
    const w = () => el.width;
    const h = () => el.height;
    const pieces = Array.from({ length: 220 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? w() * 0.08 : w() * 0.92,
        y: h() * 0.62,
        vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 12) * ratio,
        vy: -(14 + Math.random() * 16) * ratio,
        size: (6 + Math.random() * 8) * ratio,
        spin: Math.random() * Math.PI,
        vspin: (Math.random() - 0.5) * 0.3,
        color: palette[i % palette.length],
        round: Math.random() < 0.3,
      };
    });
    const start = performance.now() + delay;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now < start) return;
      frame++;
      ctx.clearRect(0, 0, w(), h());
      let alive = 0;
      for (const p of pieces) {
        p.vy += 0.45 * ratio;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.spin += p.vspin;
        if (p.y > h() + 40) continue;
        alive++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = frame > 200 ? Math.max(0, 1 - (frame - 200) / 80) : 1;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }
      if (!alive || frame > 280) {
        cancelAnimationFrame(raf);
        ctx.clearRect(0, 0, w(), h());
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [delay]);
  return <canvas ref={canvas} className="croom-confetti" aria-hidden="true" />;
}
