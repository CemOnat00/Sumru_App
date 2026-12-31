import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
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
// Fotoğraf yoksa "Henüz fotoğraf yok" satırı.
export function PointPhotoGallery({ photos }: { photos: readonly PointPhotoItem[] }) {
  const { t } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const [current, setCurrent] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // İçerik dolgusu (space[4] her yan) kadar dar; birden çok fotoğrafta yan fotoğrafın ucu görünür.
  const full = Math.max(160, screenWidth - space[4] * 2);
  const width = photos.length > 1 ? Math.round(full * 0.88) : full;

  if (photos.length === 0) {
    return (
      // Kısa satır: boş 4:3 kutu açıklamayı ve eğimi ekranın altına itiyordu.
      <View
        accessible
        accessibilityLabel={t('points.detail.noPhotos')}
        style={styles.empty}
        testID="photos-empty"
      >
        <MaterialIcon name="photo_camera" size={24} color={colors.icon.secondary} />
        <Text maxFontSizeMultiplier={2} style={styles.emptyText}>
          {t('points.detail.noPhotos')}
        </Text>
      </View>
    );
  }
  const total = photos.length;
  const step = width + GAP;
  const goTo = (i: number) => {
    const next = Math.min(total - 1, Math.max(0, i));
    setCurrent(next);
    scrollRef.current?.scrollTo({ x: next * step, animated: true });
  };
  return (
    <View style={styles.gallery} testID="photo-gallery">
      <ScrollView
        ref={scrollRef}
        testID="photo-scroll"
        horizontal
        showsHorizontalScrollIndicator
        contentContainerStyle={styles.row}
        onMomentumScrollEnd={(e) =>
          setCurrent(
            Math.min(total - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / step))),
          )
        }
      >
        {photos.map((p, i) => (
          <GalleryPhoto
            key={p.id}
            path={p.storage_path}
            index={i + 1}
            total={total}
            width={width}
          />
        ))}
      </ScrollView>
      {/* Görünür sayaç; kaydırma yerine düğmeyle de gezilir (WCAG 2.5.7). */}
      <Text
        accessibilityLiveRegion="polite"
        maxFontSizeMultiplier={2}
        style={styles.counter}
        testID="photo-counter"
      >
        {t('points.detail.photoCounterSwipe', { index: current + 1, total })}
      </Text>
      {total > 1 ? (
        <View style={styles.nav}>
          <ActionButton
            label={t('points.detail.photoPrev')}
            hint={t('points.detail.photoPrevHint')}
            disabled={current === 0}
            onPress={() => goTo(current - 1)}
            testID="photo-prev"
          />
          <ActionButton
            label={t('points.detail.photoNext')}
            hint={t('points.detail.photoNextHint')}
            disabled={current === total - 1}
            onPress={() => goTo(current + 1)}
            testID="photo-next"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gallery: { gap: space[2] },
  nav: { gap: space[2] },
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
  empty: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  emptyText: { flexShrink: 1, fontSize: 16, lineHeight: 22, color: colors.text.secondary },
  counter: { fontSize: 14, lineHeight: 18, color: colors.text.secondary },
});
