import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';

import type { MapCoordinate } from '@/components/map/types';

import { checkNearbyPoints, submitPointWithPhotos } from './create-api';
import { clearAddPointDraft, saveAddPointDraft } from './draft-storage';
import {
  ERROR_KEY_SUBMIT_FAILED,
  ERROR_KEY_UNKNOWN,
  errorMessageKey,
  isLocalPhotoError,
  isNearbyDuplicateError,
  isNetworkError,
  isPartialSubmitError,
} from './errors';
import type { AccessibilityPointType, DraftPhoto, NearbyPointRow } from './types';

interface UseSubmitPointArgs {
  userId: string;
  coordinate: MapCoordinate;
  pointType: AccessibilityPointType | null;
  description: string;
  photos: DraftPhoto[];
  setPhotos: Dispatch<SetStateAction<DraftPhoto[]>>;
  announce: (message: string) => void;
  cancelAnnounce: () => void;
  onSuccess: () => void;
}

// Taslağa yazılırken yüklenmiş fotoğraflar "uploaded" kalır, diğerleri yeniden denenmek üzere "ready" olur.
function toDraftPhotos(photos: DraftPhoto[], uploadedIds: readonly string[] = []): DraftPhoto[] {
  return photos.map((p) => ({
    ...p,
    status: p.status === 'uploaded' || uploadedIds.includes(p.id) ? 'uploaded' : 'ready',
  }));
}

// Gönderim mantığı (E4/E5/E6): nokta oluşturma, fotoğraf yükleme, çevrimdışı taslak, yinelenen nokta.
// - Nokta oluştuktan sonra fotoğraf adımı yarıda kalırsa `pointId` tutulur; "Tekrar dene" noktayı
//   yeniden oluşturmaz, yalnızca eksik fotoğrafları yükler.
// - check_nearby_points tür adımından sonra bir kez çalışır (geri dönülürse iptal edilir); sunucu
//   yinelenen hatası verirse bu sonuç yeniden kullanılır.
export function useSubmitPoint({
  userId,
  coordinate,
  pointType,
  description,
  photos,
  setPhotos,
  announce,
  cancelAnnounce,
  onSuccess,
}: UseSubmitPointArgs) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [nearbyPoints, setNearbyPoints] = useState<NearbyPointRow[]>([]);
  const [pointId, setPointId] = useState<string | null>(null);

  const inFlight = useRef(false);
  const pointIdRef = useRef<string | null>(null);
  const nearbyRef = useRef<NearbyPointRow[]>([]);
  const precheckToken = useRef(0);

  const applyNearby = useCallback((rows: NearbyPointRow[]) => {
    nearbyRef.current = rows;
    setNearbyPoints(rows);
  }, []);

  const adoptPointId = useCallback((next: string | null) => {
    pointIdRef.current = next;
    setPointId(next);
  }, []);

  // Tür adımından sonra isteğe bağlı ön kontrol. Hata akışı engellemez; kullanıcı geri dönerse
  // `cancelPrecheck` eski sonucun gösterilmesini önler.
  const startPrecheck = useCallback(
    (type: AccessibilityPointType) => {
      const token = ++precheckToken.current;
      applyNearby([]);
      void checkNearbyPoints({ type, lat: coordinate.latitude, lng: coordinate.longitude })
        .then((rows) => {
          if (token !== precheckToken.current || rows.length === 0) return;
          applyNearby(rows);
          announce(
            t('points.add.duplicate.banner', {
              distance: Math.round(rows[0].distance_m),
              description: rows[0].description,
            }),
          );
        })
        .catch(() => {});
    },
    [announce, applyNearby, coordinate.latitude, coordinate.longitude, t],
  );
  const cancelPrecheck = useCallback(() => {
    precheckToken.current += 1;
  }, []);

  const reset = useCallback(() => {
    cancelPrecheck();
    inFlight.current = false;
    applyNearby([]);
    adoptPointId(null);
    setSubmitting(false);
    setSubmitError(null);
    setOfflineSaved(false);
  }, [adoptPointId, applyNearby, cancelPrecheck]);

  const clearSubmitError = useCallback(() => setSubmitError(null), []);

  const submit = useCallback(
    async (confirmDuplicate = false) => {
      if (inFlight.current || !pointType) return;
      inFlight.current = true;
      setSubmitError(null);
      setOfflineSaved(false);
      setSubmitting(true);

      const markStatus = (photoId: string, status: DraftPhoto['status']) =>
        setPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, status } : p)));

      try {
        await submitPointWithPhotos({
          userId,
          input: {
            type: pointType,
            lat: coordinate.latitude,
            lng: coordinate.longitude,
            description: description.trim(),
            confirmDuplicate,
          },
          photos,
          existingPointId: pointIdRef.current,
          onPhotoStatus: markStatus,
        });
        // Bekleyen "gönderiliyor" duyurusu başarı ekranında okunmasın.
        cancelAnnounce();
        await clearAddPointDraft(userId);
        void queryClient.invalidateQueries({ queryKey: ['points'] });
        onSuccess();
      } catch (error) {
        const partial = isPartialSubmitError(error) ? error : null;
        if (partial) adoptPointId(partial.pointId);
        const key = errorMessageKey(error);

        if (isLocalPhotoError(error)) {
          // Yerel dosya sorunu ağ hatası değildir: taslak kaydedilmez, kullanıcı fotoğrafı yeniden seçer.
          const msg = t(key);
          setSubmitError(partial ? `${t('points.add.errors.partialUpload')} ${msg}` : msg);
          announce(msg);
        } else if (isNetworkError(error)) {
          await saveAddPointDraft(userId, {
            coordinate,
            type: pointType,
            description,
            photos: toDraftPhotos(photos, partial?.uploadedPhotoIds),
            pointId: pointIdRef.current,
          });
          setOfflineSaved(true);
          announce(t('points.add.offline.banner'));
        } else if (!partial && isNearbyDuplicateError(error)) {
          // Ön kontrol sonucu varsa yeniden kullanılır; yoksa tek kez sorgulanır.
          if (nearbyRef.current.length === 0) {
            try {
              applyNearby(
                await checkNearbyPoints({
                  type: pointType,
                  lat: coordinate.latitude,
                  lng: coordinate.longitude,
                }),
              );
            } catch {
              // Yakın kayıt listesi alınamazsa yine genel yinelenen mesajı gösterilir.
            }
          }
          const msg = t(key);
          setSubmitError(msg);
          announce(msg);
        } else {
          const base = t(key === ERROR_KEY_UNKNOWN ? ERROR_KEY_SUBMIT_FAILED : key);
          const msg = partial ? `${t('points.add.errors.partialUpload')} ${base}` : base;
          if (partial) {
            // Çıkılırsa "Sürdür" ile yalnızca eksik fotoğraflar tamamlansın.
            await saveAddPointDraft(userId, {
              coordinate,
              type: pointType,
              description,
              photos: toDraftPhotos(photos, partial.uploadedPhotoIds),
              pointId: partial.pointId,
            });
          }
          setSubmitError(msg);
          announce(msg);
        }
      } finally {
        inFlight.current = false;
        setSubmitting(false);
      }
    },
    [
      adoptPointId,
      announce,
      applyNearby,
      cancelAnnounce,
      coordinate,
      description,
      onSuccess,
      photos,
      pointType,
      queryClient,
      setPhotos,
      t,
      userId,
    ],
  );

  return {
    submit,
    submitting,
    submitError,
    clearSubmitError,
    offlineSaved,
    nearbyPoints,
    pointId,
    adoptPointId,
    startPrecheck,
    cancelPrecheck,
    reset,
  };
}

export type SubmitPointState = ReturnType<typeof useSubmitPoint>;
