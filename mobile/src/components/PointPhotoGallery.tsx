import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { resolvePhotoSource } from '@/points/photos';
import type { PointPhotoItem } from '@/points/types';
import { colors, radius, space, stroke } from '@/theme/tokens';

const ASPECT_RATIO = 4 / 3;
const GAP = space[2];

// Büyük yazıda metin sığsın: sabit oran yerine en az yükseklik (kutu büyüyebilir).
const placeholderSize = (width: number) => ({
  width,
  aspectRatio: undefined,
  minHeight: Math.round(width / ASPECT_RATIO),
});

function Placeholder({
  label,
  text,
  width,
  testID,
}: {
  label: string;
  text: string;
  width: number;
  testID: string;
}) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.frame, styles.placeholder, placeholderSize(width)]}
      testID={testID}
    >
      <Text maxFontSizeMultiplier={2} style={styles.placeholderText}>
        {text}
      </Text>
    </View>
  );
}

function GalleryPhoto({
  path,
  index,
  total,
  width,
}: {
  path: string;
  index: number;
  total: number;
  width: number;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const source = resolvePhotoSource(path);
  const label = t('points.detail.photoLabel', { index, total });
  if (!source || failed) {
    return (
      <Placeholder
        label={t('points.detail.photoErrorLabel', { index, total })}
        text={t('points.detail.photoError')}
        width={width}
        testID={`photo-error-${index}`}
      />
    );
  }
  return (
    <Image
      source={source}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      resizeMode="cover"
      onError={() => setFailed(true)}
      style={[styles.frame, { width }]}
      testID={`photo-${index}`}
    />
  );
}

// Yatay kaydırmalı galeri; her görselde "Fotoğraf i / n" etiketi ve altında aynı görünür sayaç.
// Fotoğraf yoksa "Henüz fotoğraf yok" kutusu.
export function PointPhotoGallery({ photos }: { photos: readonly PointPhotoItem[] }) {
  const { t } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  // İçerik dolgusu (space[4] her yan) kadar dar; birden çok fotoğrafta yan fotoğrafın ucu görünür.
  const full = Math.max(160, screenWidth - space[4] * 2);
  const width = photos.length > 1 ? Math.round(full * 0.88) : full;

  if (photos.length === 0) {
    return (
      <View
        accessible
        accessibilityLabel={t('points.detail.noPhotos')}
        style={[styles.frame, styles.placeholder, placeholderSize(full)]}
        testID="photos-empty"
      >
        <Text maxFontSizeMultiplier={2} style={styles.placeholderText}>
          {t('points.detail.noPhotos')}
        </Text>
      </View>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator
      contentContainerStyle={styles.row}
      testID="photo-gallery"
    >
      {photos.map((p, i) => (
        <View key={p.id} style={{ width, gap: space[1] }}>
          <GalleryPhoto path={p.storage_path} index={i + 1} total={photos.length} width={width} />
          {/* Görünür sayaç; okuyucuya zaten görselin etiketi verilir, yinelenmesin. */}
          <Text
            importantForAccessibility="no"
            accessibilityElementsHidden
            maxFontSizeMultiplier={2}
            style={styles.counter}
            testID={`photo-counter-${i + 1}`}
          >
            {photos.length > 1
              ? t('points.detail.photoCounterSwipe', { index: i + 1, total: photos.length })
              : t('points.detail.photoLabel', { index: i + 1, total: photos.length })}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: GAP },
  frame: {
    aspectRatio: ASPECT_RATIO,
    borderRadius: radius.md,
    backgroundColor: colors.border.subtle,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: space[3],
    borderWidth: stroke.strong,
    borderColor: colors.border.default,
    backgroundColor: colors.bg.surface,
  },
  placeholderText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text.primary },
  counter: { fontSize: 14, lineHeight: 18, color: colors.text.secondary },
});
