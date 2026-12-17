import React from 'react';
import { RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  CardStage,
  formatTimeMMSS,
  TOTAL_DURATION_SEC,
} from '../utils/snowGlobeTimeline';

interface GlobeControlsProps {
  hasStarted: boolean;
  stage: CardStage;
  elapsedSec: number;
  isMuted: boolean;
  onTapStir: () => void;
  onToggleMute: () => void;
  onReplay: () => void;
}

export const GlobeControls: React.FC<GlobeControlsProps> = ({
  hasStarted,
  stage,
  elapsedSec,
  isMuted,
  onTapStir,
  onToggleMute,
  onReplay,
}) => {
  const actionInstruction = !hasStarted
    ? '拖動雪花球面，或點擊按鈕搖雪'
    : stage === 'ended'
      ? '拖動雪花球再次搖雪，或點擊重播'
      : '拖動雪花球面可攪動雪花';

  return (
    <div className="flex flex-col items-center gap-3.5 text-center">
      {/* Action-only instruction & progress */}
      <div className="flex items-center gap-2.5 text-xs sm:text-[13px] text-[#e6dcc6]/85 tracking-wide">
        <span>{actionInstruction}</span>
        {hasStarted && (
          <>
            <span aria-hidden="true" className="text-[#cfa95a]/60">
              ·
            </span>
            <span
              data-testid="card-timer"
              className="tabular-nums font-mono text-[12px] text-[#f3d488]"
            >
              {formatTimeMMSS(elapsedSec)} / {formatTimeMMSS(TOTAL_DURATION_SEC)}
            </span>
          </>
        )}
      </div>

      {/* Red-Green-Gold tactile action buttons */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onTapStir}
          className="inline-flex items-center gap-2 rounded-full border border-[#ebca74]/55 bg-[#831c24]/90 px-5 py-2.5 text-[13px] font-medium text-[#fff4d9] shadow-sm transition-colors duration-200 hover:border-[#f5da90] hover:bg-[#9c232d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3d488] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#f7dc94]" aria-hidden="true" />
          <span>{hasStarted ? '輕點搖雪' : '輕點開始'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={isMuted}
          aria-label={isMuted ? '開啟聲音' : '靜音'}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#d9b561]/30 bg-[#0d2b20]/85 px-4 py-2.5 text-[13px] font-medium text-[#f2e8d2] transition-colors duration-200 hover:border-[#ebca74]/60 hover:bg-[#133b2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3d488] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isMuted ? (
            <>
              <VolumeX className="h-3.5 w-3.5 text-[#c7bba2]" aria-hidden="true" />
              <span>已靜音</span>
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5 text-[#f3d488]" aria-hidden="true" />
              <span>靜音</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReplay}
          aria-label="重播"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#d9b561]/30 bg-[#0d2b20]/85 px-4 py-2.5 text-[13px] font-medium text-[#f2e8d2] transition-colors duration-200 hover:border-[#ebca74]/60 hover:bg-[#133b2c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3d488] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#e4d5b4]" aria-hidden="true" />
          <span>重播</span>
        </button>
      </div>
    </div>
  );
};
