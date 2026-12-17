import type { SnowPhase } from './snowGlobeTimeline';

export interface SnowParticle {
  /** Normalized coordinates inside unit circle: x in [-1, 1], y in [-1, 1] (top = -1, bottom = +1) */
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Depth layer 0..1 */
  depth: number;
  alpha: number;
  /** Individual flutter phase */
  phase: number;
  /** Rest floor y position when settled on the snow mound */
  restY: number;
  settled: boolean;
  /** 0 = snow dot, 1 = 4-point star fragment */
  starMorph: number;
  /** 0..1 progress of single soft brightness glimmer when peaking / spawning as star */
  glowProgress: number;
  /** 0..1 instantaneous star glimmer intensity */
  starGlow: number;
  /** Individual upward lift momentum so dots rise bottom-to-top before descending */
  liftCharge: number;
}

export interface SnowSystemState {
  particles: SnowParticle[];
  updraftEnergy: number;
  dragEnergy: number;
  simTime: number;
  lastPhase: SnowPhase;
}

/** Deterministic PRNG (Mulberry32) */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSnowFloorY(normX: number): number {
  const clampedX = Math.max(-0.92, Math.min(0.92, normX));
  const moundCurve = 0.80 - 0.06 * Math.cos(clampedX * Math.PI * 0.75);
  const maxCircleY = Math.sqrt(Math.max(0.02, 0.94 * 0.94 - clampedX * clampedX));
  return Math.min(moundCurve, maxCircleY - 0.03);
}

export function createSnowSystem(count = 240, seed = 20261225): SnowSystemState {
  const rand = createRng(seed);
  const particles: SnowParticle[] = [];

  for (let i = 0; i < count; i++) {
    const angleSpread = (rand() - 0.5) * 1.68;
    const x = Math.max(-0.84, Math.min(0.84, angleSpread));
    const floorY = getSnowFloorY(x);
    const restY = Math.min(0.91, floorY + (rand() - 0.25) * 0.06);
    const depth = rand();

    particles.push({
      x,
      y: restY,
      vx: 0,
      vy: 0,
      radius: 1.05 + depth * 1.85,
      depth,
      alpha: 0.55 + depth * 0.42,
      phase: rand() * Math.PI * 2,
      restY,
      settled: true,
      starMorph: 0,
      glowProgress: 0,
      starGlow: 0,
      liftCharge: 0,
    });
  }

  return {
    particles,
    updraftEnergy: 0,
    dragEnergy: 0,
    simTime: 0,
    lastPhase: 'idle',
  };
}

export function resetSnowToRest(state: SnowSystemState): void {
  state.updraftEnergy = 0;
  state.dragEnergy = 0;
  state.lastPhase = 'idle';
  for (const p of state.particles) {
    p.vx = 0;
    p.vy = 0;
    p.y = p.restY;
    p.settled = true;
    p.starMorph = 0;
    p.glowProgress = 0;
    p.starGlow = 0;
    p.liftCharge = 0;
  }
}

/**
 * Spawns a particle as a tiny shimmering star fragment in the upper sky,
 * ready to fall gently downward and transform into a snowflake mid-air.
 */
function spawnInUpperSkyAsStar(p: SnowParticle, simTime: number): void {
  const spread = Math.sin(p.phase * 4.3 + simTime * 0.7) * 0.76;
  const maxX = 0.78;
  p.x = Math.max(-maxX, Math.min(maxX, spread));
  const maxTopY = -Math.sqrt(Math.max(0.05, 0.88 * 0.88 - p.x * p.x));
  const band = 0.5 + 0.5 * Math.cos(p.phase * 3.1 + simTime);
  p.y = maxTopY * (0.48 + band * 0.46); // Upper sky dome [-0.84 .. -0.35]
  p.vx = Math.sin(p.phase * 2.1) * 0.05;
  p.vy = 0.10 + p.depth * 0.10;
  p.liftCharge = 0;
  p.settled = false;
  p.starMorph = 1.0;
  p.glowProgress = 0.15;
  p.starGlow = Math.sin(p.glowProgress * Math.PI);
}

/**
 * Dragging injects bottom-up rising impulse (during bottom-up or sky-star-snow phases).
 */
export function injectDragImpulse(
  state: SnowSystemState,
  normDx: number,
  normDy: number,
  normPx: number,
  normPy: number
): void {
  const speed = Math.hypot(normDx, normDy);
  if (speed < 0.001) return;

  const clampedSpeed = Math.min(0.28, speed);
  state.dragEnergy += clampedSpeed;

  // Keep view clear during the 3-window lighting sequence
  if (state.lastPhase === 'clear-for-lights') return;

  state.updraftEnergy = Math.min(1.45, state.updraftEnergy + clampedSpeed * 4.5);

  for (const p of state.particles) {
    const dist = Math.hypot(p.x - normPx, p.y - normPy);
    const proximity = Math.exp(-dist * dist * 2.0);
    const depthScale = 0.7 + p.depth * 0.5;

    const gentleDrift =
      normDx * (0.45 + proximity * 1.15) + Math.sin(p.phase * 2.3 + state.simTime) * 0.08;
    const upwardImpulse =
      -(0.32 + clampedSpeed * (1.8 + proximity * 2.4)) * depthScale +
      Math.min(0, normDy * 0.35);

    if (p.settled && (proximity > 0.05 || clampedSpeed > 0.01)) {
      p.settled = false;
      p.liftCharge = Math.min(1.2, 0.55 + proximity * 0.5 + clampedSpeed * 1.8);
      p.vy = upwardImpulse - 0.38 * (0.6 + p.depth * 0.6);
      p.vx = gentleDrift;
    } else if (!p.settled) {
      p.vx += gentleDrift * 0.45;
      p.vy += upwardImpulse * 0.42;
      p.liftCharge = Math.min(1.25, p.liftCharge + clampedSpeed * 1.4);
    }
  }
}

/**
 * Tap-alternative shake impulse: launches bottom-up rising motes.
 */
export function injectShakeBurst(state: SnowSystemState, strength = 1.0): void {
  if (state.lastPhase === 'clear-for-lights') return;
  const s = Math.max(0.35, Math.min(1.5, strength));
  state.updraftEnergy = Math.min(1.5, state.updraftEnergy + 1.15 * s);
  state.dragEnergy += 0.35 * s;

  for (const p of state.particles) {
    p.settled = false;
    const stagger = 0.45 + 0.55 * ((Math.sin(p.phase * 5.7) + 1) * 0.5);
    const depthFactor = 0.75 + p.depth * 0.45;
    p.liftCharge = Math.min(1.3, (0.65 + 0.5 * stagger) * s);
    p.vy -= (0.68 + 0.52 * stagger) * s * depthFactor;
    p.vx += (Math.sin(p.phase * 3.1) * 0.18 - p.x * 0.08) * s;
  }
}

/**
 * Advance snow simulation across the four choreography phases:
 * - 'bottom-up' (0..12s): motes fly up from bottom, morph to stars at top, glimmer, fall back as snowflakes
 * - 'clear-for-lights' (12..18.2s): airborne snow clears calmly so the 3 cabin windows light up unobscured
 * - 'sky-star-snow' (18.2..39.2s): tiny star fragments emerge in the sky and descend, morphing into snowflakes
 * - 'settling' (39.2..45s): snow drifts down to rest on the ground
 */
export function stepSnowSystem(
  state: SnowSystemState,
  dt: number,
  settlingFactor: number,
  isPlaying: boolean,
  phase: SnowPhase = 'bottom-up'
): void {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  if (safeDt === 0) return;

  state.simTime += safeDt;

  // On entering 'sky-star-snow' right after lights finish turning on, seed upper sky star fragments!
  if (phase === 'sky-star-snow' && state.lastPhase !== 'sky-star-snow') {
    state.updraftEnergy = 0.2;
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      // Stagger initial release: ~45% appear immediately in the sky as tiny stars, rest follow smoothly
      if (i % 2 === 0) {
        spawnInUpperSkyAsStar(p, state.simTime + i * 0.13);
      } else {
        p.settled = true;
        p.y = p.restY;
        p.starMorph = 0;
        p.starGlow = 0;
      }
    }
  }

  // On entering 'clear-for-lights', drop updraft immediately so snow clears cleanly
  if (phase === 'clear-for-lights') {
    state.updraftEnergy = 0;
    for (const p of state.particles) {
      p.liftCharge = 0;
    }
  }

  state.lastPhase = phase;

  if (phase === 'bottom-up' && isPlaying && settlingFactor < 0.65) {
    state.updraftEnergy = Math.max(state.updraftEnergy, 0.30 * (1 - settlingFactor));
  }
  state.updraftEnergy *= Math.exp(-(0.48 + settlingFactor * 1.6) * safeDt);

  const gravity =
    phase === 'sky-star-snow'
      ? 0.17
      : phase === 'settling'
      ? 0.42 + settlingFactor * 0.45
      : 0.24 + settlingFactor * 0.28;
  const horizDrag = Math.exp(-(1.9 + settlingFactor * 1.1) * safeDt);
  const vertDrag =
    phase === 'settling'
      ? Math.exp(-(0.85 + settlingFactor * 0.45) * safeDt)
      : Math.exp(-(1.25 + settlingFactor * 0.9) * safeDt);

  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];

    if (p.settled) {
      if (phase === 'sky-star-snow' && isPlaying) {
        // Continuously release tiny star fragments from the starry sky above
        const spawnGate = Math.sin(state.simTime * 2.8 + p.phase * 9.0 + i * 0.3);
        if (spawnGate > 0.86) {
          spawnInUpperSkyAsStar(p, state.simTime);
        }
        continue;
      }
      if (phase === 'bottom-up' && state.updraftEnergy > 0.28 && settlingFactor < 0.75) {
        const releaseGate = Math.sin(state.simTime * 2.2 + p.phase * 7.0);
        if (releaseGate > 0.68 || state.updraftEnergy > 0.7) {
          p.settled = false;
          p.liftCharge = 0.65 + p.depth * 0.4;
          p.vy = -(0.52 + p.depth * 0.38) * Math.min(1.2, state.updraftEnergy + 0.35);
          p.vx = Math.sin(p.phase * 3.7) * 0.12;
          p.glowProgress = 0;
          p.starGlow = 0;
        }
      } else {
        p.starMorph = Math.max(0, p.starMorph - 3 * safeDt);
        p.starGlow = Math.max(0, p.starGlow - 3 * safeDt);
        continue;
      }
    }

    let liftForce = 0;
    if (phase !== 'clear-for-lights' && p.liftCharge > 0.01 && settlingFactor < 0.85) {
      const targetHeight = -0.68 - p.depth * 0.16;
      const heightRatio = Math.max(0, (p.y - targetHeight) / 1.4);
      liftForce = p.liftCharge * (0.48 + 0.75 * heightRatio) * (1 - settlingFactor);
      p.liftCharge *= Math.exp(-1.15 * safeDt);
      if (p.y < -0.58) {
        p.liftCharge *= Math.exp(-2.2 * safeDt);
      }
    }

    const flutterX =
      Math.sin(state.simTime * (1.5 + p.depth * 0.9) + p.phase) *
      (0.075 + state.updraftEnergy * 0.03) *
      (1 - settlingFactor * 0.75);

    p.vx += flutterX * safeDt;
    p.vy += (gravity - liftForce) * safeDt;

    p.vx *= horizDrag;
    p.vy *= vertDrag;

    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;

    const maxR = 0.925;
    const r = Math.hypot(p.x, p.y);
    if (r > maxR) {
      const nx = p.x / r;
      const ny = p.y / r;
      p.x = nx * maxR;
      p.y = ny * maxR;
      const dot = p.vx * nx + p.vy * ny;
      if (dot > 0) {
        p.vx -= 1.2 * dot * nx;
        p.vy -= 1.2 * dot * ny;
      }
    }

    // Star-to-snowflake morphing
    if (phase === 'sky-star-snow') {
      // High in the sky (y < -0.18) -> star fragment; mid/lower descent -> transforms smoothly into snowflake
      const targetStar = Math.max(0, Math.min(1, (-0.12 - p.y) / 0.34));
      p.starMorph += (targetStar - p.starMorph) * Math.min(1, 2.2 * safeDt);
      if (p.starMorph > 0.3 && p.glowProgress < 1) {
        p.glowProgress = Math.min(1, p.glowProgress + safeDt * 1.1);
      }
      p.starGlow = p.glowProgress > 0 && p.glowProgress < 1 ? Math.sin(p.glowProgress * Math.PI) : 0;
    } else {
      const upperProgress = Math.max(0, Math.min(1, (-0.22 - p.y) / 0.25));
      const morphRate = upperProgress > p.starMorph ? 2.4 : 2.1;
      p.starMorph += (upperProgress - p.starMorph) * Math.min(1, morphRate * safeDt);

      if (p.starMorph > 0.42 && p.glowProgress < 1) {
        p.glowProgress = Math.min(1, p.glowProgress + safeDt * 0.95);
        p.starGlow = Math.sin(p.glowProgress * Math.PI);
      } else if (p.y > -0.05 && p.vy > 0) {
        p.glowProgress = 0;
        p.starGlow = Math.max(0, p.starGlow - 2.5 * safeDt);
      } else {
        p.starGlow = p.glowProgress > 0 && p.glowProgress < 1 ? Math.sin(p.glowProgress * Math.PI) : 0;
      }
    }

    const floor = Math.min(p.restY, getSnowFloorY(p.x) + 0.04);
    if (p.y >= floor && p.vy >= 0) {
      p.y = floor;
      p.starMorph = 0;
      p.glowProgress = 0;
      p.starGlow = 0;

      if (phase === 'sky-star-snow' && isPlaying) {
        // Recycle smoothly by spawning fresh tiny star fragment in the upper sky
        if (Math.sin(state.simTime + p.phase * 5) > -0.2) {
          spawnInUpperSkyAsStar(p, state.simTime);
        } else {
          p.vx = 0;
          p.vy = 0;
          p.settled = true;
        }
      } else if (
        phase === 'clear-for-lights' ||
        settlingFactor > 0.45 ||
        !isPlaying ||
        state.updraftEnergy < 0.25
      ) {
        p.vx = 0;
        p.vy = 0;
        p.liftCharge = 0;
        p.settled = true;
      } else {
        p.liftCharge = 0.6 + p.depth * 0.45;
        p.vy = -(0.52 + state.updraftEnergy * 0.45) * (0.7 + p.depth * 0.45);
        p.vx = Math.sin(p.phase * 2.7 + state.simTime) * 0.12;
      }
    }
  }
}
