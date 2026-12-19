import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera, ImagePlus, RefreshCw, ScanBarcode, SwitchCamera, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  acquireCameraStream,
  CameraFacingMode,
  describeCameraError,
  listCameraDevices,
} from '../../utils/camera';
import { normalizeArabicDigits } from '../../utils/numbers';

interface SupplementBarcodeScannerModalProps {
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

const SUPPORTED_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF,
  BarcodeFormat.QR_CODE,
];

const NATIVE_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'qr_code',
];

type NativeBarcodeDetectorInstance = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

function createNativeBarcodeDetector(): NativeBarcodeDetectorInstance | null {
  try {
    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetectorInstance;
      }
    ).BarcodeDetector;
    if (typeof DetectorCtor !== 'function') return null;
    return new DetectorCtor({ formats: NATIVE_BARCODE_FORMATS });
  } catch {
    return null;
  }
}

function cleanBarcodeValue(raw: string): string {
  return normalizeArabicDigits(raw || '')
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 64);
}

export const SupplementBarcodeScannerModal: React.FC<SupplementBarcodeScannerModalProps> = ({
  onClose,
  onDetected,
}) => {
  const { language, t, showToast } = useApp();
  const isAr = language === 'ar';

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const timerRef = useRef<number | null>(null);
  const handledRef = useRef(false);
  const mountedRef = useRef(true);
  const startTokenRef = useRef(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');

  const stopScanner = () => {
    startTokenRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      controlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video && video.srcObject) {
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
    }
  };

  const handleScanSuccess = (rawText: string) => {
    if (handledRef.current) return;
    const cleaned = cleanBarcodeValue(rawText);
    if (!cleaned) return;
    handledRef.current = true;
    stopScanner();
    onDetected(cleaned);
  };

  const createReader = () => {
    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
    hints.set(DecodeHintType.TRY_HARDER, true);
    return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 180 });
  };

  const startScanner = async (targetFacing: CameraFacingMode = facingMode) => {
    stopScanner();
    const myToken = ++startTokenRef.current;
    setCameraError(null);
    handledRef.current = false;

    const video = videoRef.current;
    if (!video) return;

    try {
      const stream = await acquireCameraStream(targetFacing);
      if (!mountedRef.current || myToken !== startTokenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      video.srcObject = stream;
      await video.play().catch(() => {});

      if (!mountedRef.current || myToken !== startTokenRef.current) {
        stopScanner();
        return;
      }

      setCameraActive(true);
      void listCameraDevices().then((devices) => {
        if (mountedRef.current && devices.length > 1) {
          setCanSwitchCamera(true);
        }
      });

      const nativeDetector = createNativeBarcodeDetector();
      const zxingReader = createReader();

      const scanLoop = async () => {
        if (
          !mountedRef.current ||
          myToken !== startTokenRef.current ||
          handledRef.current ||
          !videoRef.current
        ) {
          return;
        }
        const v = videoRef.current;
        if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          const canvas = canvasRef.current || document.createElement('canvas');
          canvasRef.current = canvas;
          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight));
          const targetW = Math.max(1, Math.round(v.videoWidth * scale));
          const targetH = Math.max(1, Math.round(v.videoHeight * scale));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, targetW, targetH);
            if (nativeDetector) {
              try {
                const found = await nativeDetector.detect(canvas);
                const val = found.find((item) => item.rawValue?.trim())?.rawValue;
                if (val && myToken === startTokenRef.current && !handledRef.current) {
                  handleScanSuccess(val);
                  return;
                }
              } catch {
                // Fall back to ZXing on this frame
              }
            }
            try {
              const result = zxingReader.decodeFromCanvas(canvas);
              if (result?.getText() && myToken === startTokenRef.current && !handledRef.current) {
                handleScanSuccess(result.getText());
                return;
              }
            } catch {
              // No barcode in current frame — keep scanning
            }
          }
        }
        if (mountedRef.current && myToken === startTokenRef.current && !handledRef.current) {
          timerRef.current = window.setTimeout(() => void scanLoop(), 160);
        }
      };

      timerRef.current = window.setTimeout(() => void scanLoop(), 120);
    } catch (err) {
      if (myToken !== startTokenRef.current) return;
      stopScanner();
      if (mountedRef.current) {
        setCameraError(describeCameraError(err, isAr));
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void startScanner('environment');
    return () => {
      mountedRef.current = false;
      stopScanner();
    };
  }, []);

  const handleToggleCamera = () => {
    const next: CameraFacingMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startScanner(next);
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
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const nativeDetector = createNativeBarcodeDetector();
        if (nativeDetector) {
          try {
            const found = await nativeDetector.detect(canvas);
            const val = found.find((item) => item.rawValue?.trim())?.rawValue;
            if (val) {
              handleScanSuccess(val);
              return;
            }
          } catch {
            // Fall through to ZXing
          }
        }
        try {
          const reader = createReader();
          const result = reader.decodeFromCanvas(canvas);
          if (result?.getText()) {
            handleScanSuccess(result.getText());
            return;
          }
        } catch {
          // Fall through to decodeFromImageUrl
        }
      }

      const reader = createReader();
      const result = await reader.decodeFromImageUrl(url);
      if (result?.getText()) {
        handleScanSuccess(result.getText());
        return;
      }
      showToast(
        isAr ? 'لم يتم العثور على باركود واضح في هذه الصورة' : 'No clear barcode found in that image',
        'error'
      );
    } catch {
      showToast(
        isAr ? 'لم يتم العثور على باركود واضح في هذه الصورة' : 'No clear barcode found in that image',
        'error'
      );
    } finally {
      URL.revokeObjectURL(url);
      e.target.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanBarcodeValue(manualBarcode);
    if (!cleaned) return;
    handleScanSuccess(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        stopScanner();
        onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] rounded-2xl shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                {isAr ? 'مسح باركود المكمل' : 'Scan Supplement Barcode'}
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {isAr
                  ? 'امسح باركود العلبة أو اكتب الرقم التسلسلي لجلب صورة المنتج ومعلوماته وتحديد السعر'
                  : 'Scan product barcode or type serial number to fetch its photo & info and set price'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] w-full flex items-center justify-center border border-neutral-800">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
              cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />

          {cameraActive && (
            <>
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-64 h-36 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] flex items-center justify-center">
                  <div className="w-52 h-0.5 bg-emerald-400/80" />
                </div>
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
                  onClick={() => void startScanner(facingMode)}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isAr ? 'إعادة المحاولة' : 'Retry Camera'}
                </button>
              )}
            </div>
          )}
        </div>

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

        <form
          onSubmit={handleManualSubmit}
          className="flex items-center gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800"
        >
          <input
            type="text"
            value={manualBarcode}
            onChange={(e) => setManualBarcode(e.target.value)}
            placeholder={isAr ? 'أو اكتب الرقم التسلسلي / الباركود...' : 'Or type serial / barcode...'}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={!manualBarcode.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {isAr ? 'جلب المنتج' : 'Lookup'}
          </button>
        </form>
      </div>
    </div>
  );
};
