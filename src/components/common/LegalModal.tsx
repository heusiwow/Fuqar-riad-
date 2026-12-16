import React, { useState } from 'react';
import { FileText, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export type LegalTab = 'privacy' | 'terms';

interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ open, initialTab = 'privacy', onClose }) => {
  const { language, t } = useApp();
  const [tab, setTab] = useState<LegalTab>(initialTab);
  const isAr = language === 'ar';

  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] flex flex-col bg-white dark:bg-[#17171A] border border-neutral-200/85 dark:border-[#CFAF6B]/20 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
              {tab === 'privacy' ? <ShieldCheck className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold">
                {tab === 'privacy'
                  ? isAr
                    ? 'سياسة الخصوصية وحماية البيانات'
                    : 'Privacy Policy'
                  : isAr
                    ? 'شروط الاستخدام وإخلاء المسؤولية'
                    : 'Terms of Use & Disclaimer'}
              </h3>
              <p className="text-[11px] text-neutral-500">
                {isAr ? 'منصة FORM للتدريب وإدارة القاعات الرياضية' : 'FORM Fitness & Gym Coaching Platform'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-1.5 border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'privacy'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-100 dark:bg-[#0F0F11] text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
          </button>
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'terms'
                ? 'bg-emerald-600 text-white'
                : 'bg-neutral-100 dark:bg-[#0F0F11] text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {isAr ? 'شروط الاستخدام' : 'Terms of Use'}
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
          {tab === 'privacy' ? (
            isAr ? (
              <>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">١. ملكية وخصوصية بياناتك</h4>
                  <p>
                    تبقى جميع بيانات التمارين، البرامج، قياسات الجسم، الصور الخاصة، والرسائل مملوكة بالكامل لصاحب الحساب. لا يتم بيع بيانات المستخدمين أو مشاركتها مع أي أطراف إعلانية خارجية.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">٢. خصوصية القاعات والربط عبر الباركود</h4>
                  <p>
                    كل قاعة أو كابتن يملك متجراً خاصاً به وسجلات اشتراكات معزولة تماماً. لا يظهر متجر «المكملات المتاحة» أو كورسات القاعة للاعب إلا بعد قيام اللاعب بمسح باركود الكابتن الخاص بتلك القاعة، ويمكنه إلغاء الربط في أي وقت من الإعدادات.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">٣. الكاميرا والتخزين دون اتصال</h4>
                  <p>
                    تُستخدم الكاميرا حصرياً عند طلب المستخدم لمسح رمز QR الخاص بالكابتن أو مسح باركود المكملات، ولا يتم التقاط أو حفظ أي صور من الماسح تلقائياً. عند تفعيل العمل دون اتصال، تُحفظ بياناتك محلياً على جهازك وتتم مزامنتها فور توفر الإنترنت.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">٤. الموقع الجغرافي وخرائط Google</h4>
                  <p>
                    يُطلب إذن الموقع الجغرافي بموافقة صريحة وقابلة للإلغاء في أي وقت من إعدادات المتصفح أو الجهاز لعرض أقرب القاعات الرياضية المسجلة على الخريطة. يدمج التطبيق ميزات خرائط Google وتخضع بيانات الخرائط لـ{' '}
                    <a
                      href="https://policies.google.com/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 dark:text-emerald-400 underline"
                    >
                      سياسة خصوصية Google
                    </a>
                    .
                  </p>
                </section>
              </>
            ) : (
              <>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">1. Data Ownership & Privacy</h4>
                  <p>
                    Your workout logs, programs, body measurements, private progress photos, and coaching messages belong exclusively to you. We never sell or share user data with third-party advertisers.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">2. Gym Isolation & Coach QR Linking</h4>
                  <p>
                    Each gym/coach operates an isolated supplement store and membership ledger. Athletes only see a gym’s Available Supplements store and assigned programs after scanning that coach’s QR code, and may unlink at any time in Settings.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">3. Camera & Offline Storage</h4>
                  <p>
                    Camera access is used solely on demand for scanning Coach QR codes and supplement product barcodes. Offline data is stored locally on your device and synced automatically once connectivity resumes.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h4 className="font-bold text-neutral-900 dark:text-white">4. Location & Google Maps</h4>
                  <p>
                    Location access requires your explicit, revocable consent (changeable anytime in browser or device settings) to sort nearby supported gyms. This app integrates Google Maps features subject to the{' '}
                    <a
                      href="https://policies.google.com/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 dark:text-emerald-400 underline"
                    >
                      Google Privacy Policy
                    </a>
                    .
                  </p>
                </section>
              </>
            )
          ) : isAr ? (
            <>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">١. نطاق الاستخدام</h4>
                <p>
                  منصة FORM مخصصة لتنظيم التمارين الرياضية، متابعة الأداء، إدارة الكورسات، واشتراكات ومتاجر القاعات الرياضية بصورة منظمة وآمنة.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">٢. إخلاء المسؤولية الصحية</h4>
                <p>
                  جميع البرامج التدريبية، شروحات التمارين، واقتراحات المساعد الذكي هي أدوات إرشادية وتدريبية فقط ولا تغني عن الاستشارة الطبية المتخصصة. استشر طبيباً أو مختصاً قبل البدء بأي مجهود بدني شاق أو في حال وجود إصابة.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">٣. مسؤولية إدارة القاعة والمكملات</h4>
                <p>
                  يتحمل مدرب أو مدير كل قاعة مسؤولية دقة أسعار وتوفر المكملات المسجلة في متجره الخاص وصلاحية اشتراكات لاعبيه وتحديث تواريخ التجديد.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">٤. شروط خرائط Google</h4>
                <p>
                  يدمج هذا التطبيق ميزات خرائط Google؛ وباستخدامك للخرائط داخل التطبيق فإنك توافق على الالتزام بـ{' '}
                  <a
                    href="https://maps.google.com/help/terms_maps/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-600 dark:text-emerald-400 underline"
                  >
                    شروط الخدمة الإضافية للمستخدم النهائي لخرائط Google
                  </a>
                  .
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">1. Acceptable Use</h4>
                <p>
                  FORM is built for resistance-training logging, program management, coach-athlete communication, and gym membership/supplement inventory organization.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">2. Training & Health Disclaimer</h4>
                <p>
                  All workout templates, biomechanics guides, and AI assistant responses are educational coaching tools and do not constitute medical advice. Consult a qualified physician if you have injuries or medical conditions.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">3. Gym Store & Membership Accuracy</h4>
                <p>
                  Each gym coach or administrator is solely responsible for the accuracy of supplement stock, pricing, and athlete membership expiration dates recorded under their gym account.
                </p>
              </section>
              <section className="space-y-1.5">
                <h4 className="font-bold text-neutral-900 dark:text-white">4. Google Maps Integration</h4>
                <p>
                  This application integrates Google Maps features. By using the in-app maps, you agree to be bound by the{' '}
                  <a
                    href="https://maps.google.com/help/terms_maps/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-600 dark:text-emerald-400 underline"
                  >
                    Google Maps/Google Earth Additional Terms of Service
                  </a>
                  .
                </p>
              </section>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    </div>
  );
};
