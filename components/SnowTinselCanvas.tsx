"use client";

import React, { useEffect, useRef } from "react";

interface SnowParticle {
  x: number;
  y: number;
  z: number; // 0.4 | 0.75 | 1.0
  radius: number;
  opacity: number;
  speedY: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
  kind: "snow" | "tinsel";
  color: string;
}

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
  "#f2d675",
  "#fbf0c4",
  "#c9a227",
  "#e11d48",
  "#18422b",
  "#34d399",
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

export function SnowTinselCanvas({ enabled }: { enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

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
    let isMobile = width < 1024;
    let snowParticles: SnowParticle[] = [];
    let confettiParticles: ConfettiParticle[] = [];

    const createSnowParticle = (randomY: boolean, kind: "snow" | "tinsel"): SnowParticle => {
      const bandRoll = Math.random();
      const z = bandRoll < 0.35 ? 0.4 : bandRoll < 0.75 ? 0.75 : 1.0;
      const radius =
        z === 0.4
          ? 1.2 + Math.random() * 0.8
          : z === 0.75
            ? 2.0 + Math.random() * 1.5
            : 3.4 + Math.random() * 1.6;
      const opacity = z === 0.4 ? 0.25 : z === 0.75 ? 0.48 : 0.65;
      const speedY =
        z === 0.4
          ? 14 + Math.random() * 8
          : z === 0.75
            ? 24 + Math.random() * 14
            : 40 + Math.random() * 15;

      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -12,
        z,
        radius,
        opacity: kind === "tinsel" ? Math.min(0.85, opacity + 0.18) : opacity,
        speedY,
        swayAmp: z === 0.75 ? 12 : z === 1.0 ? 8 : 4,
        swaySpeed: 0.7 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        kind,
        color: Math.random() > 0.45 ? "#f2d675" : "#c9a227",
      };
    };

    const rebuildParticles = () => {
      isMobile = width < 1024;
      const snowCount = isMobile ? 20 : 45;
      const tinselCount = isMobile ? 4 : 10;
      const list: SnowParticle[] = [];
      for (let i = 0; i < snowCount; i++) list.push(createSnowParticle(true, "snow"));
      for (let i = 0; i < tinselCount; i++) list.push(createSnowParticle(true, "tinsel"));
      snowParticles = list;
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildParticles();
    };

    const renderStaticFrame = () => {
      ctx.clearRect(0, 0, width, height);
      if (!enabledRef.current) return;
      for (const p of snowParticles) {
        ctx.save();
        ctx.globalAlpha = p.opacity * 0.8;
        if (p.kind === "tinsel") {
          ctx.translate(p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -3);
          ctx.lineTo(1.5, 0);
          ctx.lineTo(0, 3);
          ctx.lineTo(-1.5, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = "#f7f0e1";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    const onConfetti = (ev: Event) => {
      if (reducedMotion) return;
      const custom = ev as CustomEvent<{ x?: number; y?: number }>;
      const ox = custom.detail?.x ?? width * 0.5;
      const oy = custom.detail?.y ?? height * 0.72;
      const burstCount = 65;

      for (let i = 0; i < burstCount; i++) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.15;
        const speed = 220 + Math.random() * 440;
        confettiParticles.push({
          x: ox + (Math.random() - 0.5) * 32,
          y: oy + (Math.random() - 0.5) * 16,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          width: 4 + Math.random() * 5,
          height: 6 + Math.random() * 6,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 11,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          life: 0,
          maxLife: 1.35 + Math.random() * 0.5,
          shape: i % 3 === 0 ? "diamond" : "rect",
        });
      }
      if (!rafId && !document.hidden) {
        lastTick = performance.now();
        rafId = window.requestAnimationFrame(loop);
      }
    };

    resize();

    let rafId = 0;
    let lastTick = performance.now();
    let elapsedTotal = 0;

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;

      const frameInterval = isMobile ? 33 : 16;
      const deltaMs = now - lastTick;
      if (deltaMs < frameInterval) {
        rafId = window.requestAnimationFrame(loop);
        return;
      }

      const dt = Math.min(deltaMs / 1000, 0.05);
      lastTick = now;
      elapsedTotal += dt;

      ctx.clearRect(0, 0, width, height);

      if (enabledRef.current && !reducedMotion) {
        for (const p of snowParticles) {
          p.y += p.speedY * dt;
          const swayX = Math.sin(elapsedTotal * p.swaySpeed + p.phase) * p.swayAmp;
          const drawX = p.x + swayX;

          if (p.y > height + 14) {
            p.y = -10;
            p.x = Math.random() * width;
          }

          ctx.save();
          ctx.globalAlpha = p.opacity;

          if (p.kind === "tinsel") {
            const tumble = Math.cos(elapsedTotal * 3.2 + p.phase);
            ctx.translate(drawX, p.y);
            ctx.scale(Math.max(0.18, Math.abs(tumble)), 1);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.moveTo(0, -3.5);
            ctx.lineTo(1.8, 0);
            ctx.lineTo(0, 3.5);
            ctx.lineTo(-1.8, 0);
            ctx.closePath();
            ctx.fill();
          } else if (p.z === 1.0) {
            const grad = ctx.createRadialGradient(drawX, p.y, 0.2, drawX, p.y, p.radius);
            grad.addColorStop(0, "rgba(247, 240, 225, 0.95)");
            grad.addColorStop(1, "rgba(247, 240, 225, 0)");
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(drawX, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = "#f7f0e1";
            ctx.beginPath();
            ctx.arc(drawX, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      } else if (enabledRef.current && reducedMotion) {
        renderStaticFrame();
      }

      if (confettiParticles.length > 0) {
        const nextConfetti: ConfettiParticle[] = [];
        for (const c of confettiParticles) {
          c.life += dt;
          if (c.life >= c.maxLife) continue;
          c.vy += 680 * dt; // gravity
          c.vx *= 0.985; // air drag
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rotation += c.vRot * dt;

          const alpha = Math.max(0, 1 - c.life / c.maxLife);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rotation);
          ctx.scale(Math.cos(c.life * 10), 1);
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
      }

      if ((enabledRef.current && !reducedMotion) || confettiParticles.length > 0) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const startOrStatic = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (!enabledRef.current) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      if (reducedMotion) {
        renderStaticFrame();
        return;
      }
      if (!document.hidden) {
        lastTick = performance.now();
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startOrStatic();
      }
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startOrStatic();
    };

    startOrStatic();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("jankies:confetti", onConfetti);
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("jankies:confetti", onConfetti);
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
    };
  }, [enabled]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 15,
        pointerEvents: "none",
      }}
    />
  );
}
