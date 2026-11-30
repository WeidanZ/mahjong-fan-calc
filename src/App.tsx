import { useMemo, useState } from 'react';
import { ContextBar } from './components/ContextBar';
import { HandEditor } from './components/HandEditor';
import { PhotoRecognizer } from './components/PhotoRecognizer';
import { ResultCard } from './components/ResultCard';
import { scoreHand } from './engine/scorer';
import {
  DEFAULT_WIN_CONTEXT,
  Meld,
  TileId,
  WinContext,
  parseTiles,
} from './engine/types';
import { DetectionResult } from './vision/detector';

const INITIAL_HAND = parseTiles('11123456789995m');

export function App() {
  const [concealed, setConcealed] = useState<TileId[]>(INITIAL_HAND);
  const [melds, setMelds] = useState<Meld[]>([]);
  const [winIndex, setWinIndex] = useState<number>(INITIAL_HAND.length - 1);
  const [context, setContext] = useState<WinContext>(DEFAULT_WIN_CONTEXT);

  const expectedConcealed = 14 - melds.length * 3;

  const scoreResult = useMemo(() => {
    const winTile =
      winIndex >= 0 && winIndex < concealed.length
        ? concealed[winIndex]
        : concealed[concealed.length - 1] ?? 0;

    return scoreHand({
      concealed,
      melds,
      winTile,
      context,
    });
  }, [concealed, melds, winIndex, context]);

  const handleRecognized = (res: DetectionResult) => {
    setMelds(res.suggestedMelds);
    setConcealed(res.suggestedHand);
    setWinIndex(res.suggestedWinIndex);
    setContext((prev) => ({
      ...prev,
      flowerCount: res.detectedFlowerCount,
    }));
  };

  const handleClearAll = () => {
    setMelds([]);
    setConcealed([]);
    setWinIndex(-1);
  };

  return (
    <div
      style={{
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 32px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
      className="min-h-dvh bg-gradient-to-b from-[#0d2f24] via-[#123c2e] to-[#0a241b] text-[#1a1d1a]"
    >
      <div className="max-w-lg mx-auto px-3 pt-2 space-y-3">
        {/* Minimal header */}
        <header className="flex items-center justify-between px-1 text-white">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#fbf9f2] text-[#c1272d] font-serif font-extrabold text-sm shadow-xs">
              中
            </span>
            <h1 className="text-base font-bold tracking-wide">国标麻将算番</h1>
          </div>
          <span className="text-[11px] text-emerald-200/80">
            81番 · 离线识牌
          </span>
        </header>

        <PhotoRecognizer onRecognized={handleRecognized} />

        <HandEditor
          concealed={concealed}
          melds={melds}
          winIndex={winIndex}
          onChangeConcealed={(next, nextWin) => {
            setConcealed(next);
            setWinIndex(nextWin);
          }}
          onChangeMelds={setMelds}
          onClearAll={handleClearAll}
        />

        <ContextBar context={context} onChange={setContext} />

        <ResultCard
          result={scoreResult}
          concealedCount={concealed.length}
          expectedConcealed={expectedConcealed}
        />
      </div>
    </div>
  );
}

export default App;
