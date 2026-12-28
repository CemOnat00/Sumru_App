import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, type HostInstance, Image, StyleSheet, Text, View } from 'react-native';

import { FOCUS_DELAY_MS, focusNode } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { LiveText } from '@/components/LiveText';
import { MAX_POINT_PHOTOS } from '@/points/create-api';
import { prepareImageForUpload } from '@/points/photo-processing';
import type { DraftPhoto } from '@/points/types';
import { colors, radius, size, space, stroke, typography } from '@/theme/tokens';

interface PhotoPickerGridProps {
  photos: readonly DraftPhoto[];
  disabled?: boolean;
  hasError?: boolean;
  /** Hata varken "Fotoğraf ekle" etiketine eklenen hata metni. */
  errorText?: string | null;
  /** Form doğrulaması ilk hatalı alana odak verebilsin diye "Fotoğraf ekle" düğmesinin ref'i. */
  addButtonRef?: RefObject<HostInstance | null>;
  onAddPhoto: (photo: DraftPhoto) => void;
  onRemovePhoto: (id: string) => void;
  onPickerError: (message: string) => void;
}

// Fotoğraf kutusu dizisi (Figma E3/E4/E6, 9:140). En az 1 zorunlu, en fazla 5 fotoğraf.
// Kaldır düğmesi 44×44 pt, etiket "Fotoğraf <n>, kaldır". Ekleme/kaldırma görünür canlı metinle ve
// iOS duyurusuyla bildirilir; kaldırınca odak "Fotoğraf ekle"ye gider.
export function PhotoPickerGrid({
  photos,
  disabled = false,
  hasError = false,
  errorText = null,
  addButtonRef,
  onAddPhoto,
  onRemovePhoto,
  onPickerError,
}: PhotoPickerGridProps) {
  const { t } = useTranslation();
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [status, setStatus] = useState<{ text: string; tick: number } | null>(null);

  const ownAddRef = useRef<HostInstance | null>(null);
  const addRef = addButtonRef ?? ownAddRef;
  const firstOptionRef = useRef<HostInstance | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  const focusLater = useCallback((ref: RefObject<HostInstance | null>) => {
    timers.current.push(setTimeout(() => focusNode(ref.current), FOCUS_DELAY_MS));
  }, []);

  const say = (text: string) => setStatus((prev) => ({ text, tick: (prev?.tick ?? 0) + 1 }));

  const canAddMore = photos.length < MAX_POINT_PHOTOS && !disabled;
  const menuVisible = sourceMenuOpen && canAddMore;

  const toggleMenu = () => {
    const next = !sourceMenuOpen;
    setSourceMenuOpen(next);
    if (next) focusLater(firstOptionRef);
  };
  const closeMenu = () => {
    setSourceMenuOpen(false);
    focusLater(addRef);
  };

  const handlePick = async (source: 'camera' | 'gallery') => {
    setSourceMenuOpen(false);
    try {
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        onPickerError(
          source === 'camera'
            ? t('points.add.details.cameraPermissionDenied')
            : t('points.add.details.galleryPermissionDenied'),
        );
        return;
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });

      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      if (!asset?.uri) return;
      // Uzun kenar 1600 px'e indirilir, JPEG 0.8 (api_contract.md §3 önerisi).
      let processed;
      try {
        processed = await prepareImageForUpload(asset.uri);
      } catch {
        onPickerError(t('points.add.errors.photoUnreadable'));
        return;
      }
      onAddPhoto({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        uri: processed.uri,
        mimeType: processed.mimeType,
        status: 'ready',
      });
      say(t('points.add.details.photoAdded', { count: photos.length + 1, max: MAX_POINT_PHOTOS }));
    } catch {
      onPickerError(t('points.add.details.photoPickFailed'));
    }
  };

  const handleRemove = (id: string) => {
    onRemovePhoto(id);
    say(
      t('points.add.details.photoRemoved', {
        count: Math.max(photos.length - 1, 0),
        max: MAX_POINT_PHOTOS,
      }),
    );
    focusLater(addRef);
  };

  const addLabel = t('points.add.details.addPhoto');

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text maxFontSizeMultiplier={2} style={styles.label}>
          {t('points.add.details.photosLabel')}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.counter}>
          {t('points.add.details.photosCount', { count: photos.length, max: MAX_POINT_PHOTOS })}
        </Text>
      </View>

      <View style={styles.grid}>
        {photos.map((photo, idx) => {
          const index = idx + 1;
          const uploading = photo.status === 'uploading';
          const uploaded = photo.status === 'uploaded';
          const failed = photo.status === 'error';
          const imageLabel = uploaded
            ? t('points.add.details.photoUploadedSlot', { index, max: MAX_POINT_PHOTOS })
            : failed
              ? t('points.add.details.photoFailedSlot', { index, max: MAX_POINT_PHOTOS })
              : t('points.add.details.photoImage', { index, max: MAX_POINT_PHOTOS });
          return (
            <View
              key={photo.id}
              style={[styles.slot, styles.filledSlot]}
              testID={`photo-slot-${idx}`}
            >
              {uploading ? (
                <View
                  style={styles.uploadingBody}
                  accessible
                  accessibilityRole="text"
                  accessibilityLabel={t('points.add.details.photoUploadingSlot', { index })}
                  testID={`photo-uploading-${idx}`}
                >
                  <ActivityIndicator
                    size="small"
                    color={colors.action.primary}
                    importantForAccessibility="no"
                  />
                  <Text maxFontSizeMultiplier={2} style={styles.slotText}>
                    {t('common.loading')}
                  </Text>
                </View>
              ) : (
                <>
                  <Image
                    source={{ uri: photo.uri }}
                    style={styles.preview}
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={imageLabel}
                    accessibilityIgnoresInvertColors
                    testID={`photo-image-${idx}`}
                  />
                  {uploaded || failed ? (
                    <View
                      style={[styles.badge, failed ? styles.badgeFailed : null]}
                      accessible={false}
                    >
                      <MaterialIcon
                        name={failed ? 'error' : 'check_circle'}
                        size={16}
                        color={failed ? colors.status.errorBorder : colors.status.successBorder}
                      />
                      <Text maxFontSizeMultiplier={2} style={styles.badgeText}>
                        {failed
                          ? t('points.add.details.photoFailed')
                          : t('points.add.details.photoUploaded')}
                      </Text>
                    </View>
                  ) : null}
                  {!disabled && !uploaded ? (
                    <FocusPressable
                      accessibilityRole="button"
                      accessibilityLabel={t('points.add.details.removePhoto', { index })}
                      onPress={() => handleRemove(photo.id)}
                      style={styles.removeBtn}
                      testID={`remove-photo-${idx}`}
                    >
                      <View style={styles.removeBadge}>
                        <MaterialIcon name="close" size={18} color={colors.icon.onAction} />
                      </View>
                    </FocusPressable>
                  ) : null}
                </>
              )}
            </View>
          );
        })}

        {canAddMore ? (
          <FocusPressable
            ref={addRef}
            accessibilityRole="button"
            accessibilityLabel={errorText ? `${addLabel}. ${errorText}` : addLabel}
            accessibilityHint={t('points.add.details.addPhotoHint')}
            accessibilityState={{ expanded: sourceMenuOpen }}
            onPress={toggleMenu}
            testID="add-photo-button"
            style={[styles.slot, styles.emptySlot, hasError ? styles.emptySlotError : null]}
          >
            <MaterialIcon name="photo_camera" size={24} color={colors.icon.primary} />
            <Text maxFontSizeMultiplier={2} style={styles.slotText}>
              {addLabel}
            </Text>
          </FocusPressable>
        ) : null}
      </View>

      <LiveText message={status?.text ?? null} tick={status?.tick} testID="photo-status" />

      {menuVisible ? (
        <View
          style={styles.sourceMenu}
          accessibilityLabel={t('points.add.details.sourceMenuLabel')}
          testID="photo-source-menu"
        >
          <ActionButton
            ref={firstOptionRef}
            variant="secondary"
            fullWidth
            icon="photo_camera"
            label={t('points.add.details.pickCamera')}
            onPress={() => void handlePick('camera')}
            testID="pick-photo-camera"
          />
          <ActionButton
            variant="secondary"
            fullWidth
            icon="list"
            label={t('points.add.details.pickGallery')}
            onPress={() => void handlePick('gallery')}
            testID="pick-photo-gallery"
          />
          <ActionButton
            variant="secondary"
            fullWidth
            label={t('points.add.details.cancelPicker')}
            onPress={closeMenu}
            testID="pick-photo-cancel"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: space[2],
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  label: {
    ...typography.label,
    color: colors.text.primary,
    flexShrink: 1,
  },
  counter: {
    ...typography.note,
    color: colors.text.secondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[3],
  },
  // Sabit yükseklik yok: büyük yazıda içerik sarılır ve kutu uzar (taşma gizlenmez).
  slot: {
    width: 108,
    minHeight: 108,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySlot: {
    backgroundColor: colors.bg.surface,
    borderWidth: stroke.strong,
    borderStyle: 'dashed',
    borderColor: colors.border.strong,
    gap: space[1],
    padding: space[2],
  },
  emptySlotError: {
    borderColor: colors.status.errorBorder,
  },
  filledSlot: {
    backgroundColor: colors.bg.subtle,
  },
  preview: {
    width: '100%',
    height: 108,
    borderRadius: radius.md,
  },
  uploadingBody: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[1],
    padding: space[2],
  },
  slotText: {
    ...typography.note,
    color: colors.text.primary,
    textAlign: 'center',
  },
  badge: {
    position: 'absolute',
    left: space[1],
    bottom: space[1],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: space[1],
    borderRadius: radius.sm,
    borderWidth: stroke.default,
    borderColor: colors.border.default,
    backgroundColor: colors.bg.surface,
  },
  badgeFailed: {
    borderColor: colors.status.errorBorder,
  },
  badgeText: {
    ...typography.note,
    color: colors.text.primary,
  },
  removeBtn: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: size.minAction,
    height: size.minAction,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    padding: space[1],
  },
  removeBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.bg.inverse,
    borderWidth: stroke.strong,
    borderColor: colors.border.onMap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceMenu: {
    gap: space[2],
    marginTop: space[1],
  },
});
