import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FOCUS_DELAY_MS, focusNode } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { FocusPressable } from '@/components/FocusPressable';
import { FormButton } from '@/components/FormButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { LiveStatus } from '@/components/route/LiveStatus';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { BUILDING_INFO_CODES } from '@/config/building-info';
import { useProfile } from '@/profile/ProfileProvider';
import { useDebounced } from '@/points/hooks';
import { errorMessageKey } from '@/points/errors';
import { useDestinations } from '@/route/hooks';
import { placeToParams } from '@/route/params';
import type { Place } from '@/route/places';
import { matchesQuery, splitMatch } from '@/route/search';
import { colors, minTarget, radius, space, stroke, typography } from '@/theme/tokens';

const SEARCH_DEBOUNCE_MS = 300;
const INPUT_FONT_SIZE = 16;
const INPUT_MAX_FONT_SCALE = 2;
const INPUT_LINE_RATIO = 1.3;
const INPUT_PAD_V = space[2];

/**
 * Yazı ölçeğiyle büyüyen kutu: sabit yükseklik büyük yazıda metni keserdi. lineHeight verilmez:
 * RN onu yazı ölçeğiyle kendisi de büyütür, metin kutunun altına kayıp kırpılıyordu.
 */
function searchInputMetrics(fontScale: number) {
  const scale = Math.min(Math.max(fontScale, 1), INPUT_MAX_FONT_SCALE);
  const textHeight = Math.ceil(INPUT_FONT_SIZE * scale * INPUT_LINE_RATIO);
  return { minHeight: Math.max(48, textHeight + INPUT_PAD_V * 2) };
}

function kindLabel(place: Place, t: (k: string) => string): string {
  return place.kind === 'poi' && place.category
    ? t(`route.category.${place.category}`)
    : t(`route.kind.${place.kind}`);
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const parts = splitMatch(name, query);
  return (
    <Text maxFontSizeMultiplier={2} style={styles.rowName}>
      {parts ? (
        <>
          {parts.before}
          <Text style={styles.match}>{parts.match}</Text>
          {parts.after}
        </>
      ) : (
        name
      )}
    </Text>
  );
}

// C1: adla arama + gruplu liste. Sonuç sayısı görünür ve duyurulur (debounce sonrası).
export default function RouteDestinationScreen() {
  const { t } = useTranslation();
  const push = useGuardedPush();
  const { routeProfile } = useProfile();
  const destinations = useDestinations(routeProfile);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, SEARCH_DEBOUNCE_MS);
  const searching = debounced.trim().length > 0;

  const filtered = useMemo(
    () => (destinations.data ?? []).filter((p) => matchesQuery(p.name, debounced)),
    [destinations.data, debounced],
  );
  const groups = useMemo(() => {
    const buildings = filtered.filter((p) => p.kind === 'building');
    const places = filtered.filter((p) => p.kind !== 'building');
    return [
      { key: 'buildings', title: t('route.destination.sectionBuildings'), items: buildings },
      { key: 'places', title: t('route.destination.sectionPlaces'), items: places },
    ].filter((g) => g.items.length > 0);
  }, [filtered, t]);

  // Tek durum bölgesi (LiveStatus, hep bağlı): yükleniyor -> sayaç. Sonuç 0 iken sayaç yok;
  // yalnızca "sonuç yok" mesajı duyurulur (iki ayrı duyuru çakışmasın).
  const loading = destinations.isPending;
  const statusText = loading
    ? t('route.destination.loading')
    : destinations.isSuccess && filtered.length > 0
      ? searching
        ? t('route.destination.results', { count: filtered.length })
        : t('route.destination.listed', { count: filtered.length })
      : '';

  // Arama temizlenince odak (ekran okuyucu ve klavye) yeniden kutuya döner.
  const { fontScale } = useWindowDimensions();
  const inputMetrics = searchInputMetrics(fontScale);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const clearSearch = () => {
    setQuery('');
    inputRef.current?.focus();
    setTimeout(() => focusNode(inputRef.current), FOCUS_DELAY_MS);
  };

  const [retried, setRetried] = useState(false);
  const choose = (place: Place) =>
    push({ pathname: '/route/start', params: placeToParams(place, 'd') });

  let body;
  if (destinations.isPending) {
    body = null; // yükleniyor metni ve göstergesi yukarıdaki durum bölgesinde
  } else if (destinations.isError) {
    body = (
      <StateMessage
        text={t(errorMessageKey(destinations.error))}
        focusOnMount={retried}
        flush
        testID="destination-error"
      >
        <ActionButton
          label={t('common.retry')}
          hint={t('common.retryHint')}
          onPress={() => {
            setRetried(true);
            void destinations.refetch();
          }}
          testID="destination-retry"
        />
      </StateMessage>
    );
  } else if (filtered.length === 0) {
    body = (
      <StateMessage
        text={
          searching
            ? t('route.destination.noResults', { query: debounced.trim() })
            : t('route.destination.empty')
        }
        flush
        testID="destination-empty"
      >
        {searching ? (
          <ActionButton
            label={t('route.destination.clear')}
            hint={t('route.destination.clearHint')}
            onPress={clearSearch}
            testID="destination-empty-clear"
          />
        ) : null}
      </StateMessage>
    );
  } else {
    body = groups.map((g) => (
      <View key={g.key}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.section}>
          {g.title}
        </Text>
        {g.items.map((p) => {
          const kind = kindLabel(p, t);
          const infoCode =
            p.kind === 'building' && p.buildingCode && BUILDING_INFO_CODES.includes(p.buildingCode)
              ? p.buildingCode
              : null;
          return (
            // Düğme satırın kardeşidir: iç içe dokunma alanı yok.
            <View key={p.id} style={infoCode ? styles.withAction : null}>
              <FocusPressable
                accessibilityRole="button"
                accessibilityLabel={t('route.destination.itemLabel', { name: p.name, kind })}
                onPress={() => choose(p)}
                style={[styles.row, infoCode ? styles.rowWithAction : null]}
                testID={`destination-item-${p.id}`}
              >
                <View style={styles.rowText}>
                  <HighlightedName name={p.name} query={debounced} />
                  <Text maxFontSizeMultiplier={2} style={styles.rowKind}>
                    {kind}
                  </Text>
                </View>
                <MaterialIcon name="chevron_right" size={24} color={colors.icon.primary} />
              </FocusPressable>
              {infoCode ? (
                <FormButton
                  variant="text"
                  label={t('buildingInfo.title')}
                  accessibilityLabel={`${t('buildingInfo.title')}, ${p.name}`}
                  hint={t('buildingInfo.openHint')}
                  onPress={() => push({ pathname: '/building/[code]', params: { code: infoCode } })}
                  testID={`destination-info-${p.id}`}
                />
              ) : null}
            </View>
          );
        })}
      </View>
    ));
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('route.destination.title')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <RouteProfileLine />
        <RouteFixtureBanner />
        {/* Görünür etiket; ekran okuyucu etiketi TextInput'tadır (çift okuma olmasın). */}
        <Text accessible={false} maxFontSizeMultiplier={2} style={styles.searchLabel}>
          {t('route.destination.searchLabel')}
        </Text>
        <View style={styles.searchBox}>
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder={t('route.destination.searchPlaceholder')}
            placeholderTextColor={colors.text.secondary}
            accessibilityLabel={t('route.destination.searchLabel')}
            accessibilityHint={t('route.destination.searchHint')}
            returnKeyType="search"
            autoCorrect={false}
            maxFontSizeMultiplier={INPUT_MAX_FONT_SCALE}
            style={[styles.input, inputMetrics]}
            testID="destination-search"
          />
          {query.length > 0 ? (
            <FocusPressable
              accessibilityRole="button"
              accessibilityLabel={t('route.destination.clear')}
              accessibilityHint={t('route.destination.clearHint')}
              onPress={clearSearch}
              style={styles.clear}
              testID="destination-clear"
            >
              <MaterialIcon name="close" size={24} color={colors.icon.primary} />
            </FocusPressable>
          ) : null}
        </View>
        <LiveStatus
          text={statusText}
          busy={loading}
          testID={loading ? 'destination-loading' : 'destination-count'}
          style={styles.count}
        />
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[2] },
  searchLabel: { ...typography.label, marginTop: space[2], color: colors.text.primary },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  input: {
    flex: 1,
    paddingHorizontal: space[3],
    paddingVertical: INPUT_PAD_V,
    fontSize: INPUT_FONT_SIZE,
    color: colors.text.primary,
  },
  clear: { width: minTarget, height: minTarget, alignItems: 'center', justifyContent: 'center' },
  count: { ...typography.label },
  section: { ...typography.title, marginTop: space[3], color: colors.text.primary },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  // Ayraç, satır + "Bina bilgisi" düğmesi grubunun altındadır.
  withAction: { borderBottomWidth: 1, borderBottomColor: colors.border.subtle },
  rowWithAction: { borderBottomWidth: 0 },
  rowText: { flex: 1 },
  rowName: { ...typography.label, fontSize: 16, color: colors.text.primary },
  match: { fontWeight: '800', textDecorationLine: 'underline' },
  rowKind: { ...typography.note, color: colors.text.secondary },
});
