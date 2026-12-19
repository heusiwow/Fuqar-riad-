import { Language } from '../types/ironlog';

const AUTH_ERROR_MAP: Record<string, { en: string; ar: string }> = {
  'auth/invalid-credential': {
    en: 'Incorrect email or password.',
    ar: 'البريد أو كلمة المرور غير صحيحة.',
  },
  'auth/wrong-password': {
    en: 'Incorrect password.',
    ar: 'كلمة المرور غير صحيحة.',
  },
  'auth/user-not-found': {
    en: 'No account found with this email.',
    ar: 'ماكو حساب بهذا البريد.',
  },
  'auth/email-already-in-use': {
    en: 'Email already registered.',
    ar: 'هذا البريد مسجّل مسبقاً.',
  },
  'auth/weak-password': {
    en: 'Use at least 6 characters.',
    ar: 'كلمة المرور قصيرة (6 أحرف على الأقل).',
  },
  'auth/invalid-email': {
    en: 'Enter a valid email address.',
    ar: 'أدخل بريداً إلكترونياً صحيحاً.',
  },
  'auth/too-many-requests': {
    en: 'Too many attempts. Wait a moment.',
    ar: 'محاولات كثيرة. انتظر شوية وجرّب مرة ثانية.',
  },
  'auth/network-request-failed': {
    en: 'Network error. Check your connection.',
    ar: 'مشكلة بالإنترنت. تأكد من الاتصال.',
  },
  'auth/popup-blocked': {
    en: 'Sign-in popup blocked. Allow popups.',
    ar: 'المتصفح حجب نافذة الدخول. اسمح بالنوافذ المنبثقة.',
  },
  'auth/operation-not-allowed': {
    en: 'Email/Password sign-in is disabled in Firebase Console. Use Google on web or Offline Mode.',
    ar: 'الدخول بالبريد غير مفعّل حالياً. استخدم Google أو وضع الجهاز.',
  },
  'auth/unauthorized-domain': {
    en: 'This domain is not authorized in Firebase Auth.',
    ar: 'هذا الرابط غير مضاف بنطاقات المصادقة المسموح بها.',
  },
  'auth/operation-not-supported-in-this-environment': {
    en: 'Google popup is not supported here. Open in Chrome or use email/offline mode.',
    ar: 'نافذة Google ما تشتغل بهذا المتصفح. افتحه بـ Chrome أو ادخل بالبريد.',
  },
  'auth/cancelled-popup-request': {
    en: 'Sign-in window cancelled. Tap once to try again.',
    ar: 'تم إلغاء نافذة الدخول. اضغط مرة وحدة.',
  },
  'auth/web-storage-unsupported': {
    en: 'Browser storage or cookies are blocked.',
    ar: 'تخزين المتصفح محجوب. فعّله أو استخدم البريد.',
  },
  'auth/invalid-action-code': {
    en: 'Invalid or already used link. Request a new one.',
    ar: 'الرابط منتهي أو مستخدم. اطلب رابطاً جديداً.',
  },
  'auth/expired-action-code': {
    en: 'This link has expired.',
    ar: 'انتهت صلاحية الرابط.',
  },
  'auth/account-exists-with-different-credential': {
    en: 'Account exists with a different sign-in method.',
    ar: 'هذا البريد مربوط بطريقة دخول ثانية.',
  },
  'auth/internal-error': {
    en: 'Temporary auth error. Retry or use Chrome.',
    ar: 'خطأ مؤقت بالدخول. أعد المحاولة أو افتحه بـ Chrome.',
  },
  'auth/requires-recent-login': {
    en: 'Please sign out and sign back in first.',
    ar: 'سجّل خروج وارجع ادخل أولاً.',
  },
  'auth/user-disabled': {
    en: 'This account has been disabled.',
    ar: 'هذا الحساب معطّل.',
  },
  'auth/popup-closed-by-user': {
    en: 'Google sign-in was closed before completion.',
    ar: 'تم إغلاق نافذة Google قبل إكمال الدخول.',
  },
};

const APP_MESSAGE_MAP: { match: string; en: string; ar: string }[] = [
  {
    match: 'OUTSIDE_IRAQ_BOUNDS',
    en: 'Location is outside Iraq. This app covers Iraq gyms only.',
    ar: 'الموقع خارج العراق. التطبيق مخصص لقاعات العراق فقط.',
  },
  {
    match: 'PASSWORD_REQUIRED',
    en: 'Enter your current password to confirm.',
    ar: 'أدخل كلمة المرور الحالية للتأكيد.',
  },
  {
    match: 'OFFLINE_DELETE_UNAVAILABLE',
    en: 'Internet required to delete a cloud account.',
    ar: 'لازم يتوفر إنترنت لحذف الحساب.',
  },
  {
    match: 'Invalid invite code',
    en: 'Invalid invite code.',
    ar: 'رمز الدعوة غير صحيح.',
  },
  {
    match: 'Invite code not found',
    en: 'Invite code not found. Double-check the code.',
    ar: 'رمز الدعوة غير موجود. تأكد منه.',
  },
  {
    match: 'Invite code has already been used',
    en: 'This invite code has already been used.',
    ar: 'هذا الرمز مستخدم من قبل.',
  },
  {
    match: 'GEMINI_API_KEY is not configured',
    en: 'AI service is not configured on this server.',
    ar: 'خدمة المساعد غير مهيأة حالياً.',
  },
  {
    match: 'No coach program selected',
    en: 'Select a training program first.',
    ar: 'اختر برنامجاً أولاً.',
  },
  {
    match: 'temporarily busy',
    en: 'Service is busy. Try again in a few seconds.',
    ar: 'الخدمة عليها ضغط حالياً. أعد المحاولة بعد ثواني.',
  },
  {
    match: 'high demand',
    en: 'Service is busy. Try again in a few seconds.',
    ar: 'الخدمة عليها ضغط حالياً. أعد المحاولة بعد ثواني.',
  },
  {
    match: 'timed out',
    en: 'Request took too long. Please try again.',
    ar: 'الرد تأخر أكثر من اللازم. جرّب مرة ثانية.',
  },
  {
    match: 'AbortError',
    en: 'Request took too long. Please try again.',
    ar: 'الرد تأخر أكثر من اللازم. جرّب مرة ثانية.',
  },
  {
    match: 'Cannot link to your own invite code',
    en: 'Switch to Athlete mode or use another account.',
    ar: 'ما تكدر تربط حسابك برمزك الخاص. بدّل لوضع اللاعب.',
  },
];

export function formatAppError(err: unknown, language: Language, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  if (code && AUTH_ERROR_MAP[code]) {
    return AUTH_ERROR_MAP[code][language];
  }

  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';

  if (rawMsg) {
    for (const key of Object.keys(AUTH_ERROR_MAP)) {
      if (rawMsg.includes(key)) {
        return AUTH_ERROR_MAP[key][language];
      }
    }
    for (const item of APP_MESSAGE_MAP) {
      if (rawMsg.includes(item.match)) {
        return language === 'ar' ? item.ar : item.en;
      }
    }
    // If Arabic UI is active and raw error is purely ASCII English technical text, show friendly fallback
    if (language === 'ar' && /^[\x00-\x7F\s]+$/.test(rawMsg)) {
      return fallback;
    }
    return rawMsg;
  }

  return fallback;
}
