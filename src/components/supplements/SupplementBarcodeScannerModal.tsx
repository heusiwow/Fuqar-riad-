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

function cleanBarcodeValue(raw: string): string {
  return (raw || '').trim().slice(0, 64);
}

export const SupplementBarcodeScannerModal: React.FC<SupplementBarcodeScannerModalProps> = ({
  onClose,
  onDetected,
}) => {
  const { language, t, showToast } = useApp();
  const isAr = language === 'ar';

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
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

      const reader = createReader();
      const controls = await reader.decodeFromStream(stream, video, (result) => {
        if (result && !handledRef.current && myToken === startTokenRef.current) {
          handleScanSuccess(result.getText());
        }
      });

      if (!mountedRef.current || myToken !== startTokenRef.current) {
        try {
          controls.stop();
        } catch {
          // Ignore stop errors
        }
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      await video.play().catch(() => {});
      controlsRef.current = controls;
      setCameraActive(true);
      void listCameraDevices().then((devices) => {
        if (mountedRef.current && devices.length > 1) {
          setCanSwitchCamera(true);
        }
      });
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
