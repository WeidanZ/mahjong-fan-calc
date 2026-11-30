import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Meld,
  MeldType,
  TileId,
  isHonor,
  tileRank,
  tileToLabel,
} from '../engine/types';
import {
  TileRect,
  computeInsertIndexFromPoint,
  insertTileAt,
} from '../utils/handInsert';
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
  const [selectedMeldIdx, setSelectedMeldIdx] = useState<number | null>(null);
  const [pickerMode, setPickerMode] = useState<
    null | 'add_tile' | 'replace_tile' | { addMeld: MeldType }
  >(null);
  const [insertIndex, setInsertIndex] = useState<number>(concealed.length);
  const [isDraggingAdd, setIsDraggingAdd] = useState(false);

  const handRowRef = useRef<HTMLDivElement>(null);
  const lastInternalEditRef = useRef<TileId[] | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    didDrag: boolean;
  } | null>(null);

  const expectedConcealed = 14 - melds.length * 3;
  const effectiveInsertIndex = Math.max(0, Math.min(insertIndex, concealed.length));

  // Reset insertIndex to the end whenever concealed changes externally (e.g. new photo or clear)
  useEffect(() => {
    if (lastInternalEditRef.current === concealed) {
      lastInternalEditRef.current = null;
      return;
    }
    setInsertIndex(concealed.length);
  }, [concealed]);

  // Count total occurrences of each TileId (0..33) across concealed + melds
  const tileCounts = useMemo(() => {
    const counts = new Array<number>(34).fill(0);
    for (const t of concealed) counts[t]++;
    for (const m of melds) {
      for (const t of m.tiles) counts[t]++;
    }
    return counts;
  }, [concealed, melds]);

  const emitConcealedChange = (next: TileId[], nextWin: number) => {
    lastInternalEditRef.current = next;
    onChangeConcealed(next, nextWin);
  };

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
    const nextInsert =
      selectedIdx < effectiveInsertIndex
        ? Math.max(0, effectiveInsertIndex - 1)
        : Math.min(effectiveInsertIndex, next.length);
    setInsertIndex(nextInsert);
    setSelectedIdx(null);
    setPickerMode(null);
    emitConcealedChange(next, nextWin);
  };

  const handleSetWinTile = () => {
    if (selectedIdx === null) return;
    emitConcealedChange(concealed, selectedIdx);
    setSelectedIdx(null);
  };

  const handleKeyboardPick = (tileId: TileId) => {
    if (pickerMode === 'replace_tile' && selectedIdx !== null) {
      const next = concealed.slice();
      next[selectedIdx] = tileId;
      emitConcealedChange(next, winIndex);
      setPickerMode(null);
      setSelectedIdx(null);
      return;
    }

    if (pickerMode === 'add_tile') {
      if (concealed.length >= expectedConcealed) return;
      const { next, nextWinIndex, nextInsertIndex } = insertTileAt(
        concealed,
        winIndex,
        effectiveInsertIndex,
        tileId
      );
      setInsertIndex(nextInsertIndex);
      emitConcealedChange(next, nextWinIndex);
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
      const nextWin =
        trimmed.length === 0 ? -1 : Math.min(winIndex, trimmed.length - 1);
      onChangeMelds(nextMelds);
      emitConcealedChange(
        trimmed,
        nextWin < 0 && trimmed.length > 0 ? trimmed.length - 1 : nextWin
      );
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

  const measureTileRects = (): TileRect[] => {
    const container = handRowRef.current;
    if (!container) return [];
    const nodes = container.querySelectorAll<HTMLElement>('[data-hand-tile-idx]');
    const rects: TileRect[] = [];
    nodes.forEach((el) => {
      const idx = Number(el.dataset.handTileIdx);
      if (Number.isNaN(idx)) return;
      const r = el.getBoundingClientRect();
      rects.push({
        idx,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
      });
    });
    return rects;
  };

  const handleAddPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      didDrag: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
  };

  const handleAddPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (!st.didDrag) {
      const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
      if (dist <= 6) return;
      st.didDrag = true;
      setIsDraggingAdd(true);
      setSelectedIdx(null);
    }

    const rects = measureTileRects();
    const nextIdx = computeInsertIndexFromPoint(
      e.clientX,
      e.clientY,
      rects,
      concealed.length
    );
    setInsertIndex((prev) => (prev === nextIdx ? prev : nextIdx));
  };

  const handleAddPointerEnd = (
    e: React.PointerEvent<HTMLButtonElement>,
    canceled: boolean
  ) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (st.didDrag) {
      setIsDraggingAdd(false);
      setSelectedIdx(null);
      setPickerMode('add_tile');
    } else if (!canceled) {
      setSelectedIdx(null);
      setPickerMode((p) => (p === 'add_tile' ? null : 'add_tile'));
    }
  };

  const renderTileNode = (tileId: TileId, idx: number) => (
    <div key={`tile-${idx}`} data-hand-tile-idx={idx} className="inline-flex">
      <MahjongTile
        tileId={tileId}
        size="md"
        isWinTile={idx === winIndex}
        selected={idx === selectedIdx}
        onClick={() => handleTileTap(idx)}
      />
    </div>
  );

  const addButtonNode = concealed.length < expectedConcealed && (
    <button
      key="add-slot"
      type="button"
      style={{ touchAction: 'none' }}
      onPointerDown={handleAddPointerDown}
      onPointerMove={handleAddPointerMove}
      onPointerUp={(e) => handleAddPointerEnd(e, false)}
      onPointerCancel={(e) => handleAddPointerEnd(e, true)}
      onClick={(e) => {
        // Keyboard activation (Enter/Space) only; pointer taps handled in pointerUp
        if (e.detail === 0) {
          setSelectedIdx(null);
          setPickerMode((p) => (p === 'add_tile' ? null : 'add_tile'));
        }
      }}
      className={`w-11 h-[62px] rounded-[7px] border-2 border-dashed flex flex-col items-center justify-center text-xs font-semibold transition select-none shrink-0 ${
        isDraggingAdd
          ? 'scale-105 ring-2 ring-[#0f4c3a] border-[#0f4c3a] bg-emerald-100 text-[#0f4c3a] cursor-grabbing shadow-md'
          : pickerMode === 'add_tile'
            ? 'border-[#0f4c3a] bg-emerald-50 text-[#0f4c3a] cursor-grab'
            : 'border-[#cfc7b4] text-[#6a756f] hover:border-[#0f4c3a] hover:text-[#0f4c3a] cursor-grab'
      }`}
    >
      <span className="text-[10px] leading-none text-[#8d9690] tracking-tighter">
        ⋮⋮
      </span>
      <span className="text-base leading-none mt-0.5">+</span>
      <span className="text-[10px] mt-0.5 leading-none">加牌</span>
    </button>
  );

  const handleMeldTypeSwitch = (mIdx: number, nextType: 'pung' | 'kong_exposed' | 'kong_concealed') => {
    const target = melds[mIdx];
    if (!target || target.type === 'chow') return;
    const baseTile = target.tiles[0];
    const nextTiles =
      nextType === 'pung'
        ? [baseTile, baseTile, baseTile]
        : [baseTile, baseTile, baseTile, baseTile];
    const nextMelds = melds.map((m, i) =>
      i === mIdx ? { type: nextType, tiles: nextTiles } : m
    );
    onChangeMelds(nextMelds);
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
                setSelectedMeldIdx(null);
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
                setSelectedMeldIdx(null);
                setPickerMode(null);
                setInsertIndex(0);
                onClearAll();
              }}
              className="text-xs text-[#7c8780] hover:text-red-600 cursor-pointer"
            >
              清空
            </button>
          )}
        </div>
      </div>

      {/* Explicit Melds zone (上排副露) */}
      <div className="rounded-xl bg-[#faf7ef] border border-[#ebe4d3] px-2.5 py-2 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#8a5a14]">
            {melds.length > 0
              ? `副露区（吃/碰/杠 · ${melds.length} 组）`
              : '副露区（吃/碰/杠）：无'}
          </span>
          {melds.length > 0 && (
            <span className="text-[#8d9690]">点击副露可改碰/明暗杠</span>
          )}
        </div>

        {melds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {melds.map((meld, mIdx) => {
              const isSelected = selectedMeldIdx === mIdx;
              return (
                <div
                  key={mIdx}
                  onClick={() =>
                    setSelectedMeldIdx((prev) => (prev === mIdx ? null : mIdx))
                  }
                  className={`inline-flex items-center gap-1 rounded-xl px-2 py-1.5 border transition cursor-pointer ${
                    isSelected
                      ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-300'
                      : 'bg-white border-[#e3dccb]'
                  }`}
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
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = melds.filter((_, i) => i !== mIdx);
                      setSelectedMeldIdx(null);
                      onChangeMelds(next);
                    }}
                    className="ml-1 w-4 h-4 rounded-full bg-[#dfd8c6] hover:bg-red-500 hover:text-white text-[10px] font-bold flex items-center justify-center cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {selectedMeldIdx !== null && melds[selectedMeldIdx] && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#e8e0ce] text-xs">
            <span className="font-medium text-[#55615a]">
              调整第 {selectedMeldIdx + 1} 组副露：
            </span>
            <div className="flex items-center gap-1.5">
              {melds[selectedMeldIdx].type !== 'chow' && (
                <>
                  {(['pung', 'kong_exposed', 'kong_concealed'] as const).map((t) => {
                    const m = melds[selectedMeldIdx];
                    const canUpgradeToKong =
                      t === 'pung' ||
                      m.tiles.length === 4 ||
                      tileCounts[m.tiles[0]] < 4;
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={!canUpgradeToKong}
                        onClick={() => handleMeldTypeSwitch(selectedMeldIdx, t)}
                        className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer disabled:opacity-40 ${
                          m.type === t
                            ? 'bg-[#0f4c3a] text-white'
                            : 'bg-white border border-[#ddd5c2] text-[#2a332e]'
                        }`}
                      >
                        {MELD_LABELS[t]}
                      </button>
                    );
                  })}
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = melds.filter((_, i) => i !== selectedMeldIdx);
                  setSelectedMeldIdx(null);
                  onChangeMelds(next);
                }}
                className="px-2 py-0.5 rounded-md bg-white border border-red-200 text-red-600 font-semibold cursor-pointer"
              >
                删除
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Concealed hand tiles with draggable + 加牌 slot */}
      <div
        ref={handRowRef}
        className="flex flex-wrap items-center gap-1.5 min-h-[64px]"
      >
        {concealed.slice(0, effectiveInsertIndex).map((tileId, idx) =>
          renderTileNode(tileId, idx)
        )}
        {addButtonNode}
        {concealed.slice(effectiveInsertIndex).map((tileId, offset) =>
          renderTileNode(tileId, effectiveInsertIndex + offset)
        )}
      </div>

      {concealed.length < expectedConcealed && concealed.length > 0 && (
        <p className="text-[11px] text-[#7c8780]">
          提示：按住「+ 加牌」可拖动到中间任意位置插入缺失牌
        </p>
      )}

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
                {pickerMode === 'replace_tile'
                  ? '点选要替换成的新牌'
                  : `点选插入到第 ${effectiveInsertIndex + 1} 位（可拖动「+ 加牌」调位置）`}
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
