import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDelayedAnnounce } from '@/a11y/announce';
import { ActionButton } from '@/components/ActionButton';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { RouteProfileLine } from '@/components/route/RouteProfileLine';
import { RouteFixtureBanner } from '@/components/route/RouteFixtureBanner';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { useProfile } from '@/profile/ProfileProvider';
import { useDebounced } from '@/points/hooks';
import { errorMessageKey } from '@/points/errors';
import { useDestinations } from '@/route/hooks';
import { placeToParams } from '@/route/params';
import type { Place } from '@/route/places';
import { matchesQuery, splitMatch } from '@/route/search';
import { colors, minTarget, radius, space, stroke, typography } from '@/theme/tokens';

const SEARCH_DEBOUNCE_MS = 300;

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

  const countText =
    searching && destinations.isSuccess
      ? t('route.destination.results', { count: filtered.length })
      : null;
  useDelayedAnnounce(countText);

  const [retried, setRetried] = useState(false);
  const choose = (place: Place) =>
    push({ pathname: '/route/start', params: placeToParams(place, 'd') });

  let body;
  if (destinations.isPending) {
    body = <StateMessage text={t('route.destination.loading')} busy testID="destination-loading" />;
  } else if (destinations.isError) {
    body = (
      <StateMessage
        text={t(errorMessageKey(destinations.error))}
        focusOnMount={retried}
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
        testID="destination-empty"
      >
        {searching ? (
          <ActionButton
            label={t('route.destination.clear')}
            hint={t('route.destination.clearHint')}
            onPress={() => setQuery('')}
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
          return (
            <FocusPressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={t('route.destination.itemLabel', { name: p.name, kind })}
              accessibilityHint={t('route.destination.itemHint')}
              onPress={() => choose(p)}
              style={styles.row}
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
        <Text maxFontSizeMultiplier={2} style={styles.searchLabel}>
          {t('route.destination.searchLabel')}
        </Text>
        <View style={styles.searchBox}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('route.destination.searchPlaceholder')}
            placeholderTextColor={colors.text.secondary}
            accessibilityLabel={t('route.destination.searchLabel')}
            accessibilityHint={t('route.destination.searchHint')}
            returnKeyType="search"
            autoCorrect={false}
            maxFontSizeMultiplier={2}
            style={styles.input}
            testID="destination-search"
          />
          {query.length > 0 ? (
            <FocusPressable
              accessibilityRole="button"
              accessibilityLabel={t('route.destination.clear')}
              accessibilityHint={t('route.destination.clearHint')}
              onPress={() => setQuery('')}
              style={styles.clear}
              testID="destination-clear"
            >
              <Text maxFontSizeMultiplier={2} style={styles.clearText}>
                ✕
              </Text>
            </FocusPressable>
          ) : null}
        </View>
        {/* Android'de canlı bölge; iOS'ta gecikmeli duyuru (yukarıda). Metin her durumda görünür. */}
        <View accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}>
          {countText ? (
            <Text maxFontSizeMultiplier={2} style={styles.count} testID="destination-count">
              {countText}
            </Text>
          ) : null}
        </View>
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
    minHeight: 48,
    paddingHorizontal: space[3],
    fontSize: 16,
    color: colors.text.primary,
  },
  clear: { width: minTarget, height: minTarget, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontSize: 20, fontWeight: '700', color: colors.text.primary },
  count: { ...typography.label, color: colors.text.primary },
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
  rowText: { flex: 1 },
  rowName: { ...typography.label, fontSize: 16, color: colors.text.primary },
  match: { fontWeight: '800', textDecorationLine: 'underline' },
  rowKind: { ...typography.note, color: colors.text.secondary },
});
