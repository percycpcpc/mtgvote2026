"use client";

import React, { useEffect, useRef } from "react";

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  rotation: number;
  vRot: number;
  color: string;
  life: number;
  maxLife: number;
  shape: "rect" | "diamond";
}

const CONFETTI_COLORS = [
  "#c0fc49", // Arcade Lime
  "#39ecff", // Electric Cyan
  "#ff64ac", // Hot Pink
  "#f2f7ff", // Crisp White
  "#d32c80", // Deep Pink
];

export function fireBallotConfetti(originX?: number, originY?: number): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("jankies:confetti", {
      detail: {
        x: originX ?? window.innerWidth * 0.5,
        y: originY ?? window.innerHeight * 0.72,
      },
    })
  );
}

/**
 * Click-triggered celebration confetti canvas ONLY.
 * Runs zero animation frames while idle (no ambient snow or particles).
 */
export function SnowTinselCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = reducedMotionQuery.matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let confettiParticles: ConfettiParticle[] = [];
    let rafId = 0;
    let lastTick = performance.now();

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden || confettiParticles.length === 0) {
        ctx.clearRect(0, 0, width, height);
        return;
      }

      const dt = Math.min((now - lastTick) / 1000, 0.05);
      lastTick = now;

      ctx.clearRect(0, 0, width, height);

      const nextConfetti: ConfettiParticle[] = [];
      for (const c of confettiParticles) {
        c.life += dt;
        if (c.life >= c.maxLife) continue;
        c.vy += 700 * dt;
        c.vx *= 0.985;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rotation += c.vRot * dt;

        const alpha = Math.max(0, 1 - c.life / c.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rotation);
        ctx.fillStyle = c.color;
        if (c.shape === "diamond") {
          ctx.beginPath();
          ctx.moveTo(0, -c.height * 0.55);
          ctx.lineTo(c.width * 0.55, 0);
          ctx.lineTo(0, c.height * 0.55);
          ctx.lineTo(-c.width * 0.55, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);
        }
        ctx.restore();
        nextConfetti.push(c);
      }

      confettiParticles = nextConfetti;
      if (confettiParticles.length > 0) {
        rafId = window.requestAnimationFrame(loop);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    const onConfetti = (ev: Event) => {
      if (reducedMotion || document.hidden) return;
      const custom = ev as CustomEvent<{ x?: number; y?: number }>;
      const ox = custom.detail?.x ?? width * 0.5;
      const oy = custom.detail?.y ?? height * 0.72;
      const burstCount = 56;

      for (let i = 0; i < burstCount; i++) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.15;
        const speed = 220 + Math.random() * 420;
        confettiParticles.push({
          x: ox + (Math.random() - 0.5) * 28,
          y: oy + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          width: 5 + Math.random() * 4,
          height: 6 + Math.random() * 5,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 10,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          life: 0,
          maxLife: 1.15 + Math.random() * 0.45,
          shape: i % 3 === 0 ? "diamond" : "rect",
        });
      }

      if (!rafId) {
        lastTick = performance.now();
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion) {
        confettiParticles = [];
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        ctx.clearRect(0, 0, width, height);
      }
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("jankies:confetti", onConfetti);
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("jankies:confetti", onConfetti);
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 55,
        pointerEvents: "none",
      }}
    />
  );
}
