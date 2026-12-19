import React, { useCallback, useEffect, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapCameraChangedEvent,
  MapCameraProps,
  MapMouseEvent,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
} from '@vis.gl/react-google-maps';
import { ExternalLink, LocateFixed, MapPin, UserCheck } from 'lucide-react';
import { IRAQ_BOUNDS, isWithinIraqBounds } from '../../data/iraqGovernorates';
import { SupportedGym } from '../../types/ironlog';

export const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
export const GOOGLE_MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
export const DEFAULT_IRAQ_CENTER = { lat: 33.3152, lng: 44.3661 }; // Baghdad, Iraq
const IRAQ_MAP_RESTRICTION = {
  latLngBounds: {
    north: IRAQ_BOUNDS.maxLat,
    south: IRAQ_BOUNDS.minLat,
    east: IRAQ_BOUNDS.maxLng,
    west: IRAQ_BOUNDS.minLng,
  },
  strictBounds: false,
};

export const GoogleMapsAppProvider: React.FC<{
  language: 'en' | 'ar';
  children: React.ReactNode;
}> = ({ language, children }) => {
  if (!GOOGLE_MAPS_API_KEY) {
    return <>{children}</>;
  }
  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={['marker']} language={language} region="IQ">
      {children}
    </APIProvider>
  );
};

interface GymMarkerProps {
  gym: SupportedGym;
  distanceKm: number | null;
  isSelected: boolean;
  isOpen: boolean;
  isAr: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelect?: (gym: SupportedGym) => void;
}

const GymMarkerWithInfoWindow: React.FC<GymMarkerProps> = ({
  gym,
  distanceKm,
  isSelected,
  isOpen,
  isAr,
  onOpen,
  onClose,
  onSelect,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: gym.latitude, lng: gym.longitude }}
        title={`${gym.name} — ${gym.coachName}`}
        onClick={onOpen}
      >
        <Pin
          background={isSelected ? '#059669' : '#10b981'}
          borderColor={isSelected ? '#064e3b' : '#047857'}
          glyphColor="#ffffff"
          scale={isSelected ? 1.25 : 1}
        />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="p-1 space-y-2 text-neutral-900" dir={isAr ? 'rtl' : 'ltr'}>
            <div className="space-y-0.5">
              <p className="text-xs font-bold leading-snug">{gym.name}</p>
              <p className="text-[11px] text-neutral-600">
                {isAr ? gym.governorateAr : gym.governorateEn}
                {gym.district ? ` · ${gym.district}` : ''}
                {distanceKm !== null ? ` · ${distanceKm} ${isAr ? 'كم' : 'km'}` : ''}
              </p>
              <p className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                <UserCheck className="w-3 h-3 shrink-0" />
                <span>
                  {gym.coachName}
                  {gym.coachUsername ? ` (@${gym.coachUsername})` : ''}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              {onSelect && (
                <button
                  type="button"
                  onClick={() => onSelect(gym)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {isAr ? 'اختيار القاعة' : 'Select Gym'}
                </button>
              )}
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${gym.latitude},${gym.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg border border-neutral-300 text-neutral-800 hover:bg-neutral-100 text-[11px] font-medium inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span>{isAr ? 'الاتجاهات' : 'Directions'}</span>
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface GoogleGymsMapProps {
  gyms: Array<{ gym: SupportedGym; distanceKm: number | null }>;
  userCoords: { lat: number; lng: number } | null;
  focusLat: number;
  focusLng: number;
  focusZoom: number;
  selectedGymId?: string;
  isAr: boolean;
  locating?: boolean;
  onSelectGym?: (gym: SupportedGym) => void;
  onRequestMyLocation?: () => void;
}

export const GoogleGymsMap: React.FC<GoogleGymsMapProps> = ({
  gyms,
  userCoords,
  focusLat,
  focusLng,
  focusZoom,
  selectedGymId,
  isAr,
  locating = false,
  onSelectGym,
  onRequestMyLocation,
}) => {
  const apiStatus = useApiLoadingStatus();
  const [openGymId, setOpenGymId] = useState<string | null>(selectedGymId || null);
  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: { lat: focusLat, lng: focusLng },
    zoom: focusZoom,
  });

  useEffect(() => {
    setCameraProps({
      center: { lat: focusLat, lng: focusLng },
      zoom: focusZoom,
    });
  }, [focusLat, focusLng, focusZoom]);

  const handleCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  if (!GOOGLE_MAPS_API_KEY) {
    return null;
  }

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
        {isAr
          ? 'تعذّر تحميل خريطة Google حالياً — يمكنك تصفح القاعات من القائمة أدناه.'
          : 'Unable to load Google Maps right now — you can still browse gyms below.'}
      </div>
    );
  }

  return (
    <div className="relative w-full h-[260px] sm:h-[300px] rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-[#0F0F11]">
      <GoogleMap
        {...cameraProps}
        mapId="DEMO_MAP_ID"
        restriction={IRAQ_MAP_RESTRICTION}
        minZoom={5}
        gestureHandling="greedy"
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        internalUsageAttributionIds={GOOGLE_MAPS_ATTRIBUTION_IDS}
        onCameraChanged={handleCameraChange}
        onClick={() => setOpenGymId(null)}
        className="w-full h-full"
      >
        {userCoords && (
          <AdvancedMarker
            position={{ lat: userCoords.lat, lng: userCoords.lng }}
            title={isAr ? 'موقعي الحالي' : 'My Location'}
          >
            <Pin background="#2563eb" borderColor="#1e40af" glyphColor="#ffffff" scale={1.05} />
          </AdvancedMarker>
        )}

        {gyms.map(({ gym, distanceKm }) => (
          <GymMarkerWithInfoWindow
            key={gym.id}
            gym={gym}
            distanceKm={distanceKm}
            isSelected={selectedGymId === gym.id}
            isOpen={openGymId === gym.id}
            isAr={isAr}
            onOpen={() => setOpenGymId(gym.id)}
            onClose={() => setOpenGymId(null)}
            onSelect={(picked) => {
              onSelectGym?.(picked);
              setOpenGymId(picked.id);
            }}
          />
        ))}
      </GoogleMap>

      {onRequestMyLocation && (
        <button
          type="button"
          onClick={onRequestMyLocation}
          disabled={locating}
          className="absolute bottom-3 start-3 z-10 min-h-[36px] px-3 rounded-xl bg-white/95 dark:bg-[#17171A]/95 border border-neutral-200 dark:border-neutral-700 shadow-md text-[11px] font-semibold text-neutral-900 dark:text-neutral-100 inline-flex items-center gap-1.5 cursor-pointer hover:bg-white dark:hover:bg-[#202024]"
        >
          <LocateFixed className={`w-3.5 h-3.5 text-emerald-500 ${locating ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'موقعي' : 'My Location'}</span>
        </button>
      )}
    </div>
  );
};

interface GoogleGymLocationPickerProps {
  lat: number;
  lng: number;
  isAr: boolean;
  onPickLocation: (lat: number, lng: number) => void;
  onOutsideIraq?: () => void;
}

export const GoogleGymLocationPicker: React.FC<GoogleGymLocationPickerProps> = ({
  lat,
  lng,
  isAr,
  onPickLocation,
  onOutsideIraq,
}) => {
  const apiStatus = useApiLoadingStatus();
  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: { lat, lng },
    zoom: 12,
  });

  useEffect(() => {
    setCameraProps((prev) => ({
      center: { lat, lng },
      zoom: prev.zoom ?? 12,
    }));
  }, [lat, lng]);

  const handleCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      const clicked = ev.detail?.latLng;
      if (clicked && typeof clicked.lat === 'number' && typeof clicked.lng === 'number') {
        if (!isWithinIraqBounds(clicked.lat, clicked.lng)) {
          onOutsideIraq?.();
          return;
        }
        onPickLocation(clicked.lat, clicked.lng);
      }
    },
    [onPickLocation, onOutsideIraq]
  );

  if (
    !GOOGLE_MAPS_API_KEY ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
        <span>
          {!GOOGLE_MAPS_API_KEY
            ? isAr
              ? 'الخريطة المدمجة غير مفعّلة حالياً — استخدم تحديد الموقع أو افتح الرابط مباشرة.'
              : 'Embedded map is unavailable right now — use GPS or open the link directly.'
            : isAr
              ? 'تعذّر تحميل خريطة Google — افتح الإحداثيات مباشرة.'
              : 'Could not load Google Maps — open coordinates directly.'}
        </span>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold underline shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{isAr ? 'خرائط Google' : 'Google Maps'}</span>
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <p className="text-[11px] text-neutral-500 flex items-center gap-1.5">
        <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        <span>
          {isAr
            ? 'اضغط على خريطة Google لتحديد موقع القاعة الدقيق مباشرة:'
            : 'Tap anywhere on Google Maps to set the exact gym pin:'}
        </span>
      </p>
      <div className="relative w-full h-[220px] rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800">
        <GoogleMap
          {...cameraProps}
          mapId="DEMO_MAP_ID"
          restriction={IRAQ_MAP_RESTRICTION}
          minZoom={5}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={GOOGLE_MAPS_ATTRIBUTION_IDS}
          onCameraChanged={handleCameraChange}
          onClick={handleMapClick}
          className="w-full h-full"
        >
          <AdvancedMarker position={{ lat, lng }} title={isAr ? 'موقع القاعة' : 'Gym Pin'}>
            <Pin background="#059669" borderColor="#064e3b" glyphColor="#ffffff" scale={1.15} />
          </AdvancedMarker>
        </GoogleMap>
      </div>
    </div>
  );
};
