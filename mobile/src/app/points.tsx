import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { DEFAULT_REGION } from '@/config/default-region';
import { useCurrentPosition } from '@/location/useCurrentPosition';
import { useForegroundLocationStatus } from '@/location/useForegroundLocationStatus';
import { errorMessageKey } from '@/points/errors';
import { usePointsInBbox } from '@/points/hooks';
import { buildListItems, type PointListItem } from '@/points/list-items';
import type { AccessibilityPointType } from '@/points/types';
import { colors, space } from '@/theme/tokens';

const TYPE_ICON: Record<AccessibilityPointType, { icon: IconName; color: string }> = {
  ramp: { icon: 'accessible_forward', color: colors.poi.ramp },
  elevator: { icon: 'elevator', color: colors.poi.elevator },
  accessible_wc: { icon: 'wc', color: colors.poi.wc },
  accessible_parking: { icon: 'local_parking', color: colors.poi.parking },
};

function PointRow({ item, onPress }: { item: PointListItem; onPress: (id: string) => void }) {
  const { t } = useTranslation();
  const { icon, color } = TYPE_ICON[item.type];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.accessibilityLabel}
      accessibilityHint={t('points.list.rowHint')}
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
    </Pressable>
  );
}

export default function PointsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  // Erişim: ekran okuyucu kullanıcısı haritasız ulaşabilsin diye haritadaki alan değil, varsayılan
  // bölgenin (kampüs) tamamı sorgulanır.
  const query = usePointsInBbox(DEFAULT_REGION);
  const locationStatus = useForegroundLocationStatus();
  const origin = useCurrentPosition(locationStatus === 'granted');

  const items = useMemo(() => buildListItems(query.data ?? [], origin, t), [query.data, origin, t]);

  let body;
  if (query.isPending) {
    body = <StateMessage text={t('points.loading')} busy testID="points-loading" />;
  } else if (query.isError) {
    body = (
      <StateMessage text={t(errorMessageKey(query.error))} testID="points-error">
        <ActionButton
          label={t('common.retry')}
          hint={t('common.retryHint')}
          onPress={() => void query.refetch()}
          testID="points-retry"
        />
      </StateMessage>
    );
  } else if (items.length === 0) {
    body = <StateMessage text={t('points.empty')} testID="points-empty" />;
  } else {
    body = (
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => (
          <PointRow item={item} onPress={(id) => router.push(`/point/${id}`)} />
        )}
        testID="points-list"
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={t('points.list.title')} />
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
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
  rowIcon: { width: 32, alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.text.primary },
  rowBody: { fontSize: 15, lineHeight: 20, color: colors.text.secondary },
});
