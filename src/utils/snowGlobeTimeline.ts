export const TOTAL_DURATION_SEC = 45;
export const SNOW_CLEAR_PREP_SEC = 12.0;
export const CHORUS_START_SEC = 13.2;
export const OMNI_VIDEO_DURATION_SEC = 5.0;
export const OMNI_VIDEO_END_SEC = CHORUS_START_SEC + OMNI_VIDEO_DURATION_SEC; // 18.2s
export const SETTLE_START_SEC = 39.2;
export const DOOR_OPEN_START_SEC = 40.0;
export const DOOR_VIDEO_DURATION_SEC = 5.0;

export type CardStage =
  | 'idle'
  | 'intro'
  | 'chorus-lights'
  | 'chorus-lit'
  | 'settling'
  | 'ended';

export type SnowPhase =
  | 'idle'
  | 'bottom-up'
  | 'clear-for-lights'
  | 'sky-star-snow'
  | 'settling';

export function clampElapsed(elapsedSec: number): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) return 0;
  if (elapsedSec > TOTAL_DURATION_SEC) return TOTAL_DURATION_SEC;
  return elapsedSec;
}

export function getCardStage(elapsedSec: number, hasStarted: boolean): CardStage {
  if (!hasStarted) return 'idle';
  const t = clampElapsed(elapsedSec);
  if (t >= TOTAL_DURATION_SEC - 0.05) return 'ended';
  if (t >= SETTLE_START_SEC) return 'settling';
  if (t >= OMNI_VIDEO_END_SEC) return 'chorus-lit';
  if (t >= CHORUS_START_SEC) return 'chorus-lights';
  return 'intro';
}

export function getSnowPhase(elapsedSec: number, hasStarted: boolean): SnowPhase {
  if (!hasStarted) return 'idle';
  const t = clampElapsed(elapsedSec);
  if (t >= SETTLE_START_SEC) return 'settling';
  if (t >= OMNI_VIDEO_END_SEC) return 'sky-star-snow';
  if (t >= SNOW_CLEAR_PREP_SEC) return 'clear-for-lights';
  return 'bottom-up';
}

/**
 * Returns 0..1 indicating how settled the snow should be (1 = completely calm/resting,
 * 0 = buoyant rising & drifting snow).
 */
export function getSettlingFactor(elapsedSec: number, hasStarted: boolean): number {
  if (!hasStarted) return 1;
  const t = clampElapsed(elapsedSec);
  if (t >= SNOW_CLEAR_PREP_SEC && t < OMNI_VIDEO_END_SEC) {
    // Gently clear airborne snow before and during the 3-window lighting sequence
    const clearProg = Math.min(1, (t - SNOW_CLEAR_PREP_SEC) / (CHORUS_START_SEC - SNOW_CLEAR_PREP_SEC));
    return clearProg;
  }
  if (t < SETTLE_START_SEC) return 0;
  const progress = (t - SETTLE_START_SEC) / (TOTAL_DURATION_SEC - SETTLE_START_SEC);
  const clamped = Math.max(0, Math.min(1, progress));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Returns 0..1 visibility opacity for airborne snow during the clear window-lighting window.
 * Keeps the 3 cabin windows completely unobstructed as lights turn on room by room.
 */
export function getAirborneSnowOpacity(elapsedSec: number, hasStarted: boolean): number {
  if (!hasStarted) return 1;
  const t = clampElapsed(elapsedSec);
  if (t >= SNOW_CLEAR_PREP_SEC && t < CHORUS_START_SEC) {
    return Math.max(0, 1 - (t - SNOW_CLEAR_PREP_SEC) / (CHORUS_START_SEC - SNOW_CLEAR_PREP_SEC));
  }
  if (t >= CHORUS_START_SEC && t < OMNI_VIDEO_END_SEC) {
    return 0;
  }
  if (t >= OMNI_VIDEO_END_SEC && t < OMNI_VIDEO_END_SEC + 0.5) {
    return (t - OMNI_VIDEO_END_SEC) / 0.5;
  }
  return 1;
}

/**
 * Computes visual layer opacities so:
 * dark cabin -> chorus lights-on Omni video -> lit cabin -> last-5s door-open Omni video -> open door image
 * crossfade seamlessly without flicker or hard cuts.
 */
export function getSceneLayerState(elapsedSec: number, hasStarted: boolean): {
  showDarkBase: boolean;
  lightsVideoOpacity: number;
  litOpacity: number;
  doorVideoOpacity: number;
  doorOpenOpacity: number;
} {
  if (!hasStarted) {
    return {
      showDarkBase: true,
      lightsVideoOpacity: 0,
      litOpacity: 0,
      doorVideoOpacity: 0,
      doorOpenOpacity: 0,
    };
  }

  const t = clampElapsed(elapsedSec);

  if (t < CHORUS_START_SEC) {
    return {
      showDarkBase: true,
      lightsVideoOpacity: 0,
      litOpacity: 0,
      doorVideoOpacity: 0,
      doorOpenOpacity: 0,
    };
  }

  if (t < OMNI_VIDEO_END_SEC) {
    const fadeIn = Math.min(1, (t - CHORUS_START_SEC) / 0.25);
    const fadeToLit =
      t > OMNI_VIDEO_END_SEC - 0.35
        ? Math.min(1, (t - (OMNI_VIDEO_END_SEC - 0.35)) / 0.35)
        : 0;
    return {
      showDarkBase: fadeIn < 1,
      lightsVideoOpacity: fadeIn,
      litOpacity: fadeToLit,
      doorVideoOpacity: 0,
      doorOpenOpacity: 0,
    };
  }

  if (t < DOOR_OPEN_START_SEC) {
    return {
      showDarkBase: false,
      lightsVideoOpacity: 0,
      litOpacity: 1,
      doorVideoOpacity: 0,
      doorOpenOpacity: 0,
    };
  }

  if (t < TOTAL_DURATION_SEC - 0.05) {
    const doorFadeIn = Math.min(1, (t - DOOR_OPEN_START_SEC) / 0.25);
    const fadeToOpen =
      t > TOTAL_DURATION_SEC - 0.35
        ? Math.min(1, (t - (TOTAL_DURATION_SEC - 0.35)) / 0.35)
        : 0;
    return {
      showDarkBase: false,
      lightsVideoOpacity: 0,
      litOpacity: doorFadeIn < 1 ? 1 : 0,
      doorVideoOpacity: doorFadeIn,
      doorOpenOpacity: fadeToOpen,
    };
  }

  return {
    showDarkBase: false,
    lightsVideoOpacity: 0,
    litOpacity: 0,
    doorVideoOpacity: 0,
    doorOpenOpacity: 1,
  };
}

export function formatTimeMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(clampElapsed(seconds)));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
