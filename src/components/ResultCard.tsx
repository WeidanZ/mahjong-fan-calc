import React from 'react';
import { ScoreResult, tileToLabel } from '../engine/types';
import { MahjongTile } from './MahjongTile';

interface ResultCardProps {
  result: ScoreResult;
  concealedCount: number;
  expectedConcealed: number;
}

export const ResultCard: React.FC<ResultCardProps> = ({
  result,
  concealedCount,
  expectedConcealed,
}) => {
  if (concealedCount === 0) {
    return (
      <section className="rounded-2xl bg-white/95 shadow-sm border border-[#e6e1d3] p-4 text-center text-xs text-[#6a756f]">
        拍照识别和牌或点击上方「+ 加牌」输入牌面后，自动计算国标番数
      </section>
    );
  }

  if (concealedCount !== expectedConcealed) {
    const diff = expectedConcealed - concealedCount;
    return (
      <section className="rounded-2xl bg-white/95 shadow-sm border border-[#e6e1d3] p-4 text-center text-sm text-amber-700 font-medium">
        {diff > 0
          ? `当前手牌 ${concealedCount} 张，还差 ${diff} 张（点击「+ 加牌」补齐）`
          : `当前手牌 ${concealedCount} 张，超出 ${-diff} 张（点击牌面删除）`}
      </section>
    );
  }

  if (!result.valid) {
    return (
      <section className="rounded-2xl bg-white/95 shadow-sm border border-[#e6e1d3] p-4 text-center space-y-1">
        <div className="text-sm font-semibold text-amber-700">
          {result.error ?? '牌形未构成合法和牌'}
        </div>
        <p className="text-xs text-[#6a756f]">
          可点击上方单张牌进行替换，或检查吃/碰/杠分组与和牌张标记
        </p>
      </section>
    );
  }

  const decomp = result.bestDecomposition;

  return (
    <section className="rounded-2xl bg-white shadow-md border border-[#dcd5c3] p-4 space-y-3.5">
      {/* Score Hero */}
      <div className="flex items-center justify-between border-b border-[#ece7da] pb-3">
        <div>
          <div className="text-xs text-[#6a756f] font-medium">国标麻将总番数</div>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-4xl font-extrabold tracking-tight text-[#0f4c3a]">
              {result.totalFan}
            </span>
            <span className="text-base font-bold text-[#0f4c3a]">番</span>
          </div>
        </div>

        <div className="text-right">
          {result.meetsMinimum ? (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
              ✓ 已达 8 番起和
            </span>
          ) : (
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold">
                不足 8 番起和
              </span>
              <div className="text-[11px] text-[#6a756f]">
                不含花牌仅 {result.fanExcludingFlowers} 番
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Fan breakdown list */}
      <ul className="divide-y divide-[#f2eee2]">
        {result.fans.map((fan) => (
          <li
            key={fan.id}
            className="py-2 flex items-center justify-between gap-2 text-sm"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-[#1a1d1a]">{fan.name}</span>
                {fan.count > 1 && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#f3efe4] text-[#4e5953] font-bold">
                    ×{fan.count}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#7a847e] truncate">{fan.description}</p>
            </div>
            <span className="shrink-0 font-bold text-[#0f4c3a] tabular-nums">
              {fan.points * fan.count} 番
            </span>
          </li>
        ))}
      </ul>

      {/* Optimal decomposition visual */}
      {decomp && (
        <div className="pt-2 border-t border-[#ece7da]">
          <div className="text-[11px] text-[#6a756f] mb-1.5 font-medium">
            最优拆牌方案（就高不就低）
          </div>
          {decomp.type === 'standard' && (
            <div className="flex flex-wrap items-center gap-2">
              {decomp.sets.map((s, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-0.5 bg-[#f6f3ea] rounded-lg p-1 border border-[#e5dfd0]"
                >
                  {s.tiles.map((t, ti) => (
                    <MahjongTile key={ti} tileId={t} size="xs" />
                  ))}
                </div>
              ))}
              {decomp.pair !== null && (
                <div className="inline-flex items-center gap-0.5 bg-amber-50/70 rounded-lg p-1 border border-amber-200">
                  <MahjongTile tileId={decomp.pair} size="xs" />
                  <MahjongTile tileId={decomp.pair} size="xs" />
                </div>
              )}
            </div>
          )}

          {decomp.type === 'seven_pairs' && decomp.pairs && (
            <div className="flex flex-wrap items-center gap-1.5">
              {decomp.pairs.map((p, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-0.5 bg-[#f6f3ea] rounded-lg p-1 border border-[#e5dfd0]"
                >
                  <MahjongTile tileId={p} size="xs" />
                  <MahjongTile tileId={p} size="xs" />
                </div>
              ))}
            </div>
          )}

          {decomp.type === 'thirteen_orphans' && (
            <div className="text-xs text-[#2a332e] font-medium">
              十三幺特殊牌型（将牌：{decomp.pair !== null ? tileToLabel(decomp.pair) : ''}）
            </div>
          )}

          {decomp.type === 'knitted_standard' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs px-2 py-1 rounded-lg bg-[#f6f3ea] border border-[#e5dfd0] font-medium text-[#0f4c3a]">
                组合龙 147 / 258 / 369
              </span>
              {decomp.sets.map((s, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-0.5 bg-[#f6f3ea] rounded-lg p-1 border border-[#e5dfd0]"
                >
                  {s.tiles.map((t, ti) => (
                    <MahjongTile key={ti} tileId={t} size="xs" />
                  ))}
                </div>
              ))}
              {decomp.pair !== null && (
                <div className="inline-flex items-center gap-0.5 bg-amber-50/70 rounded-lg p-1 border border-amber-200">
                  <MahjongTile tileId={decomp.pair} size="xs" />
                  <MahjongTile tileId={decomp.pair} size="xs" />
                </div>
              )}
            </div>
          )}

          {decomp.type === 'knitted_honors' && (
            <div className="text-xs text-[#2a332e] font-medium">
              不靠全单张特殊牌型
            </div>
          )}
        </div>
      )}
    </section>
  );
};
