import React, { useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ExerciseDetailView } from './ExerciseDetailView';

export const ExerciseQuickDetailModal: React.FC = () => {
  const {
    allExercises,
    previewExerciseId,
    openExercisePreview,
    closeExercisePreview,
    registerBackHandler,
    t,
  } = useApp();

  const exercise = useMemo(
    () => (previewExerciseId ? allExercises.find((e) => e.id === previewExerciseId) ?? null : null),
    [allExercises, previewExerciseId]
  );

  useEffect(() => {
    if (!previewExerciseId) return;
    const unreg = registerBackHandler(closeExercisePreview);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeExercisePreview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewExerciseId, closeExercisePreview, registerBackHandler]);

  return (
    <AnimatePresence>
      {exercise && (
        <motion.div
          key="exercise-quick-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          onClick={closeExercisePreview}
          className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
        >
          <motion.div
            key={exercise.id}
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl max-h-[90vh] bg-neutral-50 dark:bg-[#0D0F12] border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            <button
              type="button"
              onClick={closeExercisePreview}
              aria-label={t.common.close}
              className="flex absolute top-3.5 end-3.5 z-10 min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-white/95 dark:bg-[#17171A]/95 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-white shadow-sm cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <ExerciseDetailView
                exercise={exercise}
                onBack={closeExercisePreview}
                onSelectExercise={(id) => openExercisePreview(id)}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
