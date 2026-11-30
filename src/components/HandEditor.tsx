import React, { useMemo, useState } from 'react';
import {
  Meld,
  MeldType,
  TileId,
  isHonor,
  tileRank,
  tileToLabel,
} from '../engine/types';
import { MahjongTile } from './MahjongTile';

interface HandEditorProps {
  concealed: TileId[];
  melds: Meld[];
  winIndex: number;
  onChangeConcealed: (next: TileId[], nextWinIndex: number) => void;
  onChangeMelds: (next: Meld[]) => void;
  onClearAll: () => void;
}

const MELD_LABELS: Record<MeldType, string> = {
  chow: '吃',
  pung: '碰',
  kong_exposed: '明杠',
  kong_concealed: '暗杠',
};

const KEYBOARD_ROWS: Array<{ label: string; ids: TileId[] }> = [
  { label: '万', ids: Array.from({ length: 9 }, (_, i) => i) },
  { label: '筒', ids: Array.from({ length: 9 }, (_, i) => 9 + i) },
  { label: '条', ids: Array.from({ length: 9 }, (_, i) => 18 + i) },
  { label: '字', ids: Array.from({ length: 7 }, (_, i) => 27 + i) },
];

export const HandEditor: React.FC<HandEditorProps> = ({
  concealed,
  melds,
  winIndex,
  onChangeConcealed,
  onChangeMelds,
  onClearAll,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [pickerMode, setPickerMode] = useState<
    null | 'add_tile' | 'replace_tile' | { addMeld: MeldType }
  >(null);

  const expectedConcealed = 14 - melds.length * 3;

  // Count total occurrences of each TileId (0..33) across concealed + melds
  const tileCounts = useMemo(() => {
    const counts = new Array<number>(34).fill(0);
    for (const t of concealed) counts[t]++;
    for (const m of melds) {
      for (const t of m.tiles) counts[t]++;
    }
    return counts;
  }, [concealed, melds]);

  const handleTileTap = (idx: number) => {
    if (selectedIdx === idx) {
      setSelectedIdx(null);
      if (pickerMode === 'replace_tile') setPickerMode(null);
    } else {
      setSelectedIdx(idx);
      setPickerMode(null);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIdx === null) return;
    const next = concealed.slice();
    next.splice(selectedIdx, 1);
    let nextWin = winIndex;
    if (next.length === 0) {
      nextWin = -1;
    } else if (selectedIdx === winIndex) {
      nextWin = next.length - 1;
    } else if (selectedIdx < winIndex) {
      nextWin = winIndex - 1;
    }
    setSelectedIdx(null);
    setPickerMode(null);
    onChangeConcealed(next, nextWin);
  };

  const handleSetWinTile = () => {
    if (selectedIdx === null) return;
    onChangeConcealed(concealed, selectedIdx);
    setSelectedIdx(null);
  };

  const handleKeyboardPick = (tileId: TileId) => {
    if (pickerMode === 'replace_tile' && selectedIdx !== null) {
      const next = concealed.slice();
      next[selectedIdx] = tileId;
      onChangeConcealed(next, winIndex);
      setPickerMode(null);
      setSelectedIdx(null);
      return;
    }

    if (pickerMode === 'add_tile') {
      if (concealed.length >= expectedConcealed) return;
      const next = [...concealed, tileId];
      const nextWin = winIndex < 0 ? 0 : next.length - 1;
      onChangeConcealed(next, nextWin);
      if (next.length >= expectedConcealed) {
        setPickerMode(null);
      }
      return;
    }

    if (pickerMode && typeof pickerMode === 'object' && 'addMeld' in pickerMode) {
      const mType = pickerMode.addMeld;
      let tiles: TileId[];
      if (mType === 'chow') {
        if (isHonor(tileId) || tileRank(tileId) > 7) return;
        tiles = [tileId, tileId + 1, tileId + 2];
      } else if (mType === 'pung') {
        tiles = [tileId, tileId, tileId];
      } else {
        tiles = [tileId, tileId, tileId, tileId];
      }
      const nextMelds = [...melds, { type: mType, tiles }];
      const nextMax = 14 - nextMelds.length * 3;
      const trimmed = concealed.slice(0, nextMax);
      const nextWin = trimmed.length === 0 ? -1 : Math.min(winIndex, trimmed.length - 1);
      onChangeMelds(nextMelds);
      onChangeConcealed(trimmed, nextWin < 0 && trimmed.length > 0 ? trimmed.length - 1 : nextWin);
      setPickerMode(null);
    }
  };

  const canPickTile = (tileId: TileId): boolean => {
    if (pickerMode === 'replace_tile' && selectedIdx !== null) {
      const current = concealed[selectedIdx];
      return tileId === current || tileCounts[tileId] < 4;
    }
    if (pickerMode === 'add_tile') {
      return concealed.length < expectedConcealed && tileCounts[tileId] < 4;
    }
    if (pickerMode && typeof pickerMode === 'object' && 'addMeld' in pickerMode) {
      const mType = pickerMode.addMeld;
      if (mType === 'chow') {
        if (isHonor(tileId) || tileRank(tileId) > 7) return false;
        return (
          tileCounts[tileId] < 4 &&
          tileCounts[tileId + 1] < 4 &&
          tileCounts[tileId + 2] < 4
        );
      }
      if (mType === 'pung') {
        return tileCounts[tileId] <= 1;
      }
      return tileCounts[tileId] === 0;
    }
    return true;
  };

  return (
    <section className="rounded-2xl bg-white/95 shadow-sm border border-[#e6e1d3] p-3.5 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-[#1a1d1a]">牌面</h2>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              concealed.length === expectedConcealed
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            手牌 {concealed.length}/{expectedConcealed} 张
          </span>
        </div>

        <div className="flex items-center gap-2">
          {melds.length < 4 && (
            <button
              type="button"
              onClick={() => {
                setSelectedIdx(null);
                setPickerMode((prev) =>
                  prev && typeof prev === 'object' ? null : { addMeld: 'pung' }
                );
              }}
              className="text-xs px-2.5 py-1 rounded-lg bg-[#f3efe4] hover:bg-[#e8e2d3] text-[#2a332e] font-medium cursor-pointer"
            >
              + 吃/碰/杠
            </button>
          )}
          {(concealed.length > 0 || melds.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setSelectedIdx(null);
                setPickerMode(null);
                onClearAll();
              }}
              className="text-xs text-[#7c8780] hover:text-red-600 cursor-pointer"
            >
              清空
            </button>
          )}
        </div>
      </div>

      {/* Melds row */}
      {melds.length > 0 && (
        <div className="flex flex-wrap gap-2 pb-1 border-b border-[#ece7da]">
          {melds.map((meld, mIdx) => (
            <div
              key={mIdx}
              className="inline-flex items-center gap-1 bg-[#f6f3ea] border border-[#e3dccb] rounded-xl px-2 py-1.5"
            >
              <span className="text-[10px] font-bold text-[#0f4c3a] mr-0.5">
                {MELD_LABELS[meld.type]}
              </span>
              <div className="flex gap-0.5">
                {meld.tiles.map((t, tIdx) => (
                  <MahjongTile key={tIdx} tileId={t} size="xs" />
                ))}
              </div>
              <button
                type="button"
                aria-label="删除副露"
                onClick={() => {
                  const next = melds.filter((_, i) => i !== mIdx);
                  onChangeMelds(next);
                }}
                className="ml-1 w-4 h-4 rounded-full bg-[#dfd8c6] hover:bg-red-500 hover:text-white text-[10px] font-bold flex items-center justify-center cursor-pointer"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Concealed hand tiles */}
      <div className="flex flex-wrap items-center gap-1.5 min-h-[64px]">
        {concealed.map((tileId, idx) => (
          <MahjongTile
            key={`${tileId}-${idx}`}
            tileId={tileId}
            size="md"
            isWinTile={idx === winIndex}
            selected={idx === selectedIdx}
            onClick={() => handleTileTap(idx)}
          />
        ))}

        {concealed.length < expectedConcealed && (
          <button
            type="button"
            onClick={() => {
              setSelectedIdx(null);
              setPickerMode((p) => (p === 'add_tile' ? null : 'add_tile'));
            }}
            className={`w-11 h-[62px] rounded-[7px] border-2 border-dashed flex flex-col items-center justify-center text-xs font-semibold transition cursor-pointer ${
              pickerMode === 'add_tile'
                ? 'border-[#0f4c3a] bg-emerald-50 text-[#0f4c3a]'
                : 'border-[#cfc7b4] text-[#6a756f] hover:border-[#0f4c3a] hover:text-[#0f4c3a]'
            }`}
          >
            <span className="text-lg leading-none">+</span>
            <span className="text-[10px] mt-0.5">加牌</span>
          </button>
        )}
      </div>

      {/* Selected tile quick actions */}
      {selectedIdx !== null && concealed[selectedIdx] !== undefined && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#f6f3ea] border border-[#e3dccb] px-3 py-2 text-xs">
          <span className="font-semibold text-[#1a1d1a]">
            已选：{tileToLabel(concealed[selectedIdx])}
          </span>
          <div className="flex items-center gap-1.5">
            {selectedIdx !== winIndex && (
              <button
                type="button"
                onClick={handleSetWinTile}
                className="px-2.5 py-1 rounded-lg bg-[#c1272d] text-white font-semibold cursor-pointer"
              >
                设为和牌张
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setPickerMode((p) => (p === 'replace_tile' ? null : 'replace_tile'))
              }
              className="px-2.5 py-1 rounded-lg bg-[#0f4c3a] text-white font-semibold cursor-pointer"
            >
              替换
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-600 font-semibold cursor-pointer"
            >
              删除
            </button>
          </div>
        </div>
      )}

      {/* Compact Mahjong tile keyboard */}
      {pickerMode !== null && (
        <div className="rounded-xl bg-[#f4f1e7] border border-[#dfd8c6] p-2.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            {typeof pickerMode === 'object' && 'addMeld' in pickerMode ? (
              <div className="flex items-center gap-1">
                {(['chow', 'pung', 'kong_exposed', 'kong_concealed'] as MeldType[]).map(
                  (t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPickerMode({ addMeld: t })}
                      className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                        pickerMode.addMeld === t
                          ? 'bg-[#0f4c3a] text-white'
                          : 'bg-white text-[#4e5953]'
                      }`}
                    >
                      {MELD_LABELS[t]}
                    </button>
                  )
                )}
                <span className="ml-1 text-[11px] text-[#6a756f]">
                  {pickerMode.addMeld === 'chow' ? '点选顺子首张' : '点选刻/杠牌'}
                </span>
              </div>
            ) : (
              <span className="font-semibold text-[#2a332e]">
                {pickerMode === 'replace_tile' ? '点选要替换成的新牌' : '点选添加到手牌'}
              </span>
            )}
            <button
              type="button"
              onClick={() => setPickerMode(null)}
              className="text-[#55615a] font-medium hover:text-[#1a1d1a] cursor-pointer"
            >
              完成
            </button>
          </div>

          <div className="space-y-1.5">
            {KEYBOARD_ROWS.map((row) => (
              <div key={row.label} className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {row.ids.map((id) => (
                  <MahjongTile
                    key={id}
                    tileId={id}
                    size="sm"
                    disabled={!canPickTile(id)}
                    onClick={() => handleKeyboardPick(id)}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
