import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusOnMount } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import type { MapCoordinate } from '@/components/map/types';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { CAMPUS_BBOX } from '@/config/campus';
import { isFixtureSource } from '@/config/data-source';
import { useCurrentPositionResult } from '@/location/useCurrentPosition';
import { useForegroundLocationStatus } from '@/location/useForegroundLocationStatus';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { errorMessageKey } from '@/points/errors';
import { usePointsInFixedBbox } from '@/points/hooks';
import { buildListItems, type PointListItem } from '@/points/list-items';
import type { AccessibilityPointType } from '@/points/types';
import { colors, space } from '@/theme/tokens';

// Konum yanıtı bu süre içinde gelmezse liste uzaklıksız (türe göre) sıralanır.
const LOCATION_WAIT_MS = 5000;

const TYPE_ICON: Record<AccessibilityPointType, { icon: IconName; color: string }> = {
  ramp: { icon: 'accessible_forward', color: colors.poi.ramp },
  elevator: { icon: 'elevator', color: colors.poi.elevator },
  accessible_wc: { icon: 'wc', color: colors.poi.wc },
  accessible_parking: { icon: 'local_parking', color: colors.poi.parking },
  entrance: { icon: 'door_front', color: colors.poi.entrance },
};

function PointRow({ item, onPress }: { item: PointListItem; onPress: (id: string) => void }) {
  const { icon, color } = TYPE_ICON[item.type];
  return (
    <FocusPressable
      accessibilityRole="button"
      accessibilityLabel={item.accessibilityLabel}
      onPress={() => onPress(item.id)}
      style={styles.row}
      testID={`point-row-${item.id}`}
    >
      <View style={styles.rowIcon}>
        <MaterialIcon name={icon} size={24} color={color} />
      </View>
      <View style={styles.rowText}>
        {/* Metinler tek erişilebilir öğede (satır) okunur; ayrı odak durağı yok. */}
        <Text maxFontSizeMultiplier={2} style={styles.rowTitle}>
          {item.typeLabel}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.rowBody}>
          {item.description}
        </Text>
        <Text maxFontSizeMultiplier={2} style={styles.rowBody}>
          {item.meta}
        </Text>
      </View>
      <MaterialIcon name="chevron_right" size={24} color={colors.icon.primary} />
    </FocusPressable>
  );
}

export default function PointsScreen() {
  const { t } = useTranslation();
  const push = useGuardedPush();
  // Erişim: ekran okuyucu kullanıcısı haritasız ulaşabilsin diye haritadaki alan değil, kampüsün
  // tamamı (CAMPUS_BBOX) sorgulanır.
  const query = usePointsInFixedBbox(CAMPUS_BBOX);
  const locationStatus = useForegroundLocationStatus();
  const granted = locationStatus === 'granted';
  const { position, settled } = useCurrentPositionResult(granted);

  // Sıra bir kez belirlenir ve sonra değişmez: konum geç gelse, izin sonradan değişse de liste
  // kendiliğinden yeniden sıralanmaz. Konum ilk yanıta kadar (en çok LOCATION_WAIT_MS) yükleniyor.
  const [waitExpired, setWaitExpired] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaitExpired(true), LOCATION_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  const locationReady = locationStatus !== 'pending' && (!granted || settled);
  const [order, setOrder] = useState<{ origin: MapCoordinate | null } | null>(null);
  if (!order && (locationReady || waitExpired)) {
    setOrder({ origin: granted ? position : null });
  }

  const items = useMemo(
    () => (order ? buildListItems(query.data ?? [], order.origin, t) : []),
    [query.data, order, t],
  );

  // "Tekrar dene" sonrası kutu yeniden bağlanır; odak kaybolmasın diye yeni durum kutusuna
  // (veya liste gelirse sıralama metnine) verilir.
  const [retried, setRetried] = useState(false);
  const handleRetry = () => {
    setRetried(true);
    void query.refetch();
  };

  const hasData = query.data !== undefined;
  const showList = Boolean(order) && hasData && items.length > 0;
  const sortNoteRef = useFocusOnMount(retried && showList);

  let body;
  if (query.isError && !hasData) {
    body = (
      <StateMessage
        text={t(errorMessageKey(query.error))}
        focusOnMount={retried}
        testID="points-error"
      >
        <ActionButton
          label={t('common.retry')}
          hint={t('common.retryHint')}
          onPress={handleRetry}
          testID="points-retry"
        />
      </StateMessage>
    );
  } else if (!order || query.isPending) {
    body = (
      <StateMessage
        text={t('points.loading')}
        busy
        focusOnMount={retried}
        testID="points-loading"
      />
    );
  } else {
    body = (
      <>
        {/* Yenileme hatası önbellekteki veriyi gizlemez: liste kalır, üstüne hata kartı konur. */}
        {query.isError ? (
          <StateMessage text={t(errorMessageKey(query.error))} testID="points-error">
            <ActionButton
              label={t('common.retry')}
              hint={t('common.retryHint')}
              onPress={handleRetry}
              testID="points-retry"
            />
          </StateMessage>
        ) : null}
        {items.length === 0 ? (
          <StateMessage text={t('points.list.empty')} testID="points-empty" />
        ) : (
          <>
            <Text
              ref={sortNoteRef}
              maxFontSizeMultiplier={2}
              style={styles.sortNote}
              testID="points-sort-note"
            >
              {order.origin ? t('points.list.sortedByDistance') : t('points.list.sortedByType')}
            </Text>
            <FlatList
              data={items}
              keyExtractor={(i) => i.id}
              renderItem={({ item }) => (
                <PointRow item={item} onPress={(id) => push(`/point/${id}`)} />
              )}
              testID="points-list"
            />
          </>
        )}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('points.list.title')} />
      {isFixtureSource() ? (
        <View style={styles.sample}>
          <SampleDataNotice />
        </View>
      ) : null}
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sample: { marginHorizontal: space[4], marginTop: space[2] },
  container: { flex: 1, backgroundColor: colors.bg.surface },
  sortNote: {
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    fontSize: 15,
    lineHeight: 20,
    color: colors.text.secondary,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.border.subtle,
  },
  // Uzun açıklamalı satırda ikon başlıkla hizalı kalsın.
  rowIcon: { width: 32, alignItems: 'center', alignSelf: 'flex-start' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.text.primary },
  rowBody: { fontSize: 15, lineHeight: 20, color: colors.text.secondary },
});
