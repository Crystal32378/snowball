import React, { useEffect, useRef, useState } from 'react';
import cabinDarkUrl from '../assets/media/cabin_dark.jpg';
import cabinLitUrl from '../assets/media/cabin_lit.jpg';
import cabinDoorOpenUrl from '../assets/media/cabin_door_open.jpg';
import cabinLightsVideoUrl from '../assets/media/cabin_lights_on.mp4';
import cabinDoorOpenVideoUrl from '../assets/media/cabin_door_open.mp4';
import {
  CardStage,
  CHORUS_START_SEC,
  DOOR_OPEN_START_SEC,
  DOOR_VIDEO_DURATION_SEC,
  getAirborneSnowOpacity,
  getSceneLayerState,
  getSettlingFactor,
  getSnowPhase,
  OMNI_VIDEO_DURATION_SEC,
  TOTAL_DURATION_SEC,
} from '../utils/snowGlobeTimeline';
import {
  injectDragImpulse,
  SnowSystemState,
  stepSnowSystem,
} from '../utils/snowPhysics';

interface SnowGlobeStageProps {
  elapsedSec: number;
  hasStarted: boolean;
  stage: CardStage;
  snowSystemRef: React.MutableRefObject<SnowSystemState>;
  onFirstStir: () => void;
  onUserStir: () => void;
}

/**
 * Draws a snowflake that smoothly morphs into a 4-point storybook star (morph 0..1)
 * with an optional soft golden-ivory glimmer halo (glow 0..1).
 */
function drawSnowOrStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseRadius: number,
  morph: number,
  glow: number,
  alpha: number,
  warmTint: number,
  rotation: number,
  starScale = 0.68
) {
  const red = Math.round(252 + warmTint * 3);
  const green = Math.round(248 - morph * 8 - warmTint * 5);
  const blue = Math.round(244 - morph * 70 - glow * 40);

  if (morph <= 0.14) {
    // Soft round snow mote / bokeh dot
    if (baseRadius > 2.2) {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, baseRadius * 1.7);
      grad.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${alpha})`);
      grad.addColorStop(0.55, `rgba(${red}, ${green}, ${blue}, ${alpha * 0.44})`);
      grad.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, baseRadius * 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.95, baseRadius), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Smoothly interpolate from round dot into a dainty, small 4-point storybook star fragment
  const outerR = Math.max(1.35, baseRadius * (0.94 + morph * 0.18 + glow * 0.14) * starScale);
  const ctrlR = outerR * (0.52 - morph * 0.42); // Pulls inward into crisp curved star points

  // Soft delicate starlight glimmer halo scaled proportionally to the small star
  if (glow > 0.04 || morph > 0.35) {
    const haloIntensity = Math.min(1, glow * 0.8 + morph * 0.18);
    const haloR = outerR * (1.75 + glow * 1.25);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, haloR);
    grad.addColorStop(0, `rgba(255, 246, 206, ${alpha * haloIntensity * 0.85})`);
    grad.addColorStop(0.45, `rgba(255, 224, 144, ${alpha * haloIntensity * 0.32})`);
    grad.addColorStop(1, 'rgba(255, 224, 144, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(outerR, 0);
  ctx.quadraticCurveTo(ctrlR, ctrlR, 0, outerR);
  ctx.quadraticCurveTo(-ctrlR, ctrlR, -outerR, 0);
  ctx.quadraticCurveTo(-ctrlR, -ctrlR, 0, -outerR);
  ctx.quadraticCurveTo(ctrlR, -ctrlR, outerR, 0);
  ctx.closePath();

  const starAlpha = Math.min(1, alpha * (0.86 + glow * 0.35));
  ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${starAlpha})`;
  ctx.fill();
  ctx.restore();
}

export const SnowGlobeStage: React.FC<SnowGlobeStageProps> = ({
  elapsedSec,
  hasStarted,
  stage,
  snowSystemRef,
  onFirstStir,
  onUserStir,
}) => {
  const globeRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightsVideoRef = useRef<HTMLVideoElement>(null);
  const doorVideoRef = useRef<HTMLVideoElement>(null);

  const elapsedRef = useRef(elapsedSec);
  const hasStartedRef = useRef(hasStarted);
  const stageRef = useRef(stage);
  elapsedRef.current = elapsedSec;
  hasStartedRef.current = hasStarted;
  stageRef.current = stage;

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
    accumulatedPx: number;
  }>({
    active: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    accumulatedPx: 0,
  });

  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
  const [glareShift, setGlareShift] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const layerState = getSceneLayerState(elapsedSec, hasStarted);
  const snowPhase = getSnowPhase(elapsedSec, hasStarted);
  const isWarmLit = elapsedSec >= CHORUS_START_SEC + 1.5 && hasStarted;

  // Sync chorus lights-on Omni video [13.2s .. 18.2s]
  useEffect(() => {
    const video = lightsVideoRef.current;
    if (!video) return;

    if (!hasStarted || elapsedSec < CHORUS_START_SEC) {
      if (!video.paused) video.pause();
      if (Math.abs(video.currentTime) > 0.05) {
        try {
          video.currentTime = 0;
        } catch {
          // Ignore seek before metadata loads
        }
      }
      return;
    }

    const videoOffset = Math.max(
      0,
      Math.min(OMNI_VIDEO_DURATION_SEC - 0.02, elapsedSec - CHORUS_START_SEC)
    );

    if (elapsedSec < CHORUS_START_SEC + OMNI_VIDEO_DURATION_SEC) {
      if (Math.abs(video.currentTime - videoOffset) > 0.35) {
        try {
          video.currentTime = videoOffset;
        } catch {
          // Ignore
        }
      }
      if (video.paused && stage !== 'ended') {
        video.play().catch(() => {});
      }
    } else if (!video.paused) {
      video.pause();
    }
  }, [elapsedSec, hasStarted, stage]);

  // Sync last-5-seconds door-opening Omni video [40.0s .. 45.0s]
  useEffect(() => {
    const video = doorVideoRef.current;
    if (!video) return;

    if (!hasStarted || elapsedSec < DOOR_OPEN_START_SEC) {
      if (!video.paused) video.pause();
      if (Math.abs(video.currentTime) > 0.05) {
        try {
          video.currentTime = 0;
        } catch {
          // Ignore
        }
      }
      return;
    }

    const videoOffset = Math.max(
      0,
      Math.min(DOOR_VIDEO_DURATION_SEC - 0.02, elapsedSec - DOOR_OPEN_START_SEC)
    );

    if (elapsedSec < TOTAL_DURATION_SEC - 0.05) {
      if (Math.abs(video.currentTime - videoOffset) > 0.35) {
        try {
          video.currentTime = videoOffset;
        } catch {
          // Ignore
        }
      }
      if (video.paused && stage !== 'ended') {
        video.play().catch(() => {});
      }
    } else if (!video.paused) {
      video.pause();
    }
  }, [elapsedSec, hasStarted, stage]);

  // Programmatic rising-snow-to-starlight canvas loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const canvas = canvasRef.current;
      const globe = globeRef.current;
      if (canvas && globe) {
        const rect = globe.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(1, Math.round(rect.width * dpr));
        const targetH = Math.max(1, Math.round(rect.height * dpr));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const started = hasStartedRef.current;
          const t = elapsedRef.current;
          const isPlaying = started && stageRef.current !== 'ended';
          const settling = getSettlingFactor(t, started);
          const phase = getSnowPhase(t, started);
          const airborneOpacity = getAirborneSnowOpacity(t, started);
          // Smaller, finer star fragments during the initial 2-5s fall and sky-star descent
          const starScale = started && t < 6.5 ? 0.48 : 0.66;

          stepSnowSystem(snowSystemRef.current, dt, settling, isPlaying, phase);

          const w = canvas.width;
          const h = canvas.height;
          const cx = w * 0.5;
          const cy = h * 0.5;
          const rad = Math.min(w, h) * 0.5;

          ctx.clearRect(0, 0, w, h);

          const warmAmount =
            started && t >= CHORUS_START_SEC
              ? Math.min(1, (t - CHORUS_START_SEC) / 3.5)
              : 0;

          const particles = snowSystemRef.current.particles;
          const simTime = snowSystemRef.current.simTime;

          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            if (!p.settled && airborneOpacity <= 0.01) continue;

            const px = cx + p.x * rad;
            const py = cy + p.y * rad;
            const r = p.radius * dpr * (w / 460);

            const distToCabinGlow = Math.hypot(p.x - 0.0, p.y - 0.16);
            const localWarm = warmAmount * Math.max(0, 1 - distToCabinGlow / 0.62);
            const fadeAlpha = p.settled
              ? p.alpha * 0.62
              : p.alpha * airborneOpacity;
            const rot = p.phase * 0.35 + Math.sin(simTime * 0.8 + p.phase) * 0.18;

            drawSnowOrStar(
              ctx,
              px,
              py,
              r,
              p.starMorph,
              p.starGlow,
              fadeAlpha,
              localWarm,
              rot,
              starScale
            );
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [snowSystemRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const globe = globeRef.current;
    if (!globe) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      accumulatedPx: 0,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const globe = globeRef.current;
    if (!globe) return;
    const rect = globe.getBoundingClientRect();
    const radius = Math.max(1, rect.width * 0.5);
    const normPx = (e.clientX - (rect.left + radius)) / radius;
    const normPy = (e.clientY - (rect.top + radius)) / radius;

    setGlareShift({
      x: Math.max(-10, Math.min(10, normPx * 7)),
      y: Math.max(-10, Math.min(10, normPy * 7)),
    });

    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) {
      return;
    }

    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    const stepDist = Math.hypot(dx, dy);
    dragRef.current.accumulatedPx += stepDist;

    injectDragImpulse(
      snowSystemRef.current,
      dx / radius,
      dy / radius,
      Math.max(-1, Math.min(1, normPx)),
      Math.max(-1, Math.min(1, normPy))
    );

    setTilt({
      rx: Math.max(-3.5, Math.min(3.5, -normPy * 3.0)),
      ry: Math.max(-3.5, Math.min(3.5, normPx * 3.0)),
    });

    if (!hasStartedRef.current && dragRef.current.accumulatedPx >= 10) {
      onFirstStir();
    } else if (hasStartedRef.current && stepDist > 1.5) {
      onUserStir();
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId === e.pointerId) {
      dragRef.current.active = false;
      dragRef.current.pointerId = null;
      setIsDragging(false);
      setTilt({ rx: 0, ry: 0 });
    }
  };

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Storybook dreamy golden & pine-emerald halo behind sphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[54%] rounded-full blur-3xl transition-all duration-[1800ms]"
        style={{
          width: 'min(82vw, 560px)',
          height: 'min(82vw, 560px)',
          background: isWarmLit
            ? 'radial-gradient(circle, rgba(247,196,92,0.28) 0%, rgba(168,38,48,0.14) 42%, rgba(22,84,56,0.12) 64%, transparent 78%)'
            : 'radial-gradient(circle, rgba(212,174,104,0.15) 0%, rgba(22,88,62,0.16) 46%, transparent 76%)',
        }}
      />

      {/* Tiltable physical storybook snow globe */}
      <div
        className="relative flex flex-col items-center transition-transform duration-300 ease-out"
        style={{
          transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
        }}
      >
        {/* Crystal Clear Glass Sphere */}
        <div
          ref={globeRef}
          data-testid="snow-globe-sphere"
          data-snow-phase={snowPhase}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current.active) {
              setGlareShift({ x: 0, y: 0 });
            }
          }}
          role="application"
          aria-label="拖動雪花球面即可攪動雪花並播放音樂"
          className={`relative aspect-square rounded-full overflow-hidden touch-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{
            width: 'clamp(285px, min(62vh, 84vw), 490px)',
            boxShadow: isWarmLit
              ? '0 32px 72px -14px rgba(0,0,0,0.86), 0 0 50px -10px rgba(246,196,94,0.28), inset 0 1px 10px rgba(255,255,255,0.42), inset 0 -4px 18px rgba(220,242,255,0.18)'
              : '0 32px 72px -14px rgba(0,0,0,0.88), 0 0 38px -12px rgba(205,232,245,0.20), inset 0 1px 10px rgba(255,255,255,0.40), inset 0 -4px 18px rgba(210,235,248,0.18)',
          }}
        >
          {/* Layer 1A: Storybook Dark European Cottage */}
          <img
            src={cabinDarkUrl}
            alt="夜晚尚未點燈的歐洲木造小屋"
            draggable={false}
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
            style={{
              opacity: layerState.showDarkBase ? 1 : 0,
              transition: 'opacity 320ms ease',
            }}
          />

          {/* Layer 1B: Gemini Omni Lights-On Transition Video (muted, chorus 13.2s..18.2s) */}
          <video
            ref={lightsVideoRef}
            data-testid="lights-video"
            src={cabinLightsVideoUrl}
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
            style={{
              opacity: layerState.lightsVideoOpacity,
            }}
          />

          {/* Layer 1C: Lit Storybook European Cottage */}
          <img
            src={cabinLitUrl}
            alt="窗燈亮起溫暖光芒的歐洲木造小屋"
            draggable={false}
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
            style={{
              opacity: layerState.litOpacity,
            }}
          />

          {/* Layer 1D: Gemini Omni Door-Opening Video (muted, last 5s 40.0s..45.0s) */}
          <video
            ref={doorVideoRef}
            data-testid="door-video"
            src={cabinDoorOpenVideoUrl}
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
            style={{
              opacity: layerState.doorVideoOpacity,
            }}
          />

          {/* Layer 1E: Open-Door Storybook Cottage Hold (at 45s / ended) */}
          <img
            src={cabinDoorOpenUrl}
            alt="大門敞開透出溫暖火光的小屋"
            draggable={false}
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none"
            style={{
              opacity: layerState.doorOpenOpacity,
            }}
          />

          {/* Crystal-clear optical glass rim depth (light refraction instead of dark muddying) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, transparent 66%, rgba(210, 236, 248, 0.05) 86%, rgba(245, 252, 255, 0.16) 96%, rgba(255, 255, 255, 0.34) 100%)',
            }}
          />

          {/* Layer 2: Programmatic Rising Snow -> Starlight Canvas */}
          <canvas
            ref={canvasRef}
            data-testid="snow-canvas"
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          {/* Layer 3: Transparent Crystal Glass Dome Reflections & Optical Fresnel Rim */}
          <svg
            viewBox="0 0 400 400"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <radialGradient id="domeFresnel" cx="50%" cy="50%" r="50%">
                <stop offset="78%" stopColor="rgba(255,255,255,0)" />
                <stop offset="92%" stopColor="rgba(232,248,255,0.08)" />
                <stop offset="97.2%" stopColor="rgba(255,255,255,0.28)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0.62)" />
              </radialGradient>
              <linearGradient id="windowSpecular" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.52)" />
                <stop offset="48%" stopColor="rgba(244,251,255,0.16)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>
              <linearGradient id="bottomCaustic" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop
                  offset="100%"
                  stopColor={isWarmLit ? 'rgba(255,226,160,0.34)' : 'rgba(236,248,255,0.28)'}
                />
              </linearGradient>
            </defs>

            <circle cx="200" cy="200" r="199" fill="url(#domeFresnel)" />
            {/* Crisp outer crystal glass rim */}
            <circle
              cx="200"
              cy="200"
              r="198.2"
              fill="none"
              stroke="rgba(255,255,255,0.54)"
              strokeWidth="1.6"
            />
            {/* Secondary inner glass wall thickness line */}
            <circle
              cx="200"
              cy="200"
              r="192.5"
              fill="none"
              stroke="rgba(220,244,255,0.22)"
              strokeWidth="1.1"
            />

            <g
              style={{
                transform: `translate(${glareShift.x}px, ${glareShift.y}px)`,
                transition: 'transform 160ms ease-out',
              }}
            >
              {/* Primary crisp studio window arc highlight */}
              <path
                d="M 58 156 C 76 80, 134 44, 202 38 C 156 54, 100 94, 76 168 C 66 169, 58 163, 58 156 Z"
                fill="url(#windowSpecular)"
                opacity="0.72"
              />
              {/* Sharp pinpoint glass catchlight */}
              <ellipse
                cx="98"
                cy="98"
                rx="13"
                ry="5.2"
                transform="rotate(-42 98 98)"
                fill="rgba(255,255,255,0.48)"
              />
              <circle cx="122" cy="76" r="2.6" fill="rgba(255,255,255,0.58)" />
            </g>

            {/* Right rim cool crystal bounce reflection */}
            <path
              d="M 338 106 C 368 156, 372 216, 348 276"
              fill="none"
              stroke="rgba(235,248,255,0.30)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Thick lower glass bowl lens refraction */}
            <path
              d="M 74 324 Q 200 394 326 324 Q 200 374 74 324 Z"
              fill="url(#bottomCaustic)"
            />
          </svg>
        </div>

        {/* Storybook Metallic Gold + Glossy Crimson Enamel + Deep Emerald Pedestal */}
        <div
          aria-hidden="true"
          className="relative -mt-4 flex flex-col items-center"
          style={{ width: 'clamp(235px, min(51vh, 70vw), 406px)' }}
        >
          {/* Tier 1: Machined Metallic Gold Collar Bezel */}
          <div
            className="relative z-20 h-4 w-[80%] overflow-hidden rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #3c2505 0%, #9b6f1e 14%, #e2b857 29%, #fff6ca 44%, #d6a744 58%, #fff1b3 71%, #996d1c 86%, #341f04 100%)',
              boxShadow:
                '0 4px 12px rgba(0,0,0,0.68), inset 0 1.5px 1px rgba(255,252,232,0.92), inset 0 -2px 3px rgba(62,36,4,0.85)',
              borderTop: '1px solid rgba(255, 248, 212, 0.72)',
              borderBottom: '1px solid rgba(72, 42, 6, 0.85)',
            }}
          >
            {/* Horizontal anisotropic metallic sheen */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255,252,232,0.48) 0%, rgba(255,255,255,0) 46%, rgba(34,18,2,0.36) 100%)',
              }}
            />
          </div>

          {/* Tier 2: Glossy Vitrified Crimson Enamel Body */}
          <div
            className="relative z-10 -mt-1 flex w-[90%] flex-col items-center justify-center overflow-hidden rounded-t-[18px] rounded-b-[5px] px-4 py-2.5"
            style={{
              background:
                'linear-gradient(90deg, #270205 0%, #7d0912 18%, #bd1321 38%, #dc1f2f 50%, #a8101c 66%, #6a0710 84%, #220204 100%)',
              boxShadow:
                '0 14px 26px -6px rgba(0,0,0,0.84), inset 0 1.5px 2px rgba(255,216,220,0.45), inset 0 -3px 6px rgba(28,2,4,0.82)',
              borderTop: '1px solid rgba(255, 198, 204, 0.38)',
            }}
          >
            {/* High-gloss kiln-fired enamel clearcoat sheen & studio reflection */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(255,232,235,0.42) 0%, rgba(255,255,255,0.14) 24%, rgba(255,255,255,0) 48%, rgba(20,0,3,0.42) 100%)',
              }}
            />
            <div
              className="pointer-events-none absolute top-[3px] left-[8%] right-[8%] h-[2px] rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,236,238,0.68) 32%, rgba(255,255,255,0.82) 50%, rgba(255,236,238,0.58) 68%, transparent 100%)',
              }}
            />

            {/* Brushed Metallic Gold Plaque */}
            <div
              className="relative z-10 flex items-center justify-center rounded-[4px] px-5 py-1"
              style={{
                background:
                  'linear-gradient(115deg, #694810 0%, #c89a3b 24%, #fff3bd 48%, #d1a343 72%, #68460f 100%)',
                boxShadow:
                  '0 2px 6px rgba(0,0,0,0.75), inset 0 1px 0 rgba(255,252,230,0.92), inset 0 -1px 1px rgba(68,42,6,0.78)',
                border: '1px solid rgba(255, 240, 178, 0.55)',
              }}
            >
              <svg width="86" height="16" viewBox="0 0 86 16" fill="none">
                <path
                  d="M4 8 H28 M58 8 H82"
                  stroke="#3b2204"
                  strokeWidth="1"
                  strokeLinecap="round"
                  opacity="0.78"
                />
                <circle cx="34" cy="8" r="1.9" fill="#8d0e18" />
                <circle cx="52" cy="8" r="1.9" fill="#8d0e18" />
                <path
                  d="M43 2 L44.6 6.4 L49 8 L44.6 9.6 L43 14 L41.4 9.6 L37 8 L41.4 6.4 Z"
                  fill="#2b1703"
                />
              </svg>
            </div>
          </div>

          {/* Crisp Metallic Gold Fillet Trim Ring separating Enamel Red & Emerald Green */}
          <div
            className="relative z-20 -mt-[1px] h-[5px] w-[93%] rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #422906 0%, #b7882f 18%, #fff2b8 47%, #c79839 74%, #3c2405 100%)',
              boxShadow:
                '0 2px 5px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,250,224,0.88)',
            }}
          />

          {/* Tier 3: Deep Forest-Emerald Lacquer Plinth */}
          <div
            className="relative -mt-[1px] h-3.5 w-[98%] overflow-hidden rounded-t-[4px] rounded-b-[14px]"
            style={{
              background:
                'linear-gradient(90deg, #061b12 0%, #124530 24%, #1e6246 50%, #103a28 76%, #05160e 100%)',
              boxShadow:
                '0 18px 34px -6px rgba(0,0,0,0.92), inset 0 1.5px 2px rgba(215,250,226,0.28), inset 0 -3px 6px rgba(0,0,0,0.75)',
            }}
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(220,255,232,0.22) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0.45) 100%)',
              }}
            />
          </div>

          <div
            className="-mt-1 h-4 w-[106%] rounded-full blur-md"
            style={{
              background: 'radial-gradient(ellipse, rgba(0,0,0,0.88) 0%, transparent 72%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
