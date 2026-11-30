import React, { useRef, useState } from 'react';
import { tileToLabel } from '../engine/types';
import {
  DetectionResult,
  detectGuidedMahjongCanvas,
  detectMahjongTiles,
} from '../vision/detector';
import { Detection } from '../vision/postprocess';
import { CameraModal } from './CameraModal';

interface PhotoRecognizerProps {
  onRecognized: (result: DetectionResult) => void;
}

export const PhotoRecognizer: React.FC<PhotoRecognizerProps> = ({ onRecognized }) => {
  const albumInputRef = useRef<HTMLInputElement>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<DetectionResult | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);

  const finishResult = (result: DetectionResult) => {
    setDownloadProgress(null);
    if (lastResult?.imageUrl) {
      URL.revokeObjectURL(lastResult.imageUrl);
    }
    setLastResult(result);
    setShowOverlay(true);
    onRecognized(result);
  };

  const handleGuidedCapture = async (canvas: HTMLCanvasElement, imageUrl: string) => {
    setCameraOpen(false);
    setError(null);
    setLoading(true);
    setDownloadProgress(0);
    try {
      const result = await detectGuidedMahjongCanvas(canvas, imageUrl, (p) => {
        setDownloadProgress(p < 1 ? p : null);
      });
      finishResult(result);
    } catch (err) {
      URL.revokeObjectURL(imageUrl);
      setError(err instanceof Error ? err.message : '识别失败，请重试或手动选牌');
    } finally {
      setLoading(false);
    }
  };

  const handleAlbumFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setLoading(true);
    setDownloadProgress(0);

    try {
      const result = await detectMahjongTiles(file, (p) => {
        setDownloadProgress(p < 1 ? p : null);
      });
      finishResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : '识别失败，请重试或手动选牌');
    } finally {
      setLoading(false);
    }
  };

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void handleAlbumFile(file);
  };

  const renderDetectionBoxes = (
    items: Detection[],
    origWidth: number,
    strokeColor: string
  ) =>
    items.map((d, i) => {
      const [x1, y1, x2, y2] = d.bbox;
      const fontSize = Math.max(18, Math.round(origWidth * 0.022));
      return (
        <g key={`${strokeColor}-${i}`}>
          <rect
            x={x1}
            y={y1}
            width={x2 - x1}
            height={y2 - y1}
            fill="none"
            stroke={strokeColor}
            strokeWidth={Math.max(2, origWidth * 0.004)}
            rx={4}
          />
          <rect
            x={x1}
            y={Math.max(0, y1 - fontSize * 1.25)}
            width={fontSize * 3.2}
            height={fontSize * 1.2}
            fill={strokeColor}
            rx={3}
          />
          <text
            x={x1 + 4}
            y={Math.max(fontSize, y1 - fontSize * 0.28)}
            fill="#ffffff"
            fontSize={fontSize}
            fontWeight="bold"
          >
            {tileToLabel(d.tileId)}
          </text>
        </g>
      );
    });

  return (
    <>
      <section className="rounded-2xl bg-white/95 shadow-sm border border-[#e6e1d3] p-3.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => setCameraOpen(true)}
            className="flex-1 h-11 rounded-xl bg-[#0f4c3a] hover:bg-[#135e48] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60 cursor-pointer"
          >
            <span>📷</span>
            <span>{loading ? '正在识别...' : '横屏拍照识别'}</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => albumInputRef.current?.click()}
            className="h-11 px-4 rounded-xl bg-[#f3efe4] hover:bg-[#ebe5d5] active:scale-[0.99] text-[#2a332e] font-medium text-sm flex items-center justify-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
          >
            <span>相册选图</span>
          </button>
        </div>

        <input
          ref={albumInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={onInputChange}
        />

        {downloadProgress !== null && (
          <div className="mt-3">
            <div className="flex justify-between text-xs text-[#5d6861] mb-1">
              <span>首次加载离线识别模型（约 10MB，之后离线可用）</span>
              <span>{Math.round(downloadProgress * 100)}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#e6e1d3] overflow-hidden">
              <div
                className="h-full bg-[#0f4c3a] transition-all duration-150"
                style={{ width: `${Math.round(downloadProgress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {!loading && !lastResult && !error && (
          <p className="mt-2 text-xs text-[#6a756f] text-center">
            横握手机对准引导框：上排副露、下排手牌 · 识别后可点击单张微调
          </p>
        )}

        {error && (
          <div className="mt-2.5 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {lastResult && (
          <div className="mt-3 border-t border-[#ece7da] pt-2.5">
            <div className="flex items-center justify-between text-xs text-[#55615a]">
              <span>
                {lastResult.guidedBoxes ? (
                  <>
                    已识别 副露 <strong>{lastResult.suggestedMelds.length}</strong> 组 · 手牌{' '}
                    <strong>{lastResult.suggestedHand.length}</strong> 张
                    {lastResult.ungroupedMeldCount > 0 && (
                      <span className="text-amber-700 ml-1">
                        （上排有 {lastResult.ungroupedMeldCount} 张未成组）
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    已识别 <strong>{lastResult.detections.length}</strong> 张牌
                    {lastResult.detections.length === 0 && '（可点击下方 + 手动点牌）'}
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => setShowOverlay((v) => !v)}
                className="text-[#0f4c3a] font-medium hover:underline cursor-pointer shrink-0 ml-2"
              >
                {showOverlay ? '收起照片' : '查看标注照片'}
              </button>
            </div>

            {showOverlay && (
              <div className="relative mt-2 rounded-xl overflow-hidden bg-black/5 border border-[#e2dccb]">
                <img
                  src={lastResult.imageUrl}
                  alt="识别照片"
                  className="w-full h-auto block max-h-64 object-contain mx-auto"
                />
                <svg
                  viewBox={`0 0 ${lastResult.origWidth} ${lastResult.origHeight}`}
                  preserveAspectRatio="xMidYMid meet"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {lastResult.guidedBoxes && (
                    <>
                      <rect
                        x={lastResult.guidedBoxes.melds.x * lastResult.origWidth}
                        y={lastResult.guidedBoxes.melds.y * lastResult.origHeight}
                        width={lastResult.guidedBoxes.melds.w * lastResult.origWidth}
                        height={lastResult.guidedBoxes.melds.h * lastResult.origHeight}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={Math.max(2, lastResult.origWidth * 0.003)}
                        strokeDasharray="10 6"
                        rx={8}
                      />
                      <rect
                        x={lastResult.guidedBoxes.hand.x * lastResult.origWidth}
                        y={lastResult.guidedBoxes.hand.y * lastResult.origHeight}
                        width={lastResult.guidedBoxes.hand.w * lastResult.origWidth}
                        height={lastResult.guidedBoxes.hand.h * lastResult.origHeight}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth={Math.max(2, lastResult.origWidth * 0.003)}
                        strokeDasharray="10 6"
                        rx={8}
                      />
                    </>
                  )}

                  {lastResult.guidedBoxes ? (
                    <>
                      {renderDetectionBoxes(
                        lastResult.meldDetections,
                        lastResult.origWidth,
                        '#d97706'
                      )}
                      {renderDetectionBoxes(
                        lastResult.handDetections,
                        lastResult.origWidth,
                        '#10b981'
                      )}
                    </>
                  ) : (
                    renderDetectionBoxes(
                      lastResult.detections,
                      lastResult.origWidth,
                      '#10b981'
                    )
                  )}
                </svg>
              </div>
            )}
          </div>
        )}
      </section>

      {cameraOpen && (
        <CameraModal
          onCapture={(canvas, url) => void handleGuidedCapture(canvas, url)}
          onAlbumFallback={() => albumInputRef.current?.click()}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </>
  );
};
