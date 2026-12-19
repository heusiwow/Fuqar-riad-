import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImagePlus, QrCode, RefreshCw, SwitchCamera, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { claimCoachInviteCode, extractJoinCodeFromInput } from '../../services/firestoreService';
import {
  acquireCameraStream,
  CameraFacingMode,
  describeCameraError,
  listCameraDevices,
} from '../../utils/camera';
import { formatAppError } from '../../utils/errorMessages';

interface QrScannerModalProps {
  onClose: () => void;
  onSuccess?: (coachName: string) => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({ onClose, onSuccess }) => {
  const { firebaseUser, profile, language, t, clearPendingJoinCode, showToast } = useApp();
  const isAr = language === 'ar';

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const claimingRef = useRef(false);
  const mountedRef = useRef(true);
  const startTokenRef = useRef(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const stopCamera = () => {
    startTokenRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
    }
  };

  const handleDetectedRaw = async (rawValue: string) => {
    if (claimingRef.current || !firebaseUser) return;
    const extracted = extractJoinCodeFromInput(rawValue);
    if (!extracted || extracted.length < 4) return;

    claimingRef.current = true;
    setSubmitting(true);
    stopCamera();
    try {
      const link = await claimCoachInviteCode(
        firebaseUser.uid,
        profile?.displayName || (isAr ? 'رياضي' : 'Athlete'),
        extracted
      );
      clearPendingJoinCode();
      showToast(
        isAr
          ? `تم التسجيل بنجاح مع الكابتن ${link.coachName}`
          : `Registered directly with Coach ${link.coachName}`,
        'success'
      );
      onSuccess?.(link.coachName);
      onClose();
    } catch (err) {
      claimingRef.current = false;
      setSubmitting(false);
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    }
  };

  const startCamera = async (targetFacing: CameraFacingMode = facingMode) => {
    stopCamera();
    const myToken = ++startTokenRef.current;
    setCameraError(null);

    try {
      const stream = await acquireCameraStream(targetFacing);
      if (!mountedRef.current || myToken !== startTokenRef.current || !videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      await video.play().catch(() => {});

      if (!mountedRef.current || myToken !== startTokenRef.current) {
        stopCamera();
        return;
      }

      setCameraActive(true);
      void listCameraDevices().then((devices) => {
        if (mountedRef.current && devices.length > 1) {
          setCanSwitchCamera(true);
        }
      });

      const scanFrame = () => {
        if (
          !mountedRef.current ||
          myToken !== startTokenRef.current ||
          !videoRef.current ||
          !canvasRef.current ||
          claimingRef.current
        ) {
          return;
        }
        const v = videoRef.current;
        if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight));
          const targetW = Math.max(1, Math.round(v.videoWidth * scale));
          const targetH = Math.max(1, Math.round(v.videoHeight * scale));
          const canvas = canvasRef.current;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, targetW, targetH);
            const imageData = ctx.getImageData(0, 0, targetW, targetH);
            const result = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (result?.data) {
              void handleDetectedRaw(result.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      if (myToken !== startTokenRef.current) return;
      stopCamera();
      if (mountedRef.current) {
        setCameraError(describeCameraError(err, isAr));
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void startCamera('environment');
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, []);

  const handleToggleCamera = () => {
    const next: CameraFacingMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startCamera(next);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = url;
      });
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (result?.data) {
        await handleDetectedRaw(result.data);
      } else {
        showToast(
          isAr ? 'لم يتم العثور على باركود واضح في الصورة' : 'No valid QR code found in that image',
          'error'
        );
      }
    } catch {
      showToast(t.common.errorGeneric, 'error');
    } finally {
      URL.revokeObjectURL(url);
      e.target.value = '';
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = manualCode
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .trim();
    if (!normalized) return;
    const extracted = extractJoinCodeFromInput(normalized);
    if (!extracted || extracted.length < 4) {
      showToast(
        isAr ? 'رمز الدعوة غير صالح — أدخل رمزاً صحيحاً (مثل CAP-...)' : 'Invalid invite code — enter a valid code (e.g. CAP-...)',
        'error'
      );
      return;
    }
    await handleDetectedRaw(extracted);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.07] rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:shadow-none p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                {isAr ? 'مسح باركود الكابتن' : 'Scan Coach QR Code'}
              </h3>
              <p className="text-[11px] text-neutral-500">
                {isAr
                  ? 'وجّه الكاميرا نحو باركود القاعة للتسجيل المباشر'
                  : 'Point your camera at the coach’s QR poster to join instantly'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Camera Viewfinder (keep video mounted in layout without display:none) */}
        <div className="relative rounded-2xl overflow-hidden bg-black aspect-square max-h-[290px] w-full flex items-center justify-center border border-neutral-800">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
              cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraActive && (
            <>
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-48 h-48 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
              </div>
              {canSwitchCamera && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  title={isAr ? 'تبديل الكاميرا' : 'Switch camera'}
                  aria-label={isAr ? 'تبديل الكاميرا' : 'Switch camera'}
                  className="absolute top-3 end-3 z-10 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 flex items-center justify-center cursor-pointer"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          {!cameraActive && (
            <div className="relative z-10 p-5 text-center space-y-3 text-neutral-300">
              <Camera className="w-10 h-10 mx-auto text-emerald-400 opacity-80" />
              <p className="text-xs leading-relaxed">
                {cameraError || (isAr ? 'جاري تشغيل الكاميرا...' : 'Starting camera...')}
              </p>
              {cameraError && (
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isAr ? 'إعادة تشغيل الكاميرا' : 'Retry Camera'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Native Camera Photo Capture & Gallery Upload Fallbacks */}
        <div className="grid grid-cols-2 gap-2">
          <label className="min-h-[42px] px-3 rounded-xl border border-emerald-500/35 bg-emerald-500/8 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer text-center">
            <Camera className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'التقاط بالكاميرا' : 'Take Photo'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageUpload}
              className="hidden"
            />
          </label>
          <label className="min-h-[42px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer text-center">
            <ImagePlus className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{isAr ? 'من المعرض' : 'From Gallery'}</span>
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>
        </div>

        {/* Manual Code Input Fallback */}
        <form
          onSubmit={handleManualSubmit}
          className="flex items-center gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={isAr ? 'أو أدخل رمز الكابتن (مثال: CAP-...)' : 'Or type code (e.g. CAP-...)'}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs uppercase"
          />
          <button
            type="submit"
            disabled={submitting || !manualCode.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {submitting ? t.common.loading : isAr ? 'تسجيل' : 'Join'}
          </button>
        </form>
      </div>
    </div>
  );
};
