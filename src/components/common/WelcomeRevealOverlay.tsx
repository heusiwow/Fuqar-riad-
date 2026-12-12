import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BrandLogo, BrandMark } from './BrandLogo';

const SESSION_WELCOME_KEY = 'form_welcome_revealed_v4';

type RevealStage = 'standby' | 'igniting' | 'welcome';

interface WelcomeRevealOverlayProps {
  forceOpen?: boolean;
  onClosed?: () => void;
}

function playSoftStartTone() {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(16);
    }
  } catch {
    // Ignore unsupported vibration
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(293.66, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);
  } catch {
    // Ignore blocked audio context
  }
}

export const WelcomeRevealOverlay: React.FC<WelcomeRevealOverlayProps> = ({
  forceOpen = false,
  onClosed,
}) => {
  const {
    firebaseUser,
    profile,
    isCoach,
    language,
    dataLoading,
    registerBackHandler,
  } = useApp();

  const [visible, setVisible] = useState<boolean>(() => {
    if (forceOpen) return true;
    try {
      return sessionStorage.getItem(SESSION_WELCOME_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [stage, setStage] = useState<RevealStage>('standby');
  const [paused, setPaused] = useState(false);
  const ignitionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (forceOpen) {
      setStage('standby');
      setVisible(true);
    }
  }, [forceOpen]);

  useEffect(() => {
    return () => {
      if (ignitionTimerRef.current !== null) {
        window.clearTimeout(ignitionTimerRef.current);
      }
    };
  }, []);

  const dismiss = useCallback(() => {
    if (ignitionTimerRef.current !== null) {
      window.clearTimeout(ignitionTimerRef.current);
      ignitionTimerRef.current = null;
    }
    try {
      sessionStorage.setItem(SESSION_WELCOME_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setVisible(false);
    onClosed?.();
  }, [onClosed]);

  const triggerStart = useCallback(() => {
    if (stage !== 'standby') return;
    setStage('igniting');
    playSoftStartTone();
    ignitionTimerRef.current = window.setTimeout(() => {
      setStage('welcome');
      ignitionTimerRef.current = null;
    }, 460);
  }, [stage]);

  useEffect(() => {
    if (!visible || dataLoading || stage !== 'welcome' || paused) return;
    const timer = window.setTimeout(() => {
      dismiss();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [visible, dataLoading, stage, paused, dismiss]);

  useEffect(() => {
    if (!visible || dataLoading) return;
    const unreg = registerBackHandler(dismiss);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismiss();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (stage === 'standby') {
          triggerStart();
        } else if (stage === 'welcome') {
          dismiss();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKey);
    };
  }, [visible, dataLoading, stage, triggerStart, dismiss, registerBackHandler]);

  const isAr = language === 'ar';
  const rawName =
    profile?.displayName?.trim() ||
    firebaseUser?.displayName?.trim() ||
    (isCoach ? (isAr ? 'كابتن' : 'Coach') : isAr ? 'بطل' : 'Athlete');
  const firstName = rawName.split(/\s+/)[0] || rawName;

  const greetingText = isCoach
    ? isAr
      ? `مرحباً مجدداً، كابتن ${firstName}`
      : `Welcome back, Coach ${firstName}`
    : isAr
      ? `مرحباً مجدداً، ${firstName}`
      : `Welcome back, ${firstName}`;

  const promptText = isCoach
    ? isAr
      ? 'جاهز تتابع لاعبيك اليوم؟'
      : 'Ready to coach your athletes today?'
    : isAr
      ? 'جاهز تبدأ التمرين؟'
      : 'Ready to start your workout?';

  const EnterArrow = isAr ? ArrowLeft : ArrowRight;
  const isIgniting = stage === 'igniting';

  return (
    <AnimatePresence>
      {visible && !dataLoading && (
        <motion.div
          key="form-welcome-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: 1.015,
            filter: 'blur(6px)',
            transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
          }}
          className="fixed inset-0 z-[90] flex items-center justify-center p-6 bg-[#0B0B0D]/96 backdrop-blur-2xl select-none overflow-hidden"
        >
          {/* Soft Champagne Gold Studio Glow */}
          <motion.div
            aria-hidden="true"
            animate={{
              opacity: isIgniting ? 0.3 : 0.14,
              scale: isIgniting ? 1.2 : 1,
            }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute w-[460px] h-[460px] rounded-full bg-[#CFAF69]/20 blur-[140px]"
          />

          <AnimatePresence mode="wait">
            {stage !== 'welcome' ? (
              <motion.div
                key="stage-start"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 1.04,
                  filter: 'blur(8px)',
                  transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] },
                }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="relative flex flex-col items-center text-center gap-10 max-w-xs w-full"
              >
                {/* Sculpted Gold Brand Monogram + FORM Wordmark */}
                <div className="dark flex flex-col items-center gap-3.5">
                  <BrandMark size="xl" />
                  <span
                    dir="ltr"
                    className="font-display font-bold text-xl tracking-[0.3em] text-[#F6F1E7]"
                  >
                    FORM
                  </span>
                </div>

                {/* Sleek Champagne-Gold Rim Start Button (Warm Ivory Tactile Pill/Orb) */}
                <div className="relative flex flex-col items-center gap-4">
                  <motion.button
                    type="button"
                    onClick={triggerStart}
                    whileHover={isIgniting ? undefined : { scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    aria-label={isAr ? 'ابدأ' : 'Start'}
                    className={`group relative min-w-[210px] min-h-[54px] px-8 rounded-full flex items-center justify-center gap-3 font-semibold transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CFAF69] focus-visible:ring-offset-4 focus-visible:ring-offset-[#0B0B0D] ${
                      isIgniting
                        ? 'bg-[#CFAF69] text-[#111113] shadow-[0_0_36px_rgba(207,175,105,0.45)]'
                        : 'bg-[#F5F0E6] text-[#111113] hover:bg-white shadow-[0_14px_34px_rgba(0,0,0,0.5)] border border-[#EAD7A4]/60'
                    }`}
                  >
                    <span className="text-sm font-bold tracking-wide">
                      {isIgniting ? (isAr ? 'أهلاً بك...' : 'Opening...') : isAr ? 'ابدأ' : 'Start'}
                    </span>
                    <EnterArrow className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
                  </motion.button>

                  <button
                    type="button"
                    onClick={dismiss}
                    className="min-h-[40px] px-4 text-xs text-[#9B9589] hover:text-[#F6F1E7] transition-colors cursor-pointer"
                  >
                    {isAr ? 'تخطي' : 'Skip'}
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="stage-welcome"
                initial={{ opacity: 0, y: 16, scale: 0.97, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                onClick={dismiss}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                className="relative w-full max-w-sm rounded-3xl border border-[#CFAF69]/25 bg-[#151518]/95 backdrop-blur-xl text-[#F6F1E7] px-7 py-9 shadow-[0_28px_72px_rgba(0,0,0,0.72)] text-center space-y-6 cursor-pointer overflow-hidden"
              >
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.65, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute top-0 inset-x-0 h-[1.5px] origin-center bg-gradient-to-r from-transparent via-[#CFAF69] to-transparent"
                />

                <div className="flex justify-center dark">
                  <BrandLogo size="sm" showWordmark={false} />
                </div>

                <div className="space-y-2">
                  <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#FAF7F0] leading-snug text-balance">
                    {greetingText}
                  </h1>
                  <p className="text-base text-[#C8C2B6] font-medium">
                    {promptText}
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      dismiss();
                    }}
                    className="w-full min-h-[46px] px-6 rounded-full bg-[#F5F0E6] hover:bg-white active:scale-[0.98] text-[#111113] text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <span>{isAr ? 'يلا نبدأ' : "Let's go"}</span>
                    <EnterArrow className="w-4 h-4" />
                  </button>

                  <div className="h-[2px] w-24 mx-auto rounded-full bg-white/10 overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: paused ? undefined : 1 }}
                      transition={{ duration: 4.3, ease: 'linear' }}
                      className="h-full w-full origin-left rtl:origin-right bg-[#CFAF69]"
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
