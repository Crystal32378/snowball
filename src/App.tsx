import { useCallback, useEffect, useRef, useState } from 'react';
import snowSongUrl from './assets/media/snow_song.mp3';
import { GlobeControls } from './components/GlobeControls';
import { SnowGlobeStage } from './components/SnowGlobeStage';
import {
  clampElapsed,
  getCardStage,
  OMNI_VIDEO_END_SEC,
  SETTLE_START_SEC,
  SNOW_CLEAR_PREP_SEC,
  TOTAL_DURATION_SEC,
} from './utils/snowGlobeTimeline';
import {
  createSnowSystem,
  injectShakeBurst,
  resetSnowToRest,
} from './utils/snowPhysics';

export default function App() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const snowSystemRef = useRef(createSnowSystem(290, 20261225));

  const [hasStarted, setHasStarted] = useState(false);
  const [playSessionId, setPlaySessionId] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  // Wall-clock anchor fallback when audio is muted or blocked by headless policy
  const clockRef = useRef<{
    running: boolean;
    startPerfMs: number;
    baseElapsed: number;
  }>({
    running: false,
    startPerfMs: 0,
    baseElapsed: 0,
  });

  const stage = getCardStage(elapsedSec, hasStarted);

  // Sync <body data-stage="..."> for clean inspection & accessibility
  useEffect(() => {
    document.body.dataset.stage = stage;
  }, [stage]);

  // Keep audio element mute state synchronized
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const startFromTime = useCallback(
    (seekSec: number, triggerBurst: boolean) => {
      const target = clampElapsed(seekSec);
      if (triggerBurst) {
        injectShakeBurst(snowSystemRef.current, 1.05);
      }

      setHasStarted(true);
      setPlaySessionId((id) => id + 1);
      setElapsedSec(target);

      clockRef.current = {
        running: target < TOTAL_DURATION_SEC,
        startPerfMs: performance.now(),
        baseElapsed: target,
      };

      const audio = audioRef.current;
      if (audio) {
        audio.muted = isMuted;
        try {
          audio.currentTime = target;
        } catch {
          // Ignore seek before metadata loaded
        }
        if (target < TOTAL_DURATION_SEC) {
          audio.play().catch(() => {
            // Audio playback might be blocked if not triggered by user gesture (e.g. ?autostart=1)
          });
        }
      }
    },
    [isMuted]
  );

  // Optional ?autostart=1 & ?t=<sec> support for instant stage preview & automated checks
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const tParam = Number(params.get('t'));
    if (autostart || (Number.isFinite(tParam) && params.has('t'))) {
      const seek = Number.isFinite(tParam) ? tParam : 0;
      const shouldBurst =
        seek < SNOW_CLEAR_PREP_SEC || (seek >= OMNI_VIDEO_END_SEC && seek < SETTLE_START_SEC);
      startFromTime(seek, shouldBurst);
    }
  }, [startFromTime]);

  // 60Hz timeline sync loop (prefers live audio.currentTime when actively playing, falls back smoothly to wall-clock)
  useEffect(() => {
    if (!hasStarted) return;

    let rafId = 0;
    const tick = (now: number) => {
      const audio = audioRef.current;
      let nextElapsed = clockRef.current.baseElapsed;

      if (audio && !audio.paused && Number.isFinite(audio.currentTime)) {
        nextElapsed = clampElapsed(audio.currentTime);
        // Keep wall-clock anchor aligned in case audio pauses/ends
        clockRef.current.baseElapsed = nextElapsed;
        clockRef.current.startPerfMs = now;
      } else if (clockRef.current.running) {
        const dt = (now - clockRef.current.startPerfMs) / 1000;
        nextElapsed = clampElapsed(clockRef.current.baseElapsed + dt);
      }

      if (nextElapsed >= TOTAL_DURATION_SEC) {
        clockRef.current.running = false;
        if (audio && !audio.paused) {
          audio.pause();
        }
        setElapsedSec(TOTAL_DURATION_SEC);
        return;
      }

      setElapsedSec(nextElapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasStarted, playSessionId]);

  const handleFirstStir = useCallback(() => {
    if (hasStarted) return;
    startFromTime(0, false);
  }, [hasStarted, startFromTime]);

  const handleUserStir = useCallback(() => {
    // If audio got blocked earlier (e.g. ?autostart=1), unlock playback on first user touch
    const audio = audioRef.current;
    if (audio && audio.paused && stage !== 'ended') {
      try {
        if (Math.abs(audio.currentTime - elapsedSec) > 0.4) {
          audio.currentTime = elapsedSec;
        }
      } catch {
        // Ignore
      }
      audio.play().catch(() => {});
    }
  }, [elapsedSec, stage]);

  const handleTapStir = useCallback(() => {
    if (!hasStarted) {
      startFromTime(0, true);
    } else {
      injectShakeBurst(snowSystemRef.current, 0.95);
      handleUserStir();
    }
  }, [hasStarted, startFromTime, handleUserStir]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.muted = next;
      }
      return next;
    });
  }, []);

  const handleReplay = useCallback(() => {
    resetSnowToRest(snowSystemRef.current);
    startFromTime(0, true);
  }, [startFromTime]);

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center gap-6 overflow-x-hidden bg-[#071611] px-4 py-6 sm:py-8">
      {/* Velvety storybook pine-emerald & warm candlelight vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #133629 0%, #091c15 56%, #040d09 100%)',
        }}
      />

      {/* Bundled original Lyria holiday music (no API key or login needed by recipient) */}
      <audio ref={audioRef} src={snowSongUrl} preload="auto" playsInline />

      {/* Primary Focal Anchor: Interactive Storybook Snow Globe */}
      <section className="relative z-10 flex items-center justify-center w-full">
        <SnowGlobeStage
          elapsedSec={elapsedSec}
          hasStarted={hasStarted}
          stage={stage}
          snowSystemRef={snowSystemRef}
          onFirstStir={handleFirstStir}
          onUserStir={handleUserStir}
        />
      </section>

      {/* Action-only Controls */}
      <footer className="relative z-10 w-full max-w-xl">
        <GlobeControls
          hasStarted={hasStarted}
          stage={stage}
          elapsedSec={elapsedSec}
          isMuted={isMuted}
          onTapStir={handleTapStir}
          onToggleMute={handleToggleMute}
          onReplay={handleReplay}
        />
      </footer>
    </main>
  );
}
