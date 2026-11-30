import React from 'react';
import { TileId, tileRank, tileSuit } from '../engine/types';

export type TileSize = 'xs' | 'sm' | 'md' | 'lg';

interface MahjongTileProps {
  tileId: TileId;
  size?: TileSize;
  isWinTile?: boolean;
  selected?: boolean;
  disabled?: boolean;
  badgeText?: string;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<TileSize, string> = {
  xs: 'w-7 h-10 rounded-[4px] border-b-[2px] text-[10px]',
  sm: 'w-9 h-[52px] rounded-[6px] border-b-[3px] text-xs',
  md: 'w-11 h-[62px] rounded-[7px] border-b-[3px] text-sm',
  lg: 'w-12 h-[68px] rounded-[8px] border-b-[4px] text-base',
};

const ZH_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHAR = ['', '東', '南', '西', '北'];

// Dot positions on a 36x48 viewBox
const DOT_LAYOUTS: Record<number, Array<[number, number, string]>> = {
  1: [[18, 24, '#c1272d']],
  2: [
    [18, 13, '#16794c'],
    [18, 35, '#1c2b4a'],
  ],
  3: [
    [10, 11, '#1c2b4a'],
    [18, 24, '#c1272d'],
    [26, 37, '#16794c'],
  ],
  4: [
    [11, 13, '#1c2b4a'],
    [25, 13, '#16794c'],
    [11, 35, '#16794c'],
    [25, 35, '#1c2b4a'],
  ],
  5: [
    [10, 11, '#1c2b4a'],
    [26, 11, '#16794c'],
    [18, 24, '#c1272d'],
    [10, 37, '#16794c'],
    [26, 37, '#1c2b4a'],
  ],
  6: [
    [11, 10, '#16794c'],
    [25, 10, '#16794c'],
    [11, 24, '#c1272d'],
    [25, 24, '#c1272d'],
    [11, 38, '#c1272d'],
    [25, 38, '#c1272d'],
  ],
  7: [
    [9, 10, '#16794c'],
    [18, 13, '#16794c'],
    [27, 16, '#16794c'],
    [11, 27, '#c1272d'],
    [25, 27, '#c1272d'],
    [11, 39, '#c1272d'],
    [25, 39, '#c1272d'],
  ],
  8: [
    [11, 9, '#1c2b4a'],
    [25, 9, '#1c2b4a'],
    [11, 19, '#1c2b4a'],
    [25, 19, '#1c2b4a'],
    [11, 29, '#1c2b4a'],
    [25, 29, '#1c2b4a'],
    [11, 39, '#1c2b4a'],
    [25, 39, '#1c2b4a'],
  ],
  9: [
    [9, 10, '#1c2b4a'],
    [18, 10, '#1c2b4a'],
    [27, 10, '#1c2b4a'],
    [9, 24, '#c1272d'],
    [18, 24, '#c1272d'],
    [27, 24, '#c1272d'],
    [9, 38, '#16794c'],
    [18, 38, '#16794c'],
    [27, 38, '#16794c'],
  ],
};

// Bamboo stick positions on a 36x48 viewBox
const BAMBOO_LAYOUTS: Record<number, Array<[number, number, number, string]>> = {
  // [x, yTop, yBottom, color]
  2: [
    [18, 7, 21, '#16794c'],
    [18, 27, 41, '#1c2b4a'],
  ],
  3: [
    [18, 7, 21, '#1c2b4a'],
    [11, 27, 41, '#16794c'],
    [25, 27, 41, '#16794c'],
  ],
  4: [
    [11, 7, 21, '#1c2b4a'],
    [25, 7, 21, '#16794c'],
    [11, 27, 41, '#16794c'],
    [25, 27, 41, '#1c2b4a'],
  ],
  5: [
    [10, 7, 20, '#16794c'],
    [26, 7, 20, '#1c2b4a'],
    [18, 17, 31, '#c1272d'],
    [10, 28, 41, '#1c2b4a'],
    [26, 28, 41, '#16794c'],
  ],
  6: [
    [10, 7, 21, '#16794c'],
    [18, 7, 21, '#16794c'],
    [26, 7, 21, '#16794c'],
    [10, 27, 41, '#1c2b4a'],
    [18, 27, 41, '#1c2b4a'],
    [26, 27, 41, '#1c2b4a'],
  ],
  7: [
    [18, 5, 16, '#c1272d'],
    [10, 19, 30, '#16794c'],
    [18, 19, 30, '#1c2b4a'],
    [26, 19, 30, '#16794c'],
    [10, 33, 44, '#16794c'],
    [18, 33, 44, '#1c2b4a'],
    [26, 33, 44, '#16794c'],
  ],
  8: [
    [9, 6, 19, '#16794c'],
    [18, 6, 19, '#16794c'],
    [27, 6, 19, '#16794c'],
    [13, 18, 30, '#c1272d'],
    [23, 18, 30, '#c1272d'],
    [9, 29, 42, '#1c2b4a'],
    [18, 29, 42, '#1c2b4a'],
    [27, 29, 42, '#1c2b4a'],
  ],
  9: [
    [9, 5, 16, '#c1272d'],
    [18, 5, 16, '#1c2b4a'],
    [27, 5, 16, '#16794c'],
    [9, 19, 30, '#c1272d'],
    [18, 19, 30, '#1c2b4a'],
    [27, 19, 30, '#16794c'],
    [9, 33, 44, '#c1272d'],
    [18, 33, 44, '#1c2b4a'],
    [27, 33, 44, '#16794c'],
  ],
};

function TileFace({ tileId }: { tileId: TileId }) {
  const suit = tileSuit(tileId);
  const rank = tileRank(tileId);

  if (suit === 'm') {
    return (
      <div className="flex flex-col items-center justify-center leading-none select-none w-full h-full">
        <span className="font-serif font-bold text-[#1c2b4a] text-[1.05em]">
          {ZH_NUM[rank]}
        </span>
        <span className="font-serif font-extrabold text-[#c1272d] text-[0.95em] mt-0.5">
          萬
        </span>
      </div>
    );
  }

  if (suit === 'p') {
    const dots = DOT_LAYOUTS[rank] ?? [];
    const r = rank === 1 ? 8.5 : rank >= 7 ? 3.3 : 4.2;
    return (
      <svg viewBox="0 0 36 48" className="w-full h-full p-[3px]" aria-hidden="true">
        {dots.map(([cx, cy, color], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r={r} fill={color} />
            <circle cx={cx} cy={cy} r={r * 0.48} fill="#fbf9f2" />
            <circle cx={cx} cy={cy} r={r * 0.24} fill={color} />
          </g>
        ))}
      </svg>
    );
  }

  if (suit === 's') {
    if (rank === 1) {
      return (
        <svg viewBox="0 0 36 48" className="w-full h-full p-[3px]" aria-hidden="true">
          <circle cx="18" cy="24" r="11" fill="none" stroke="#16794c" strokeWidth="2.5" />
          <path
            d="M18 11 C23 15, 25 22, 20 29 L24 35 L18 32 L12 35 L16 29 C11 22, 13 15, 18 11 Z"
            fill="#16794c"
          />
          <circle cx="18" cy="18" r="2.2" fill="#c1272d" />
        </svg>
      );
    }
    const sticks = BAMBOO_LAYOUTS[rank] ?? [];
    return (
      <svg viewBox="0 0 36 48" className="w-full h-full p-[2px]" aria-hidden="true">
        {sticks.map(([x, y1, y2, color], idx) => (
          <g key={idx}>
            <line
              x1={x}
              y1={y1}
              x2={x}
              y2={y2}
              stroke={color}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <line
              x1={x - 1.8}
              y1={(y1 + y2) / 2}
              x2={x + 1.8}
              y2={(y1 + y2) / 2}
              stroke="#fbf9f2"
              strokeWidth="1.2"
            />
          </g>
        ))}
      </svg>
    );
  }

  // Honors
  if (rank <= 4) {
    return (
      <span className="font-serif font-extrabold text-[#1c2b4a] text-[1.3em] leading-none select-none">
        {WIND_CHAR[rank]}
      </span>
    );
  }
  if (rank === 5) {
    // 白板
    return (
      <svg viewBox="0 0 36 48" className="w-full h-full p-[4px]" aria-hidden="true">
        <rect
          x="6"
          y="7"
          width="24"
          height="34"
          rx="3"
          fill="none"
          stroke="#1c4a8a"
          strokeWidth="2.6"
        />
        <rect
          x="10"
          y="11"
          width="16"
          height="26"
          rx="1.5"
          fill="none"
          stroke="#1c4a8a"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
      </svg>
    );
  }
  if (rank === 6) {
    return (
      <span className="font-serif font-extrabold text-[#16794c] text-[1.3em] leading-none select-none">
        發
      </span>
    );
  }
  return (
    <span className="font-serif font-extrabold text-[#c1272d] text-[1.3em] leading-none select-none">
      中
    </span>
  );
}

export const MahjongTile: React.FC<MahjongTileProps> = ({
  tileId,
  size = 'md',
  isWinTile = false,
  selected = false,
  disabled = false,
  badgeText,
  onClick,
  className = '',
}) => {
  const interactive = Boolean(onClick) && !disabled;

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      className={[
        'relative inline-flex items-center justify-center bg-[#fbf9f2] border border-[#e1d8c3] border-b-[#cbbda0] shadow-sm transition-transform select-none shrink-0',
        SIZE_CLASSES[size],
        interactive ? 'cursor-pointer active:scale-95 hover:-translate-y-0.5' : 'cursor-default',
        selected ? 'ring-2 ring-amber-400 -translate-y-1 shadow-md' : '',
        disabled ? 'opacity-35 grayscale' : '',
        className,
      ].join(' ')}
    >
      <TileFace tileId={tileId} />
      {(isWinTile || badgeText) && (
        <span className="absolute -top-1.5 -right-1.5 px-1 min-w-[16px] h-4 rounded-full bg-[#c1272d] text-white text-[10px] font-bold flex items-center justify-center shadow">
          {badgeText ?? '和'}
        </span>
      )}
    </button>
  );
};
