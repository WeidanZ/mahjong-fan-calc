import React, { useEffect, useRef, useState } from 'react';
import {
  HAND_GUIDE_BOX,
  MELDS_GUIDE_BOX,
  NormalizedBox,
  computeObjectCoverCrop,
} from '../vision/guideBoxes';

interface CameraModalProps {
  onCapture: (canvas: HTMLCanvasElement, imageUrl: string) => void;
  onAlbumFallback: () => void;
  onClose: () => void;
}

interface TorchTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface TorchConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
  focusMode?: string;
}

function GuideBoxOverlay({
  box,
  label,
  borderColor,
  badgeBg,
}: {
  box: NormalizedBox;
  label: string;
  borderColor: string;
  badgeBg: string;
}) {
  return (
    <div
      style={{
        left: `${box.x * 100}%`,
        top: `${box.y * 100}%`,
        width: `${box.w * 100}%`,
        height: `${box.h * 100}%`,
      }}
      className={`absolute rounded-xl border-2 border-dashed ${borderColor} shadow-[0_0_0_9999px_rgba(0,0,0,0.08)] pointer-events-none`}
    >
      <span
        className={`inline-block -translate-y-1/2 ml-2.5 px-2 py-0.5 rounded-full text-[11px] font-bold text-white shadow ${badgeBg}`}
      >
        {label}
      </span>
    </div>
  );
}

export const CameraModal: React.FC<CameraModalProps> = ({
  onCapture,
  onAlbumFallback,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchNotice, setTorchNotice] = useState<string | null>(null);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 800,
    h: typeof window !== 'undefined' ? window.innerHeight : 600,
  }));

  useEffect(() => {
    const updateViewport = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    // Best-effort landscape orientation lock (supported on Android Chrome PWA; no-op on iOS Safari)
    const orientation = screen.orientation as unknown as {
      lock?: (mode: string) => Promise<void>;
      unlock?: () => void;
    };
    orientation?.lock?.('landscape')?.catch(() => {});

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('当前浏览器不支持实时取景，请使用相册选图或系统相机');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track?.applyConstraints) {
          track
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as TorchConstraintSet],
            })
            .catch(() => {});
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
          setReady(true);
        }
      } catch {
        setCameraError('无法打开后置摄像头，请检查相机权限或改用相册选图');
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      const tracks = streamRef.current?.getTracks() ?? [];
      for (const t of tracks) {
        if (t.kind === 'video' && 'applyConstraints' in t) {
          (t as MediaStreamTrack)
            .applyConstraints({ advanced: [{ torch: false } as TorchConstraintSet] })
            .catch(() => {});
        }
        t.stop();
      }
      streamRef.current = null;
      try {
        orientation?.unlock?.();
      } catch {
        // Ignore unlock errors
      }
    };
  }, []);

  const showTorchNotice = (msg: string) => {
    setTorchNotice(msg);
    setTimeout(() => {
      setTorchNotice((prev) => (prev === msg ? null : prev));
    }, 2500);
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const caps = (track.getCapabilities?.() ?? {}) as TorchTrackCapabilities;
    if (caps.torch === false || (!('torch' in caps) && typeof track.getCapabilities === 'function')) {
      showTorchNotice('当前浏览器不支持网页闪光灯');
      return;
    }
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as TorchConstraintSet],
      });
      setTorchOn(next);
    } catch {
      showTorchNotice('当前设备或浏览器不支持控制闪光灯');
    }
  };

  const isLandscape = viewport.w >= viewport.h;
  const railSize = 92; // px width of shutter rail in landscape

  // Preview area dimensions in physical screen coordinates
  const screenPreviewW = isLandscape ? Math.max(1, viewport.w - railSize) : viewport.w;
  const screenPreviewH = isLandscape ? viewport.h : Math.max(1, viewport.h - railSize);

  const handleShutter = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0 || capturing) {
      return;
    }
    setCapturing(true);
    try {
      const { sx, sy, sw, sh } = computeObjectCoverCrop(
        video.videoWidth,
        video.videoHeight,
        screenPreviewW,
        screenPreviewH
      );

      const needRotate90 = !isLandscape && video.videoHeight > video.videoWidth;
      // Target upright landscape dimensions
      const logicalW = isLandscape ? screenPreviewW : screenPreviewH;
      const logicalH = isLandscape ? screenPreviewH : screenPreviewW;
      const scaleOut = Math.min(1, 1600 / Math.max(logicalW, logicalH));
      const outW = Math.max(1, Math.round((needRotate90 ? sh : sw) * Math.min(1, 1600 / (needRotate90 ? sh : sw))));
      const outH = Math.max(1, Math.round(outW * (logicalH / logicalW)));
      void scaleOut;

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas 2D 不可用');
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (needRotate90) {
        // Portrait-locked stream: rotate -90 deg so camera-on-left view becomes upright landscape
        ctx.save();
        ctx.translate(0, outH);
        ctx.rotate(-Math.PI / 2);
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outH, outW);
        ctx.restore();
      } else {
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      const imageUrl = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/jpeg', 0.92);
      onCapture(canvas, imageUrl);
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black select-none overflow-hidden">
      {/* Unrotated video element occupying exact preview area in screen coordinates */}
      <div
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          width: `${screenPreviewW}px`,
          height: `${screenPreviewH}px`,
        }}
        className="bg-black overflow-hidden"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="w-full h-full object-cover"
        />
      </div>

      {/* Landscape UI layer (rotated +90deg if viewport is portrait-locked) */}
      <div
        style={
          isLandscape
            ? { position: 'fixed', inset: 0 }
            : {
                position: 'fixed',
                left: '50%',
                top: '50%',
                width: `${viewport.h}px`,
                height: `${viewport.w}px`,
                transform: 'translate(-50%, -50%) rotate(90deg)',
              }
        }
        className="flex flex-row pointer-events-none"
      >
        {/* Guide boxes over video preview */}
        <div className="relative flex-1 h-full pointer-events-none">
          {!cameraError && (
            <>
              <GuideBoxOverlay
                box={MELDS_GUIDE_BOX}
                label="上排：副露（吃 / 碰 / 杠，没有可留空）"
                borderColor="border-amber-300/95"
                badgeBg="bg-amber-600/90"
              />
              <GuideBoxOverlay
                box={HAND_GUIDE_BOX}
                label="下排：手牌（和牌张放最右）"
                borderColor="border-emerald-300/95"
                badgeBg="bg-[#0f4c3a]/95"
              />

              <div
                style={{
                  top: isLandscape
                    ? 'calc(env(safe-area-inset-top, 0px) + 8px)'
                    : 'calc(env(safe-area-inset-right, 0px) + 8px)',
                }}
                className="absolute right-3 px-2.5 py-1 rounded-full bg-black/55 text-white/95 text-[11px] font-medium backdrop-blur-xs"
              >
                {isLandscape
                  ? '对齐上下两排引导框后拍照'
                  : '请横握手机（镜头朝左），对齐两排引导框'}
              </div>

              {torchNotice && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-black/75 text-amber-200 text-xs font-medium shadow">
                  {torchNotice}
                </div>
              )}
            </>
          )}

          {cameraError && (
            <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-auto bg-black/85">
              <div className="max-w-xs rounded-2xl bg-[#1a2420] border border-white/15 p-4 text-center text-white space-y-3">
                <p className="text-sm font-medium">{cameraError}</p>
                <div className="flex gap-2 justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAlbumFallback();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-xs font-semibold cursor-pointer"
                  >
                    相册选图
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 rounded-xl bg-white/15 text-xs font-semibold cursor-pointer"
                  >
                    返回
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right-side shutter & controls rail */}
        <div
          style={{
            width: `${railSize}px`,
            paddingTop: isLandscape
              ? 'calc(env(safe-area-inset-top, 0px) + 20px)'
              : 'calc(env(safe-area-inset-right, 0px) + 20px)',
            paddingBottom: isLandscape
              ? 'calc(env(safe-area-inset-bottom, 0px) + 20px)'
              : 'calc(env(safe-area-inset-left, 0px) + 20px)',
          }}
          className="h-full bg-black/80 border-l border-white/10 flex flex-col items-center justify-between px-2 pointer-events-auto"
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
          >
            关闭
          </button>

          <button
            type="button"
            disabled={!ready || Boolean(cameraError)}
            onClick={() => void handleToggleTorch()}
            className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition disabled:opacity-40 cursor-pointer ${
              torchOn
                ? 'bg-amber-400 text-[#1a1d1a] shadow'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {torchOn ? '⚡ 闪光灯开' : '⚡ 闪光灯'}
          </button>

          <button
            type="button"
            disabled={!ready || capturing || Boolean(cameraError)}
            onClick={() => void handleShutter()}
            aria-label="拍照"
            className="w-16 h-16 rounded-full border-4 border-white flex items-center justify-center active:scale-95 transition disabled:opacity-40 cursor-pointer"
          >
            <span className="w-12 h-12 rounded-full bg-white block" />
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onAlbumFallback();
            }}
            className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
          >
            相册
          </button>
        </div>
      </div>
    </div>
  );
};
