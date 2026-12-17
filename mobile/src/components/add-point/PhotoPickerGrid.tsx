import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/ActionButton';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { MAX_POINT_PHOTOS } from '@/points/create-api';
import type { DraftPhoto } from '@/points/types';
import { colors, radius, size, space, stroke, typography } from '@/theme/tokens';

interface PhotoPickerGridProps {
  photos: readonly DraftPhoto[];
  disabled?: boolean;
  hasError?: boolean;
  onAddPhoto: (photo: DraftPhoto) => void;
  onRemovePhoto: (id: string) => void;
  onPickerError: (message: string) => void;
}

// Fotoğraf kutusu dizisi (Figma E3/E4/E6, 9:140). En az 1 zorunlu, en fazla 5 fotoğraf.
// Kaldır düğmesi 44×44 pt, etiket "Fotoğraf <n>, kaldır".
export function PhotoPickerGrid({
  photos,
  disabled = false,
  hasError = false,
  onAddPhoto,
  onRemovePhoto,
  onPickerError,
}: PhotoPickerGridProps) {
  const { t } = useTranslation();
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);

  const canAddMore = photos.length < MAX_POINT_PHOTOS && !disabled;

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
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.8,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.8,
            });

      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      if (!asset?.uri) return;
      onAddPhoto({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'image/jpeg',
        status: 'ready',
      });
    } catch {
      onPickerError(t('points.add.details.photoPickFailed'));
    }
  };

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
          const uploading = photo.status === 'uploading';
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
                  accessibilityLabel={t('points.add.details.photoUploading')}
                >
                  <ActivityIndicator size="small" color={colors.action.primary} />
                  <Text maxFontSizeMultiplier={2} style={styles.slotText}>
                    {t('points.add.details.photoUploading')}
                  </Text>
                </View>
              ) : (
                <>
                  <Image
                    source={{ uri: photo.uri }}
                    style={styles.preview}
                    accessibilityIgnoresInvertColors
                  />
                  {!disabled ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('points.add.details.removePhoto', { index: idx + 1 })}
                      onPress={() => onRemovePhoto(photo.id)}
                      style={styles.removeBtn}
                      testID={`remove-photo-${idx}`}
                    >
                      <View style={styles.removeBadge}>
                        <MaterialIcon name="close" size={18} color={colors.icon.onAction} />
                      </View>
                    </Pressable>
                  ) : null}
                </>
              )}
            </View>
          );
        })}

        {canAddMore ? (
          <FocusPressable
            accessibilityRole="button"
            accessibilityLabel={t('points.add.details.addPhoto')}
            accessibilityHint={t('points.add.details.addPhotoHint')}
            onPress={() => setSourceMenuOpen((open) => !open)}
            testID="add-photo-button"
            style={[styles.slot, styles.emptySlot, hasError ? styles.emptySlotError : null]}
          >
            <MaterialIcon name="photo_camera" size={24} color={colors.icon.primary} />
            <Text maxFontSizeMultiplier={2} style={styles.slotText}>
              {t('points.add.details.addPhoto')}
            </Text>
          </FocusPressable>
        ) : null}
      </View>

      {sourceMenuOpen && canAddMore ? (
        <View style={styles.sourceMenu} testID="photo-source-menu">
          <ActionButton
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
  },
  label: {
    ...typography.label,
    color: colors.text.primary,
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
  slot: {
    width: 108,
    height: 108,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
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
    height: '100%',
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
