export interface IraqGovernorate {
  id: string;
  nameAr: string;
  nameEn: string;
  latitude: number;
  longitude: number;
}

export const IRAQ_BOUNDS = {
  minLat: 28.5,
  maxLat: 38.0,
  minLng: 38.0,
  maxLng: 49.5,
} as const;

export function isWithinIraqBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= IRAQ_BOUNDS.minLat &&
    lat <= IRAQ_BOUNDS.maxLat &&
    lng >= IRAQ_BOUNDS.minLng &&
    lng <= IRAQ_BOUNDS.maxLng
  );
}

export function clampToIraqBounds(lat: number, lng: number): { lat: number; lng: number } {
  return {
    lat: Math.max(IRAQ_BOUNDS.minLat, Math.min(IRAQ_BOUNDS.maxLat, lat)),
    lng: Math.max(IRAQ_BOUNDS.minLng, Math.min(IRAQ_BOUNDS.maxLng, lng)),
  };
}

export const IRAQ_GOVERNORATES: IraqGovernorate[] = [
  { id: 'baghdad', nameAr: 'بغداد', nameEn: 'Baghdad', latitude: 33.3152, longitude: 44.3661 },
  { id: 'basra', nameAr: 'البصرة', nameEn: 'Basra', latitude: 30.5085, longitude: 47.7804 },
  { id: 'ninawa', nameAr: 'نينوى (الموصل)', nameEn: 'Nineveh (Mosul)', latitude: 36.3489, longitude: 43.1577 },
  { id: 'erbil', nameAr: 'أربيل', nameEn: 'Erbil', latitude: 36.1911, longitude: 44.0092 },
  { id: 'sulaymaniyah', nameAr: 'السليمانية', nameEn: 'Sulaymaniyah', latitude: 35.5613, longitude: 45.4309 },
  { id: 'duhok', nameAr: 'دهوك', nameEn: 'Duhok', latitude: 36.8669, longitude: 42.9503 },
  { id: 'kirkuk', nameAr: 'كركوك', nameEn: 'Kirkuk', latitude: 35.4681, longitude: 44.3922 },
  { id: 'anbar', nameAr: 'الأنبار', nameEn: 'Al Anbar', latitude: 33.4258, longitude: 43.2992 },
  { id: 'babil', nameAr: 'بابل (الحلة)', nameEn: 'Babylon (Hillah)', latitude: 32.4722, longitude: 44.4215 },
  { id: 'karbala', nameAr: 'كربلاء المقدسة', nameEn: 'Karbala', latitude: 32.616, longitude: 44.0249 },
  { id: 'najaf', nameAr: 'النجف الأشرف', nameEn: 'Najaf', latitude: 32.0259, longitude: 44.3463 },
  { id: 'wasit', nameAr: 'واسط (الكوت)', nameEn: 'Wasit (Kut)', latitude: 32.5128, longitude: 45.8182 },
  { id: 'diyala', nameAr: 'ديالى (بعقوبة)', nameEn: 'Diyala (Baqubah)', latitude: 33.7483, longitude: 44.6436 },
  { id: 'salah_al_din', nameAr: 'صلاح الدين (تكريت)', nameEn: 'Saladin (Tikrit)', latitude: 34.6158, longitude: 43.6786 },
  { id: 'qadisiyyah', nameAr: 'القادسية (الديوانية)', nameEn: 'Al-Qadisiyyah (Diwaniyah)', latitude: 31.9879, longitude: 44.9255 },
  { id: 'dhi_qar', nameAr: 'ذي قار (الناصرية)', nameEn: 'Dhi Qar (Nasiriyah)', latitude: 31.0439, longitude: 46.2573 },
  { id: 'maysan', nameAr: 'ميسان (العمارة)', nameEn: 'Maysan (Amarah)', latitude: 31.8356, longitude: 47.1448 },
  { id: 'muthanna', nameAr: 'المثنى (السماوة)', nameEn: 'Al Muthanna (Samawah)', latitude: 31.3319, longitude: 45.2944 },
];

export function getGovernorateById(id?: string): IraqGovernorate | undefined {
  if (!id) return undefined;
  return IRAQ_GOVERNORATES.find((g) => g.id === id);
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function findNearestGovernorate(lat: number, lon: number): IraqGovernorate {
  let best = IRAQ_GOVERNORATES[0];
  let bestDist = Infinity;
  for (const gov of IRAQ_GOVERNORATES) {
    const d = haversineDistanceKm(lat, lon, gov.latitude, gov.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = gov;
    }
  }
  return best;
}
