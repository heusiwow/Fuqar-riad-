import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  Loader2,
  Lock,
  Minus,
  Package,
  Plus,
  QrCode,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  SUPPLEMENT_CATEGORY_LABELS,
  SUPPLEMENT_CATEGORY_ORDER,
  tLabel,
} from '../../i18n/translations';
import {
  adjustGymSupplementQuantity,
  deleteGymSupplementItem,
  generateSafeId,
  upsertGymSupplementItem,
} from '../../services/firestoreService';
import { GymSupplementItem, SupplementCategory } from '../../types/ironlog';
import { getApiUrl } from '../../utils/apiUrl';
import { formatAppError } from '../../utils/errorMessages';
import { parseNormalizedNumber } from '../../utils/numbers';
import { QrScannerModal } from '../common/QrScannerModal';
import { SupplementBarcodeScannerModal } from './SupplementBarcodeScannerModal';

interface SupplementFormState {
  id?: string;
  barcode: string;
  name: string;
  category: SupplementCategory;
  brand: string;
  sizeLabel: string;
  imageUrl: string;
  servingSize: string;
  nutritionSummary: string;
  price: string;
  quantity: string;
  notes: string;
}

const EMPTY_FORM: SupplementFormState = {
  barcode: '',
  name: '',
  category: 'protein',
  brand: '',
  sizeLabel: '',
  imageUrl: '',
  servingSize: '',
  nutritionSummary: '',
  price: '',
  quantity: '1',
  notes: '',
};

interface BarcodeLookupFeedback {
  found: boolean;
  source?: string;
  barcode: string;
  upstreamUnavailable?: boolean;
}

export const SupplementsStoreView: React.FC = () => {
  const {
    firebaseUser,
    profile,
    isCoach,
    language,
    t,
    athleteCoachLink,
    coachProfileCode,
    gymStore,
    showToast,
  } = useApp();

  const isAr = language === 'ar';
  const ts = t.supplements;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<SupplementCategory | 'all'>('all');
  const [inStockOnly, setInStockOnly] = useState(false);

  // Coach-only scanner & editor state
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [coachQrScannerOpen, setCoachQrScannerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<SupplementFormState>(EMPTY_FORM);
  const [scanBanner, setScanBanner] = useState<'matched' | 'new' | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupFeedback, setLookupFeedback] = useState<BarcodeLookupFeedback | null>(null);
  const [lookupImageError, setLookupImageError] = useState(false);
  const [failedCardImages, setFailedCardImages] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  const hasAccess = isCoach || Boolean(athleteCoachLink?.coachId && profile?.coachId);
  const ownerCoachId = isCoach ? firebaseUser?.uid || '' : athleteCoachLink?.coachId || '';

  const gymName =
    gymStore?.gymName ||
    (isCoach ? coachProfileCode?.gymName : undefined) ||
    (isCoach
      ? profile?.displayName || (isAr ? 'متجر القاعة' : 'Gym Store')
      : athleteCoachLink?.coachName || (isAr ? 'القاعة الرياضية' : 'Gym Store'));

  const currency = gymStore?.currency || coachProfileCode?.currency || 'د.ع';
  const items = gymStore?.items ?? [];

  const categoryCounts = useMemo(() => {
    const map = new Map<SupplementCategory, number>();
    for (const cat of SUPPLEMENT_CATEGORY_ORDER) map.set(cat, 0);
    for (const item of items) {
      map.set(item.category, (map.get(item.category) || 0) + 1);
    }
    return map;
  }, [items]);

  const storeStats = useMemo(() => {
    const totalProducts = items.length;
    const totalUnits = items.reduce((sum, item) => sum + Math.max(0, item.quantity || 0), 0);
    const availableCount = items.filter((i) => (i.quantity || 0) > 0).length;
    return { totalProducts, totalUnits, availableCount };
  }, [items]);

  const orderedAndFilteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const catRank = new Map(SUPPLEMENT_CATEGORY_ORDER.map((c, idx) => [c, idx]));

    return [...items]
      .filter((item) => {
        if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
        if (inStockOnly && (item.quantity || 0) <= 0) return false;
        if (q) {
          const hay =
            `${item.name} ${item.brand || ''} ${item.sizeLabel || ''} ${item.barcode} ${item.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // In-stock first, then clean category order, then alphabetical
        const aStock = a.quantity > 0 ? 0 : 1;
        const bStock = b.quantity > 0 ? 0 : 1;
        if (aStock !== bStock) return aStock - bStock;
        const rankDiff = (catRank.get(a.category) ?? 99) - (catRank.get(b.category) ?? 99);
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name, isAr ? 'ar' : 'en');
      });
  }, [items, selectedCategory, inStockOnly, searchQuery, isAr]);

  const storeMeta = {
    gymName: coachProfileCode?.gymName || gymStore?.gymName || (isAr ? 'القاعة الرياضية' : 'Gym Store'),
    coachName: profile?.displayName || coachProfileCode?.coachName || gymStore?.coachName || '',
    currency,
  };

  const lookupBarcodeProduct = async (rawCode: string, preserveExistingFields = false) => {
    const cleaned = rawCode
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .trim()
      .replace(/\s+/g, '');
    if (!cleaned || !/^[a-zA-Z0-9\-_]{3,64}$/.test(cleaned)) {
      setLookupFeedback({ found: false, barcode: cleaned });
      return;
    }

    setLookupLoading(true);
    setLookupFeedback(null);
    setLookupImageError(false);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 16000);
    try {
      const resp = await fetch(getApiUrl(`/api/supplements/barcode/${encodeURIComponent(cleaned)}`), {
        signal: controller.signal,
      });
      if (!resp.ok) {
        setLookupFeedback({ found: false, barcode: cleaned, upstreamUnavailable: true });
        return;
      }
      const data = (await resp.json()) as {
        found?: boolean;
        upstreamUnavailable?: boolean;
        source?: string;
        barcode?: string;
        product?: {
          name?: string;
          brand?: string;
          category?: SupplementCategory;
          sizeLabel?: string;
          imageUrl?: string;
          servingSize?: string;
          nutritionSummary?: string;
          notes?: string;
        };
      };

      if (!data.found || !data.product) {
        setLookupFeedback({
          found: false,
          barcode: cleaned,
          upstreamUnavailable: Boolean(data.upstreamUnavailable),
        });
        return;
      }

      const p = data.product;
      setFormState((prev) => ({
        ...prev,
        barcode: cleaned,
        name: preserveExistingFields && prev.name ? prev.name : p.name || prev.name,
        brand: preserveExistingFields && prev.brand ? prev.brand : p.brand || prev.brand,
        category:
          preserveExistingFields && prev.id
            ? prev.category
            : p.category || prev.category,
        sizeLabel:
          preserveExistingFields && prev.sizeLabel ? prev.sizeLabel : p.sizeLabel || prev.sizeLabel,
        imageUrl: p.imageUrl || prev.imageUrl,
        servingSize: p.servingSize || prev.servingSize,
        nutritionSummary: p.nutritionSummary || prev.nutritionSummary,
        notes: preserveExistingFields && prev.notes ? prev.notes : p.notes || prev.notes,
      }));
      setLookupFeedback({ found: true, source: data.source, barcode: cleaned });
      window.setTimeout(() => {
        priceInputRef.current?.focus();
      }, 90);
    } catch {
      setLookupFeedback({ found: false, barcode: cleaned, upstreamUnavailable: true });
    } finally {
      window.clearTimeout(timer);
      setLookupLoading(false);
    }
  };

  const openAddManual = () => {
    setScanBanner(null);
    setLookupFeedback(null);
    setLookupImageError(false);
    setFormState({
      ...EMPTY_FORM,
      barcode: generateSafeId('BC').toUpperCase(),
    });
    setFormOpen(true);
  };

  const openEditItem = (item: GymSupplementItem) => {
    setScanBanner(null);
    setLookupFeedback(null);
    setLookupImageError(false);
    setFormState({
      id: item.id,
      barcode: item.barcode,
      name: item.name,
      category: item.category,
      brand: item.brand || '',
      sizeLabel: item.sizeLabel || '',
      imageUrl: item.imageUrl || '',
      servingSize: item.servingSize || '',
      nutritionSummary: item.nutritionSummary || '',
      price: item.price !== undefined ? String(item.price) : '',
      quantity: String(item.quantity ?? 0),
      notes: item.notes || '',
    });
    setFormOpen(true);
  };

  const handleBarcodeScanned = (scannedCode: string) => {
    setBarcodeScannerOpen(false);
    const normalized = scannedCode
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .trim()
      .replace(/\s+/g, '');
    const existing = items.find(
      (i) => i.barcode.trim().toLowerCase() === normalized.toLowerCase()
    );

    setLookupFeedback(null);
    setLookupImageError(false);

    if (existing) {
      setScanBanner('matched');
      setFormState({
        id: existing.id,
        barcode: existing.barcode,
        name: existing.name,
        category: existing.category,
        brand: existing.brand || '',
        sizeLabel: existing.sizeLabel || '',
        imageUrl: existing.imageUrl || '',
        servingSize: existing.servingSize || '',
        nutritionSummary: existing.nutritionSummary || '',
        price: existing.price !== undefined ? String(existing.price) : '',
        quantity: String(existing.quantity ?? 0),
        notes: existing.notes || '',
      });
      setFormOpen(true);
      if (!existing.imageUrl || !existing.nutritionSummary) {
        void lookupBarcodeProduct(normalized, true);
      }
    } else {
      setScanBanner('new');
      setFormState({
        ...EMPTY_FORM,
        barcode: normalized,
        category: selectedCategory !== 'all' ? selectedCategory : 'protein',
        quantity: '1',
      });
      setFormOpen(true);
      void lookupBarcodeProduct(normalized, false);
    }
  };

  const handleSaveItem = async (scanNextAfterSave: boolean) => {
    if (!ownerCoachId || !isCoach) return;
    if (!formState.name.trim()) {
      showToast(isAr ? 'يرجى إدخال اسم المكمل' : 'Please enter the supplement name', 'error');
      return;
    }

    setSaving(true);
    try {
      const rawParsedPrice =
        formState.price.trim() === '' ? undefined : parseNormalizedNumber(formState.price);
      const parsedPrice =
        rawParsedPrice !== null && rawParsedPrice !== undefined
          ? Math.max(0, rawParsedPrice)
          : undefined;
      const parsedQty = Math.max(0, Math.round(parseNormalizedNumber(formState.quantity) ?? 0));

      await upsertGymSupplementItem(
        ownerCoachId,
        {
          id: formState.id,
          barcode: formState.barcode.trim() || generateSafeId('BC').toUpperCase(),
          name: formState.name.trim(),
          category: formState.category,
          brand: formState.brand.trim(),
          sizeLabel: formState.sizeLabel.trim(),
          ...(formState.imageUrl.trim() ? { imageUrl: formState.imageUrl.trim() } : {}),
          ...(formState.servingSize.trim() ? { servingSize: formState.servingSize.trim() } : {}),
          ...(formState.nutritionSummary.trim()
            ? { nutritionSummary: formState.nutritionSummary.trim() }
            : {}),
          ...(parsedPrice !== undefined ? { price: parsedPrice } : {}),
          quantity: parsedQty,
          notes: formState.notes.trim(),
        },
        gymStore,
        storeMeta
      );

      showToast(t.common.savedSuccess, 'success');
      setFormOpen(false);
      setScanBanner(null);
      if (scanNextAfterSave) {
        setBarcodeScannerOpen(true);
      }
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustQuantity = async (itemId: string, delta: number) => {
    if (!ownerCoachId || !isCoach) return;
    setBusyItemId(itemId);
    try {
      await adjustGymSupplementQuantity(ownerCoachId, itemId, delta, gymStore, storeMeta);
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!ownerCoachId || !isCoach) return;
    setBusyItemId(itemId);
    try {
      await deleteGymSupplementItem(ownerCoachId, itemId, gymStore, storeMeta);
      setConfirmDeleteItemId(null);
      showToast(t.common.savedSuccess, 'success');
    } catch (err) {
      showToast(formatAppError(err, language, t.common.errorGeneric), 'error');
    } finally {
      setBusyItemId(null);
    }
  };

  if (!hasAccess) {
    return (
      <div className="max-w-xl mx-auto py-12">
        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] rounded-3xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">{ts.lockedTitle}</h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {ts.lockedDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCoachQrScannerOpen(true)}
            className="min-h-[44px] px-5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-emerald-500 dark:text-emerald-700" />
            {ts.scanCoachQr}
          </button>
        </div>

        {coachQrScannerOpen && <QrScannerModal onClose={() => setCoachQrScannerOpen(false)} />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="bg-gradient-to-br from-white via-[#FAF8F3] to-emerald-50/40 dark:from-[#17171A] dark:via-[#17171A] dark:to-[#1E1A13] border border-neutral-200/85 dark:border-[#CFAF6B]/20 rounded-3xl shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                <Package className="w-3.5 h-3.5" />
                {gymName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {storeStats.availableCount} {ts.inStockLabel} ({storeStats.totalProducts} {ts.totalProducts})
              </span>
              {isCoach && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {storeStats.totalUnits} {ts.totalUnits}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{ts.title}</h1>
            <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">
              {isCoach
                ? isAr
                  ? 'امسح الباركود وسجّل العدد ليظهر للاعبين.'
                  : 'Scan barcodes and set stock for your athletes.'
                : isAr
                  ? `المكملات المتوفرة حالياً في ${gymName}.`
                  : `Supplements currently stocked at ${gymName}.`}
            </p>
          </div>

          {isCoach && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setBarcodeScannerOpen(true)}
                className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#141416] hover:bg-neutral-800 text-[#FAF7F0] dark:bg-[#F5F0E6] dark:hover:bg-white dark:text-[#111113] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <ScanBarcode className="w-4 h-4 text-emerald-500 dark:text-emerald-700" />
                {ts.scanBarcode}
              </button>
              <button
                type="button"
                onClick={openAddManual}
                className="min-h-[44px] px-4 py-2.5 rounded-full border border-neutral-300 dark:border-white/15 hover:bg-neutral-100 dark:hover:bg-white/[0.06] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 text-emerald-500" />
                {ts.addSupplement}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Search + Orderly Category Tabs */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={ts.searchPlaceholder}
              className="w-full min-h-[44px] ps-10 pe-4 rounded-2xl bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] text-sm focus:outline-none focus:border-emerald-500/60"
            />
          </div>

          <button
            type="button"
            onClick={() => setInStockOnly((v) => !v)}
            className={`min-h-[44px] px-4 rounded-2xl border text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
              inStockOnly
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-[#17171A] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {inStockOnly ? ts.availableOnly : ts.showAll}
          </button>
        </div>

        {/* Ordered Categories */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white dark:bg-[#17171A] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-emerald-500/40'
            }`}
          >
            {t.common.all} ({items.length})
          </button>
          {SUPPLEMENT_CATEGORY_ORDER.map((cat) => {
            const count = categoryCounts.get(cat) || 0;
            if (!isCoach && count === 0) return null;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white dark:bg-[#17171A] border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-emerald-500/40'
                }`}
              >
                {tLabel(SUPPLEMENT_CATEGORY_LABELS[cat], language)} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Product Grid */}
      {orderedAndFilteredItems.length === 0 ? (
        <div className="bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] rounded-3xl p-10 text-center space-y-3">
          <Package className="w-10 h-10 mx-auto text-emerald-500/70" />
          <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
            {items.length === 0 ? (isCoach ? ts.emptyCoach : ts.emptyAthlete) : t.common.noResults}
          </p>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setInStockOnly(false);
              }}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              {isAr ? 'مسح الفلاتر وعرض الكل' : 'Reset Filters'}
            </button>
          )}
          {isCoach && items.length === 0 && (
            <button
              type="button"
              onClick={() => setBarcodeScannerOpen(true)}
              className="min-h-[42px] px-5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <ScanBarcode className="w-4 h-4" />
              {ts.scanBarcode}
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {orderedAndFilteredItems.map((item) => {
            const isInStock = (item.quantity || 0) > 0;
            const isBusy = busyItemId === item.id;
            return (
              <article
                key={item.id}
                className={`bg-white dark:bg-[#17171A] border rounded-2xl p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                  isInStock
                    ? 'border-neutral-200/80 dark:border-white/[0.08]'
                    : 'border-neutral-200/60 dark:border-white/[0.05] opacity-75'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200/70 dark:border-white/[0.06] text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                      {tLabel(SUPPLEMENT_CATEGORY_LABELS[item.category], language)}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums ${
                        isInStock
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                          : 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                      }`}
                    >
                      {isInStock
                        ? `${ts.inStockLabel}: ${item.quantity}`
                        : ts.outOfStockLabel}
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    {item.imageUrl && !failedCardImages[item.id] ? (
                      <div className="w-16 h-16 rounded-xl bg-white border border-neutral-200/80 dark:border-white/[0.08] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedCardImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200/70 dark:border-white/[0.06] flex items-center justify-center text-emerald-500/70 shrink-0">
                        <Package className="w-6 h-6" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-bold leading-snug">{item.name}</h2>
                      {(item.brand || item.sizeLabel) && (
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {[item.brand, item.sizeLabel].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {item.servingSize && (
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {isAr ? 'حجم الحصة: ' : 'Serving: '}
                          {item.servingSize}
                        </p>
                      )}
                    </div>
                  </div>

                  {item.nutritionSummary && (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/8 border border-emerald-500/20 rounded-xl px-3 py-1.5 leading-relaxed">
                      {item.nutritionSummary}
                    </p>
                  )}

                  {item.notes && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-[#0F0F11] rounded-xl px-3 py-2 leading-relaxed">
                      {item.notes}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-neutral-100 dark:border-white/[0.06] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[11px] text-neutral-400 truncate">
                      {item.barcode}
                    </span>
                    {item.price !== undefined && item.price > 0 && (
                      <span className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                        {item.price.toLocaleString(isAr ? 'ar-IQ' : 'en-US')} {currency}
                      </span>
                    )}
                  </div>

                  {isCoach && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1 rounded-xl bg-neutral-100 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 p-1">
                        <button
                          type="button"
                          disabled={isBusy || item.quantity <= 0}
                          onClick={() => void handleAdjustQuantity(item.id, -1)}
                          className="w-8 h-8 rounded-lg hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                          aria-label={isAr ? 'إنقاص العدد' : 'Decrease quantity'}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="min-w-[36px] text-center text-xs font-mono font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAdjustQuantity(item.id, 1)}
                          className="w-8 h-8 rounded-lg hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                          aria-label={isAr ? 'زيادة العدد' : 'Increase quantity'}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditItem(item)}
                          className="min-h-[36px] px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {t.common.edit}
                        </button>
                        {confirmDeleteItemId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteItem(item.id)}
                              className="min-h-[36px] px-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {t.common.confirm}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteItemId(null)}
                              className="min-h-[36px] px-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-[11px] cursor-pointer"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteItemId(item.id)}
                            className="min-h-[36px] min-w-[36px] rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-red-500/10 hover:text-red-500 flex items-center justify-center cursor-pointer"
                            aria-label={t.common.delete}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Coach Add / Edit Supplement Modal */}
      {formOpen && isCoach && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            setFormOpen(false);
            setScanBanner(null);
          }}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#17171A] border border-neutral-200/80 dark:border-white/[0.08] rounded-3xl shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">
                {formState.id ? ts.editSupplement : ts.addSupplement}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setScanBanner(null);
                }}
                className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {scanBanner && (
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  {scanBanner === 'matched' ? ts.existingBarcodeMatched : ts.newBarcodeReady}
                </span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{ts.barcodeLabel}</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={formState.barcode}
                    onChange={(e) => setFormState((s) => ({ ...s, barcode: e.target.value }))}
                    placeholder={isAr ? 'الرقم التسلسلي أو الباركود...' : 'Barcode or serial number...'}
                    className="flex-1 min-w-[160px] min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={lookupLoading || !formState.barcode.trim()}
                    onClick={() => void lookupBarcodeProduct(formState.barcode, false)}
                    className="min-h-[42px] px-3 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {lookupLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    {isAr ? 'جلب المعلومات' : 'Lookup Info'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setBarcodeScannerOpen(true);
                    }}
                    className="min-h-[42px] px-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ScanBarcode className="w-4 h-4" />
                    {ts.scanBarcode}
                  </button>
                </div>
              </div>

              {lookupLoading && (
                <div className="p-3.5 rounded-xl bg-emerald-500/8 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>
                    {isAr
                      ? 'جاري جلب صورة المنتج ومعلوماته الغذائية من قاعدة البيانات...'
                      : 'Fetching product photo and nutrition info...'}
                  </span>
                </div>
              )}

              {!lookupLoading && (formState.imageUrl || formState.nutritionSummary || formState.servingSize || lookupFeedback) && (
                <div
                  className={`p-3.5 rounded-xl border space-y-2 ${
                    lookupFeedback && !lookupFeedback.found && !formState.imageUrl
                      ? 'bg-amber-500/8 border-amber-500/30'
                      : 'bg-neutral-50 dark:bg-[#0F0F11] border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  {lookupFeedback && !lookupFeedback.found && !formState.imageUrl ? (
                    <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {lookupFeedback.upstreamUnavailable
                          ? isAr
                            ? `المصدر الخارجي بطيء أو متوقف مؤقتاً (${lookupFeedback.barcode}). اكتب التفاصيل يدوياً أو جرّب بعد شوية.`
                            : `External catalog is temporarily slow/unavailable (${lookupFeedback.barcode}). Enter details manually or retry.`
                          : isAr
                            ? `ما لكينا هذا الباركود (${lookupFeedback.barcode}). اكتب اسم المنتج والسعر يدوياً.`
                            : `No catalog match for (${lookupFeedback.barcode}). Enter product details & price manually.`}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-3">
                      {formState.imageUrl && !lookupImageError ? (
                        <div className="w-20 h-20 rounded-xl bg-white border border-neutral-200 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                          <img
                            src={formState.imageUrl}
                            alt={formState.name || 'Product'}
                            referrerPolicy="no-referrer"
                            onError={() => setLookupImageError(true)}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-neutral-100 dark:bg-[#17171A] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-emerald-500/70 shrink-0">
                          <Package className="w-6 h-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <p className="font-bold text-sm truncate">
                          {formState.name || (isAr ? 'تم التعرف على المنتج' : 'Product Matched')}
                        </p>
                        {(formState.brand || formState.sizeLabel || formState.servingSize) && (
                          <p className="text-neutral-500 dark:text-neutral-400">
                            {[
                              formState.brand,
                              formState.sizeLabel,
                              formState.servingSize
                                ? `${isAr ? 'الحصة:' : 'Serving:'} ${formState.servingSize}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        {formState.nutritionSummary && (
                          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {formState.nutritionSummary}
                          </p>
                        )}
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          {isAr
                            ? 'تم جلب المعلومات — أدخل السعر المناسب للقاعة بالأسفل'
                            : 'Info loaded — set the gym price below'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">{ts.nameLabel} *</label>
                  <input
                    type="text"
                    value={formState.name}
                    onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                    placeholder={ts.namePlaceholder}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">{ts.quantityLabel} *</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={formState.quantity}
                    onChange={(e) => setFormState((s) => ({ ...s, quantity: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">{ts.categoryLabel}</label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, category: e.target.value as SupplementCategory }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  >
                    {SUPPLEMENT_CATEGORY_ORDER.map((cat) => (
                      <option key={cat} value={cat}>
                        {tLabel(SUPPLEMENT_CATEGORY_LABELS[cat], language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-emerald-700 dark:text-emerald-300">
                    {ts.priceLabel} ({currency}){' '}
                    <span className="text-[11px] font-medium">
                      — {isAr ? 'يحدده الكابتن' : 'Set by Coach'}
                    </span>
                  </label>
                  <input
                    ref={priceInputRef}
                    type="number"
                    min={0}
                    max={100000000}
                    value={formState.price}
                    onChange={(e) => setFormState((s) => ({ ...s, price: e.target.value }))}
                    placeholder={isAr ? 'اكتب السعر بالدينار...' : 'Enter price...'}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-emerald-500/6 dark:bg-emerald-500/10 border border-emerald-500/45 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {ts.brandLabel} <span className="text-neutral-400">({t.common.optional})</span>
                  </label>
                  <input
                    type="text"
                    value={formState.brand}
                    onChange={(e) => setFormState((s) => ({ ...s, brand: e.target.value }))}
                    placeholder={ts.brandPlaceholder}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {ts.sizeLabel} <span className="text-neutral-400">({t.common.optional})</span>
                  </label>
                  <input
                    type="text"
                    value={formState.sizeLabel}
                    onChange={(e) => setFormState((s) => ({ ...s, sizeLabel: e.target.value }))}
                    placeholder={ts.sizePlaceholder}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {ts.notesLabel} <span className="text-neutral-400">({t.common.optional})</span>
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState((s) => ({ ...s, notes: e.target.value }))}
                  placeholder={ts.notesPlaceholder}
                  className="w-full p-3 rounded-xl bg-neutral-50 dark:bg-[#0F0F11] border border-neutral-200 dark:border-neutral-800 text-sm resize-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setScanBanner(null);
                }}
                className="min-h-[42px] px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-medium cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveItem(true)}
                className="min-h-[42px] px-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                {ts.saveAndScanNext}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveItem(false)}
                className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? t.common.loading : t.common.save}
              </button>
            </div>
          </div>
        </div>
      )}

      {barcodeScannerOpen && isCoach && (
        <SupplementBarcodeScannerModal
          onClose={() => setBarcodeScannerOpen(false)}
          onDetected={handleBarcodeScanned}
        />
      )}
    </div>
  );
};
