import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_TEXT = 'gemini-4-hydrogen';
const MODEL_FALLBACK = 'gemini-3.1-flash-lite';

function isTransientAiOverloadError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again later/i.test(raw);
}

function getHttpStatusForAiError(err: unknown): number {
  if (isTransientAiOverloadError(err)) return 503;
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (/400|INVALID_ARGUMENT/i.test(raw)) return 400;
  return 500;
}

function extractReadableAiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (isTransientAiOverloadError(err)) {
    return 'AI model is temporarily busy (high demand). Please try again in a few seconds.';
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return String(parsed.error.message);
  } catch {
    // Not raw JSON
  }
  return raw || fallback;
}

async function generateContentWithRetryFallback(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: MODEL_TEXT, delayMs: 0 },
    { model: MODEL_TEXT, delayMs: 450 },
    { model: MODEL_FALLBACK, delayMs: 900 },
    { model: MODEL_FALLBACK, delayMs: 1400 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
    }
    try {
      const response = await ai.models.generateContent({
        ...request,
        model: attempt.model,
      });
      return { response, model: attempt.model };
    } catch (error) {
      lastError = error;
      if (!isTransientAiOverloadError(error)) {
        throw error;
      }
    }
  }
  throw lastError;
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const STATIC_ALLOWED_ORIGINS = new Set<string>([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function normalizeOrigin(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
}

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(STATIC_ALLOWED_ORIGINS);
  const envUrls = [
    process.env.APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    ...(process.env.CORS_ORIGINS ?? '').split(','),
  ];
  for (const candidate of envUrls) {
    const normalized = normalizeOrigin(candidate);
    if (normalized) {
      allowed.add(normalized);
    }
  }
  return allowed;
}

function isOriginAllowed(originHeader: string, reqHostHeader: string | undefined, allowedOrigins: Set<string>): boolean {
  const normalizedOrigin = normalizeOrigin(originHeader);
  if (!normalizedOrigin) return false;
  if (allowedOrigins.has(normalizedOrigin)) return true;

  if (reqHostHeader) {
    try {
      const originHost = new URL(normalizedOrigin).host.toLowerCase();
      const firstReqHost = reqHostHeader.split(',')[0]?.trim().toLowerCase();
      if (firstReqHost && originHost === firstReqHost) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  const allowedOrigins = buildAllowedOrigins();
  app.use('/api', (req, res, next) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const requestHost =
      (typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'] : undefined) ??
      req.headers.host;

    res.setHeader('Vary', 'Origin');

    if (originHeader) {
      if (!isOriginAllowed(originHeader, requestHost, allowedOrigins)) {
        if (req.method === 'OPTIONS') {
          res.status(403).json({ error: 'Origin not allowed' });
          return;
        }
        next();
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  const findLocalApkPath = () => {
    const candidates = [
      path.join(__dirname, 'public', 'downloads', 'FORM.apk'),
      path.join(__dirname, 'dist', 'downloads', 'FORM.apk'),
      path.join(__dirname, 'public', 'downloads', 'APEX.apk'),
      path.join(__dirname, 'dist', 'downloads', 'APEX.apk'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  };

  const DEFAULT_FORM_APK_URL =
    'https://github.com/heusiwow/Fuqar-riad-/releases/download/latest-apk/FORM.apk';
  const LEGACY_APK_URL =
    'https://github.com/heusiwow/Fuqar-riad-/releases/download/latest-apk/APEX.apk';

  let cachedRemoteApkUrl: { url: string; checkedAt: number } | null = null;

  const resolveRemoteApkUrl = async (): Promise<string> => {
    const configured = (process.env.ANDROID_APK_URL || process.env.VITE_ANDROID_APK_URL || '').trim();
    if (configured) return configured;

    const now = Date.now();
    if (cachedRemoteApkUrl && now - cachedRemoteApkUrl.checkedAt < 5 * 60 * 1000) {
      return cachedRemoteApkUrl.url;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(DEFAULT_FORM_APK_URL, { method: 'HEAD', redirect: 'manual', signal: controller.signal });
      clearTimeout(timer);
      if (res.status >= 200 && res.status < 400) {
        cachedRemoteApkUrl = { url: DEFAULT_FORM_APK_URL, checkedAt: now };
        return DEFAULT_FORM_APK_URL;
      }
    } catch {
      // Fall through to legacy release asset URL
    }

    cachedRemoteApkUrl = { url: LEGACY_APK_URL, checkedAt: now };
    return LEGACY_APK_URL;
  };

  app.get('/api/apk-status', async (_req, res) => {
    const localApk = findLocalApkPath();
    if (localApk) {
      const stat = fs.statSync(localApk);
      res.json({
        available: true,
        url: '/downloads/FORM.apk',
        sizeBytes: stat.size,
      });
      return;
    }
    const remoteUrl = await resolveRemoteApkUrl();
    if (remoteUrl) {
      res.json({
        available: true,
        url: '/downloads/FORM.apk',
        sizeBytes: null,
      });
      return;
    }
    res.json({
      available: false,
      url: null,
      sizeBytes: null,
    });
  });

  app.get(['/downloads/FORM.apk', '/downloads/APEX.apk'], async (req, res) => {
    const requestedName = req.path.endsWith('APEX.apk') ? 'APEX.apk' : 'FORM.apk';
    const localApk = findLocalApkPath();
    if (localApk) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${requestedName}"`);
      res.sendFile(localApk);
      return;
    }
    const remoteUrl = await resolveRemoteApkUrl();
    if (remoteUrl) {
      res.redirect(302, remoteUrl);
      return;
    }
    res.status(404).json({ error: `${requestedName} is not uploaded yet.` });
  });

  // 1. AI Assistant Chat (Athlete or Coach, strictly grounded in supplied real context)
  app.post('/api/ai/chat', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server environment.',
      });
      return;
    }

    try {
      const {
        message,
        history = [],
        language = 'en',
        role = 'athlete',
        context = {},
      } = req.body ?? {};

      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const systemInstruction = `You are the FORM AI Training Assistant for a ${role === 'coach' ? 'professional strength & conditioning coach' : 'resistance-training athlete'}.
Respond in ${
        language === 'ar'
          ? 'authentic, idiomatic Modern Standard Arabic and widely recognized Arabic strength-training terminology (e.g., جولات، تكرارات، حجم تدريبي، استشفاء، تحكم بالنزول، تكرارات احتياطية، ضغط الصدر المستوي بالبار، القرفصاء الخلفية، الرفعة المميتة). Strictly avoid literal English-to-Arabic translations, dialectal slang, or awkward transliterations like بنش، سكوات، ديدلفت، أوفلاين، دروب ست، سوبر ست'
          : 'clear, professional English'
      }.

STRICT SCIENTIFIC & SAFETY RULES:
1. Only cite workout sessions, weights, reps, RPE/RIR, PRs, or trends that explicitly appear in the provided TRAINING_CONTEXT JSON. NEVER fabricate or hallucinate historical sessions or numbers.
2. Clearly distinguish direct observations from the logged data vs. general training assumptions or suggestions.
3. Never act as a medical doctor or diagnose injuries/medical conditions. If pain or injury is mentioned, advise consulting a qualified healthcare professional.
4. Never recommend reckless maximal lifts, dangerous volume spikes, or aggressive load jumps. If youth/young athlete status is indicated, emphasize qualified coaching supervision and technical mastery.
5. Keep RPE (1-10 perceived exertion) and RIR (Reps in Reserve) distinct and accurate; never treat them as identical metrics.
6. Format responses cleanly with short structured sections or bullet points. Keep answers practical and actionable.

TRAINING_CONTEXT:
${JSON.stringify(context).slice(0, 28000)}`;

      const recentHistory = Array.isArray(history)
        ? history.slice(-8).map((h: { role?: string; text?: string }) => ({
            role: h.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(h.text ?? '').slice(0, 2000) }],
          }))
        : [];

      const { response, model } = await generateContentWithRetryFallback(ai, {
        contents: [
          ...recentHistory,
          { role: 'user', parts: [{ text: message.slice(0, 3000) }] },
        ],
        config: {
          systemInstruction,
        },
      });

      res.json({
        reply: response.text ?? '',
        isAiGenerated: true,
        model,
      });
    } catch (error) {
      res.status(getHttpStatusForAiError(error)).json({ error: extractReadableAiError(error, 'AI generation failed') });
    }
  });

  // 2. AI Structured Program Generator (returns editable draft mapped to catalog exercises)
  app.post('/api/ai/generate-program', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server environment.',
      });
      return;
    }

    try {
      const {
        language = 'en',
        philosophy = 'hybrid',
        experienceLevel = 'intermediate',
        daysPerWeek = 4,
        durationWeeks = 8,
        goal = 'hypertrophy',
        equipment = ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
        preferences = '',
        avoidExercises = '',
        ageGroup = 'adult',
        catalogExercises = [],
      } = req.body ?? {};

      const safeDaysPerWeek = Math.max(1, Math.min(7, Math.round(Number(daysPerWeek) || 4)));
      const safeDurationWeeks = Math.max(1, Math.min(52, Math.round(Number(durationWeeks) || 8)));

      const compactCatalog = Array.isArray(catalogExercises)
        ? catalogExercises.slice(0, 80).map((e: Record<string, unknown>) => ({
            id: e.id,
            nameEn: e.nameEn,
            nameAr: e.nameAr,
            primaryMuscles: e.primaryMuscles,
            equipment: e.equipment,
            category: e.category,
          }))
        : [];

      const philosophyRule =
        philosophy === 'old_school'
          ? 'Old School Philosophy: prioritize foundational multi-joint barbell/dumbbell compounds first, focused 45-60 min routines, mind-muscle control, classic hypertrophy reps, and disciplined logbook progression—with zero unsafe maxing out.'
          : philosophy === 'modern'
            ? 'Modern Scientific Philosophy: optimize weekly effective sets per muscle (10-16 sets/wk), 1-3 RIR autoregulation, stable mechanical-tension profiles, and fatigue-to-stimulus efficiency.'
            : 'Hybrid System: anchor workouts with foundational heavy free-weight compounds (Old School discipline) followed by stable cable/machine hypertrophy accessories managed by RIR & fatigue limits (Modern Science).';

      const prompt = `Design an editable, safe ${safeDurationWeeks}-week resistance training program for a ${experienceLevel} athlete (${ageGroup}) training ${safeDaysPerWeek} days per week with primary goal "${goal}" under training philosophy "${philosophy}".
${philosophyRule}
Available equipment: ${Array.isArray(equipment) ? equipment.join(', ') : 'barbell, dumbbell'}.
Preferences: ${String(preferences || 'balanced full-musculature development').slice(0, 800)}.
Exercises to avoid / contraindications: ${String(avoidExercises || 'none specified').slice(0, 800)}.
Language for titles & guidance: ${
        language === 'ar'
          ? 'Arabic — use authentic, idiomatic Modern Standard Arabic strength & bodybuilding terminology (e.g., جولات، تكرارات، إحماء، استشفاء، التدرج التدريبي، أسبوع تخفيف الحمل). Never translate word-for-word and avoid slang or transliterations like بنش، سكوات، ديلود، أوفلاين.'
          : 'English'
      }.

Use ONLY exerciseId values from this catalog:
${JSON.stringify(compactCatalog)}

Create ${safeDaysPerWeek} distinct workout days (workoutDays) matching the weekly frequency, and map a 7-day schedule (dayIndex 0=Monday .. 6=Sunday) assigning each workout day to appropriate days with rest days in between. Include realistic sets (2-5), rep ranges, restSeconds (60-180), targetRpe (6.5-8.5 for general sets; moderate if beginner/youth), progressionApproach, and deloadGuidance. Keep load progression conservative and safe.`;

      const { response, model } = await generateContentWithRetryFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction:
            'You are an evidence-based strength and conditioning program architect who respects both exercise science and classic bodybuilding fundamentals. Return strict valid JSON matching the schema. Never prescribe reckless maximal loads or claim endorsement by external organizations.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              splitType: {
                type: Type.STRING,
                enum: ['push_pull_legs', 'upper_lower', 'full_body', 'bro_split', 'custom'],
              },
              durationWeeks: { type: Type.INTEGER },
              weeklyFrequency: { type: Type.INTEGER },
              intensityGuidance: { type: Type.STRING },
              progressionApproach: { type: Type.STRING },
              deloadGuidance: { type: Type.STRING },
              safetyNote: { type: Type.STRING },
              workoutDays: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayKey: { type: Type.STRING },
                    name: { type: Type.STRING },
                    description: { type: Type.STRING },
                    exercises: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          exerciseId: { type: Type.STRING },
                          sets: { type: Type.INTEGER },
                          targetRepsMin: { type: Type.INTEGER },
                          targetRepsMax: { type: Type.INTEGER },
                          restSeconds: { type: Type.INTEGER },
                          targetRpe: { type: Type.NUMBER },
                          notes: { type: Type.STRING },
                        },
                        required: ['exerciseId', 'sets', 'targetRepsMin', 'targetRepsMax', 'restSeconds'],
                      },
                    },
                  },
                  required: ['dayKey', 'name', 'exercises'],
                },
              },
              weeklySchedule: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayIndex: { type: Type.INTEGER },
                    isRestDay: { type: Type.BOOLEAN },
                    dayKey: { type: Type.STRING },
                  },
                  required: ['dayIndex', 'isRestDay'],
                },
              },
            },
            required: [
              'name',
              'splitType',
              'durationWeeks',
              'weeklyFrequency',
              'intensityGuidance',
              'progressionApproach',
              'deloadGuidance',
              'workoutDays',
              'weeklySchedule',
            ],
          },
        },
      });

      let parsed: unknown;
      try {
        parsed = JSON.parse((response.text ?? '{}').trim());
      } catch {
        res.status(502).json({ error: 'Received malformed AI program response. Please try again.' });
        return;
      }
      res.json({
        draft: parsed,
        isAiGenerated: true,
        model,
      });
    } catch (error) {
      res.status(getHttpStatusForAiError(error)).json({ error: extractReadableAiError(error, 'Program generation failed') });
    }
  });

  // 2B. AI Existing Program Modifier (preserves workout IDs & history, returns preview diff)
  app.post('/api/ai/modify-program', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server environment.',
      });
      return;
    }

    try {
      const {
        language = 'en',
        philosophy = 'hybrid',
        instruction = '',
        currentProgram = {},
        linkedWorkouts = [],
        catalogExercises = [],
      } = req.body ?? {};

      if (!instruction || typeof instruction !== 'string') {
        res.status(400).json({ error: 'Modification instruction is required.' });
        return;
      }

      const compactCatalog = Array.isArray(catalogExercises)
        ? catalogExercises.slice(0, 80).map((e: Record<string, unknown>) => ({
            id: e.id,
            nameEn: e.nameEn,
            nameAr: e.nameAr,
            primaryMuscles: e.primaryMuscles,
            equipment: e.equipment,
            category: e.category,
          }))
        : [];

      const prompt = `Modify the following existing FORM training program according to the user's request, without destroying unrelated structure.
User Request: "${instruction.slice(0, 1000)}"
Philosophy Lens: ${philosophy}
Language for output text: ${
        language === 'ar'
          ? 'Arabic — write all summaries, day titles, and exercise notes in fluent, natural Arabic resistance-training terminology.'
          : 'English'
      }.

CURRENT_PROGRAM:
${JSON.stringify(currentProgram).slice(0, 6000)}

LINKED_WORKOUTS:
${JSON.stringify(linkedWorkouts).slice(0, 12000)}

ALLOWED_CATALOG_EXERCISES (use ONLY exerciseId values from this list):
${JSON.stringify(compactCatalog)}

Return the modified workouts referencing the exact existing workoutId values from LINKED_WORKOUTS so existing sessions remain intact.`;

      const { response, model } = await generateContentWithRetryFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction:
            'You are a careful coaching assistant updating an existing training plan safely. Preserve valid existing workoutId strings, only use exerciseId values from ALLOWED_CATALOG_EXERCISES, and explain your adjustments concisely.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              modifiedProgramName: { type: Type.STRING },
              durationWeeks: { type: Type.INTEGER },
              intensityGuidance: { type: Type.STRING },
              progressionApproach: { type: Type.STRING },
              deloadGuidance: { type: Type.STRING },
              workoutsToUpdate: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    workoutId: { type: Type.STRING },
                    name: { type: Type.STRING },
                    description: { type: Type.STRING },
                    exercises: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          exerciseId: { type: Type.STRING },
                          sets: { type: Type.INTEGER },
                          targetRepsMin: { type: Type.INTEGER },
                          targetRepsMax: { type: Type.INTEGER },
                          restSeconds: { type: Type.INTEGER },
                          targetRpe: { type: Type.NUMBER },
                          notes: { type: Type.STRING },
                        },
                        required: ['exerciseId', 'sets', 'targetRepsMin', 'targetRepsMax', 'restSeconds'],
                      },
                    },
                  },
                  required: ['workoutId', 'name', 'exercises'],
                },
              },
            },
            required: ['summary', 'modifiedProgramName', 'durationWeeks', 'workoutsToUpdate'],
          },
        },
      });

      let modification: unknown;
      try {
        modification = JSON.parse((response.text ?? '{}').trim());
      } catch {
        res.status(502).json({ error: 'Received malformed AI program modification response. Please try again.' });
        return;
      }
      res.json({
        modification,
        isAiGenerated: true,
        model,
      });
    } catch (error) {
      res.status(getHttpStatusForAiError(error)).json({ error: extractReadableAiError(error, 'Program modification failed') });
    }
  });

  // 3. AI Performance & Coach Athlete Report Analysis
  app.post('/api/ai/analyze-performance', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server environment.',
      });
      return;
    }

    try {
      const {
        language = 'en',
        role = 'athlete',
        athleteName = 'Athlete',
        summaryData = {},
      } = req.body ?? {};

      const prompt = `Analyze the following ACTUAL recorded training data for "${athleteName}" (viewer role: ${role}).
Output language: ${
        language === 'ar'
          ? 'Arabic — use clear, natural, professional Arabic sports-science coaching language without literal translations.'
          : 'English'
      }.

DATA:
${JSON.stringify(summaryData).slice(0, 26000)}

Rules:
- Distinguish clearly between "observedFacts" (strictly from the provided numbers/dates) and "recommendations" (practical, conservative suggestions).
- If data is sparse or empty, state that honestly instead of inventing trends.
- Include "checkInQuestions" (useful questions a coach or athlete can review during weekly check-ins).
- Never provide medical diagnoses.`;

      const { response, model } = await generateContentWithRetryFallback(ai, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              observedFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvingAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
              stableOrPlateauAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
              fatigueAndIntensityNotes: { type: Type.STRING },
              recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
              checkInQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'headline',
              'observedFacts',
              'improvingAreas',
              'stableOrPlateauAreas',
              'fatigueAndIntensityNotes',
              'recommendations',
              'checkInQuestions',
            ],
          },
        },
      });

      let analysis: unknown;
      try {
        analysis = JSON.parse((response.text ?? '{}').trim());
      } catch {
        res.status(502).json({ error: 'Received malformed AI performance analysis response. Please try again.' });
        return;
      }
      res.json({
        analysis,
        isAiGenerated: true,
        model,
      });
    } catch (error) {
      res.status(getHttpStatusForAiError(error)).json({ error: extractReadableAiError(error, 'Performance analysis failed') });
    }
  });

  // Live Supplement Barcode Lookup (Open Food Facts + UPCitemdb fallback, real product photos only)
  app.get('/api/supplements/barcode/:code', async (req, res) => {
    const rawCode = String(req.params.code || '').trim();
    if (!/^[a-zA-Z0-9\-_]{3,64}$/.test(rawCode)) {
      res.status(400).json({ error: 'Invalid barcode format' });
      return;
    }

    const sanitizeImageUrl = (candidate: unknown): string => {
      if (typeof candidate !== 'string') return '';
      const trimmed = candidate.trim();
      if (!trimmed || trimmed.length > 1000) return '';
      if (/^https?:\/\//i.test(trimmed)) return trimmed;
      return '';
    };

    const inferCategory = (
      rawText: string
    ): 'protein' | 'creatine' | 'amino_acids' | 'pre_workout' | 'vitamins' | 'weight_gainers' | 'accessories' | 'other' => {
      const lower = rawText.toLowerCase();
      if (/(mass gainer|weight gainer|serious mass|super mass|gainer)/i.test(lower)) return 'weight_gainers';
      if (/(creatine|كرياتين|monohydrate)/i.test(lower)) return 'creatine';
      if (/(pre-workout|preworkout|pre workout|c4|n\.o\.-xplode|beta-alanine|citrulline|طاقة قبل التمرين)/i.test(lower)) return 'pre_workout';
      if (/(bcaa|eaa|amino|glutamine|arginine|أحماض|أمينو)/i.test(lower)) return 'amino_acids';
      if (/(whey|casein|protein|isolate|hydrolysed|بروتين|واي)/i.test(lower)) return 'protein';
      if (/(vitamin|omega|fish oil|zinc|magnesium|zma|multivitamin|d3|فيتامين|أوميغا)/i.test(lower)) return 'vitamins';
      if (/(shaker|bottle|belt|strap|glove|wrapper|شيكر|حزام)/i.test(lower)) return 'accessories';
      return 'other';
    };

    try {
      let found = false;
      let source = '';
      let name = '';
      let brand = '';
      let sizeLabel = '';
      let imageUrl = '';
      let servingSize = '';
      let nutritionSummary = '';
      let notes = '';
      let rawCategoryText = '';

      // 1. Open Food Facts v2
      try {
        const offResp = await fetch(
          `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(rawCode)}.json?fields=product_name,product_name_en,product_name_ar,brands,quantity,serving_size,categories_tags,categories,image_front_url,image_url,selected_images,nutriments,ingredients_text,generic_name`,
          {
            signal: AbortSignal.timeout(5500),
            headers: {
              'User-Agent': 'FORM-Fitness-App/1.0 (contact@formfitness.iq)',
              Accept: 'application/json',
            },
          }
        );
        if (offResp.ok) {
          const offData = (await offResp.json()) as {
            status?: number;
            product?: Record<string, unknown>;
          };
          const p = offData?.product;
          if (offData?.status === 1 && p) {
            const pName =
              String(p.product_name_ar || p.product_name_en || p.product_name || '').trim();
            if (pName) {
              found = true;
              source = 'openfoodfacts';
              name = pName.slice(0, 120);
              brand = String(p.brands || '').split(',')[0].trim().slice(0, 80);
              sizeLabel = String(p.quantity || '').trim().slice(0, 60);
              servingSize = String(p.serving_size || '').trim().slice(0, 80);
              const sel = p.selected_images as
                | { front?: { display?: Record<string, string> } }
                | undefined;
              imageUrl =
                sanitizeImageUrl(p.image_front_url) ||
                sanitizeImageUrl(p.image_url) ||
                sanitizeImageUrl(sel?.front?.display?.en) ||
                sanitizeImageUrl(sel?.front?.display?.ar);
              rawCategoryText = `${pName} ${brand} ${String(p.categories || '')} ${
                Array.isArray(p.categories_tags) ? p.categories_tags.join(' ') : ''
              }`;

              const nut = (p.nutriments || {}) as Record<string, unknown>;
              const useServing =
                nut['proteins_serving'] !== undefined || nut['energy-kcal_serving'] !== undefined;
              const kcal = Number(useServing ? nut['energy-kcal_serving'] : nut['energy-kcal_100g']);
              const prot = Number(useServing ? nut['proteins_serving'] : nut['proteins_100g']);
              const carb = Number(useServing ? nut['carbohydrates_serving'] : nut['carbohydrates_100g']);
              const fat = Number(useServing ? nut['fat_serving'] : nut['fat_100g']);
              const parts: string[] = [];
              if (Number.isFinite(prot) && prot > 0) parts.push(`بروتين ${Math.round(prot * 10) / 10}g`);
              if (Number.isFinite(carb) && carb >= 0) parts.push(`كارب ${Math.round(carb * 10) / 10}g`);
              if (Number.isFinite(fat) && fat >= 0) parts.push(`دهون ${Math.round(fat * 10) / 10}g`);
              if (Number.isFinite(kcal) && kcal > 0) parts.push(`${Math.round(kcal)} سعرة`);
              if (parts.length > 0) {
                const basis = useServing ? (servingSize || 'الحصة') : '100g';
                nutritionSummary = `${parts.join(' · ')} (${basis})`.slice(0, 240);
              }
              notes = String(p.generic_name || p.ingredients_text || '').trim().slice(0, 260);
            }
          }
        }
      } catch {
        // Fallback to UPCitemdb
      }

      // 2. UPCitemdb public trial fallback
      if (!found) {
        try {
          const upcResp = await fetch(
            `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(rawCode)}`,
            {
              signal: AbortSignal.timeout(4500),
              headers: {
                Accept: 'application/json',
                'User-Agent': 'FORM-Fitness-App/1.0',
              },
            }
          );
          if (upcResp.ok) {
            const upcData = (await upcResp.json()) as {
              code?: string;
              items?: Array<Record<string, unknown>>;
            };
            const item = Array.isArray(upcData?.items) ? upcData.items[0] : undefined;
            if (item && String(item.title || '').trim()) {
              found = true;
              source = 'upcitemdb';
              name = String(item.title || '').trim().slice(0, 120);
              brand = String(item.brand || '').trim().slice(0, 80);
              sizeLabel = String(item.size || item.weight || '').trim().slice(0, 60);
              const imgs = Array.isArray(item.images) ? item.images : [];
              for (const candidate of imgs) {
                const valid = sanitizeImageUrl(candidate);
                if (valid) {
                  imageUrl = valid;
                  break;
                }
              }
              rawCategoryText = `${name} ${brand} ${String(item.category || '')} ${String(item.description || '')}`;
              notes = String(item.description || '').trim().slice(0, 260);
            }
          }
        } catch {
          // Return not found cleanly
        }
      }

      if (!found) {
        res.json({ found: false, barcode: rawCode });
        return;
      }

      let category = inferCategory(rawCategoryText || `${name} ${brand}`);

      // Optional fast Arabic description polish using Gemini strictly from fetched fields (never modifies imageUrl)
      const ai = getGeminiClient();
      if (ai && notes.length > 0 && !/[\u0600-\u06FF]/.test(notes)) {
        try {
          const enrichPromise = ai.models.generateContent({
            model: MODEL_FALLBACK,
            contents: `Translate/summarize these supplement product facts into ONE concise Arabic sentence (max 160 chars) for gym athletes. Do NOT invent unstated claims.\nProduct: ${name}\nBrand: ${brand}\nNutrition: ${nutritionSummary}\nRaw info: ${notes}`,
          });
          const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2800));
          const result = await Promise.race([enrichPromise, timeoutPromise]);
          if (result && 'text' in result && result.text) {
            const cleanAr = result.text.trim().replace(/\s+/g, ' ').slice(0, 220);
            if (cleanAr) notes = cleanAr;
          }
        } catch {
          // Keep original raw notes on AI timeout/error
        }
      }

      res.json({
        found: true,
        barcode: rawCode,
        source,
        product: {
          name,
          brand,
          category,
          sizeLabel,
          imageUrl,
          servingSize,
          nutritionSummary,
          notes,
        },
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Barcode lookup failed',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('.apk')) {
            res.setHeader('Content-Type', 'application/vnd.android.package-archive');
            res.setHeader('Content-Disposition', 'attachment; filename="FORM.apk"');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/downloads/') || req.path.endsWith('.apk')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FORM server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
