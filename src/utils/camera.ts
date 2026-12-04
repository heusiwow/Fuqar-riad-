export type CameraFacingMode = 'environment' | 'user';

export class CameraUnavailableError extends Error {
  constructor(message = 'Camera API unavailable') {
    super(message);
    this.name = 'CameraUnavailableError';
  }
}

function getErrorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    return String((err as { name?: unknown }).name || '');
  }
  return '';
}

function isPermissionError(name: string): boolean {
  return (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError'
  );
}

/**
 * Requests a camera MediaStream using a progressive constraint fallback chain so
 * desktop webcams, older Android WebViews, iOS Safari, and rear/front cameras
 * do not fail with OverconstrainedError.
 */
export async function acquireCameraStream(
  facingMode: CameraFacingMode = 'environment',
  deviceId?: string
): Promise<MediaStream> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new CameraUnavailableError();
  }

  const attempts: MediaStreamConstraints[] = deviceId
    ? [
        {
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        { video: { deviceId: { exact: deviceId } }, audio: false },
        { video: true, audio: false },
      ]
    : [
        {
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        { video: { facingMode: { ideal: facingMode } }, audio: false },
        { video: true, audio: false },
      ];

  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = getErrorName(err);
      if (isPermissionError(name)) {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('Unable to start camera stream');
}

export async function listCameraDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

export function describeCameraError(err: unknown, isAr: boolean): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return isAr
      ? 'تتطلب الكاميرا اتصالاً آمناً (HTTPS). يمكنك استخدام «التقاط بالكاميرا» أو اختيار صورة بدلاً من ذلك.'
      : 'Camera requires a secure HTTPS connection. You can use "Take Photo" or pick an image instead.';
  }

  const name = getErrorName(err);
  if (err instanceof CameraUnavailableError || name === 'CameraUnavailableError') {
    return isAr
      ? 'تشغيل البث المباشر غير متاح في هذا المتصفح، يمكنك استخدام «التقاط بالكاميرا» أو رفع صورة الباركود أو الإدخال اليدوي.'
      : 'Live camera preview is unavailable here. Use "Take Photo", upload an image, or enter the code manually.';
  }

  if (isPermissionError(name)) {
    return isAr
      ? 'تم رفض إذن الكاميرا. اسمح للتطبيق باستخدام الكاميرا من إعدادات المتصفح أو الهاتف، أو استخدم زر «التقاط بالكاميرا» أدناه.'
      : 'Camera permission was denied. Allow camera access in browser/app settings, or use "Take Photo" below.';
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return isAr
      ? 'لم يتم العثور على كاميرا متصلة بهذا الجهاز. يمكنك اختيار صورة الباركود أو إدخال الرمز يدوياً.'
      : 'No camera device found. You can pick a barcode image or enter the code manually.';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return isAr
      ? 'الكاميرا مستخدمة حالياً من تطبيق أو نافذة أخرى. أغلقه ثم اضغط إعادة المحاولة، أو استخدم «التقاط بالكاميرا».'
      : 'The camera is currently busy in another app or tab. Close it and retry, or use "Take Photo".';
  }

  return isAr
    ? 'تعذّر فتح الكاميرا المباشرة. تأكد من منح الإذن أو استخدم «التقاط بالكاميرا» أو الإدخال اليدوي.'
    : 'Could not start the live camera. Grant permission or use "Take Photo" or manual input.';
}
