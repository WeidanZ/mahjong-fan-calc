import React from 'react';
import { WinContext } from '../engine/types';

interface ContextBarProps {
  context: WinContext;
  onChange: (next: WinContext) => void;
}

const WINDS = ['东', '南', '西', '北'] as const;

export const ContextBar: React.FC<ContextBarProps> = ({ context, onChange }) => {
  const update = (patch: Partial<WinContext>) => {
    onChange({ ...context, ...patch });
  };

  const setSelfDraw = (isSelfDraw: boolean) => {
    if (isSelfDraw) {
      update({ isSelfDraw: true, isRobbingKong: false, isLastDiscard: false });
    } else {
      update({ isSelfDraw: false, isKongWin: false, isLastDraw: false });
    }
  };

  return (
    <section className="rounded-2xl bg-white/95 shadow-sm border border-[#e6e1d3] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* 自摸 / 点炮 */}
        <div className="inline-flex rounded-xl bg-[#f3efe4] p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSelfDraw(true)}
            className={`px-3 py-1.5 rounded-[10px] transition cursor-pointer ${
              context.isSelfDraw
                ? 'bg-[#0f4c3a] text-white shadow-xs'
                : 'text-[#4e5953]'
            }`}
          >
            自摸
          </button>
          <button
            type="button"
            onClick={() => setSelfDraw(false)}
            className={`px-3 py-1.5 rounded-[10px] transition cursor-pointer ${
              !context.isSelfDraw
                ? 'bg-[#c1272d] text-white shadow-xs'
                : 'text-[#4e5953]'
            }`}
          >
            点炮
          </button>
        </div>

        {/* 圈风 / 门风 */}
        <div className="flex items-center gap-2 text-xs">
          <label className="flex items-center gap-1 text-[#55615a]">
            <span>圈风</span>
            <select
              value={context.prevalentWind}
              onChange={(e) =>
                update({ prevalentWind: Number(e.target.value) as 0 | 1 | 2 | 3 })
              }
              className="rounded-lg bg-[#f3efe4] px-2 py-1 font-semibold text-[#1a1d1a] outline-none"
            >
              {WINDS.map((w, idx) => (
                <option key={w} value={idx}>
                  {w}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1 text-[#55615a]">
            <span>门风</span>
            <select
              value={context.seatWind}
              onChange={(e) =>
                update({ seatWind: Number(e.target.value) as 0 | 1 | 2 | 3 })
              }
              className="rounded-lg bg-[#f3efe4] px-2 py-1 font-semibold text-[#1a1d1a] outline-none"
            >
              {WINDS.map((w, idx) => (
                <option key={w} value={idx}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* 花牌 */}
        <div className="flex items-center gap-1.5 text-xs text-[#55615a]">
          <span>花牌</span>
          <div className="inline-flex items-center rounded-lg bg-[#f3efe4] overflow-hidden">
            <button
              type="button"
              onClick={() => update({ flowerCount: Math.max(0, context.flowerCount - 1) })}
              className="w-6 h-7 flex items-center justify-center font-bold hover:bg-[#e5dfd0] cursor-pointer"
            >
              -
            </button>
            <span className="w-5 text-center font-semibold text-[#1a1d1a]">
              {context.flowerCount}
            </span>
            <button
              type="button"
              onClick={() => update({ flowerCount: Math.min(8, context.flowerCount + 1) })}
              className="w-6 h-7 flex items-center justify-center font-bold hover:bg-[#e5dfd0] cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* 特殊和牌条件 */}
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        <ToggleChip
          active={context.isLastTileOfKind}
          label="和绝张"
          onClick={() => update({ isLastTileOfKind: !context.isLastTileOfKind })}
        />
        {context.isSelfDraw ? (
          <>
            <ToggleChip
              active={context.isKongWin}
              label="杠上开花"
              onClick={() => update({ isKongWin: !context.isKongWin })}
            />
            <ToggleChip
              active={context.isLastDraw}
              label="妙手回春"
              onClick={() => update({ isLastDraw: !context.isLastDraw })}
            />
          </>
        ) : (
          <>
            <ToggleChip
              active={context.isRobbingKong}
              label="抢杠和"
              onClick={() => update({ isRobbingKong: !context.isRobbingKong })}
            />
            <ToggleChip
              active={context.isLastDiscard}
              label="海底捞月"
              onClick={() => update({ isLastDiscard: !context.isLastDiscard })}
            />
          </>
        )}
      </div>
    </section>
  );
};

function ToggleChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
        active
          ? 'bg-[#0f4c3a] text-white'
          : 'bg-[#f3efe4] text-[#55615a] hover:bg-[#e9e3d4]'
      }`}
    >
      {label}
    </button>
  );
}
