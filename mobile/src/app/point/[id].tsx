import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ActionButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { errorMessageKey } from '@/points/errors';
import { usePointDetail } from '@/points/hooks';
import type { PointDetailRow } from '@/points/types';
import { colors, radius, space, stroke } from '@/theme/tokens';

function DetailRow({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('points.detail.row', { label, value })}
      style={styles.detailRow}
    >
      <Text maxFontSizeMultiplier={2} style={styles.label}>
        {label}
      </Text>
      <Text maxFontSizeMultiplier={2} style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

// T-58 bu bileşene fotoğraf galerisi, oy verme ve rota düğmesi ekleyecek.
function PointDetailContent({ point }: { point: PointDetailRow }) {
  const { t } = useTranslation();
  const none = t('points.detail.notSpecified');
  return (
    <ScrollView contentContainerStyle={styles.content} testID="point-detail">
      <DetailRow label={t('points.detail.type')} value={t(`points.type.${point.type}`)} />
      {/* Durum her zaman yazıyla verilir (renk/ikon yetmez). */}
      <DetailRow label={t('points.detail.status')} value={t(`points.status.${point.status}`)} />
      <DetailRow label={t('points.detail.description')} value={point.description} />
      <DetailRow
        label={t('points.detail.slope')}
        value={
          point.slope_pct === null
            ? none
            : t('points.detail.slopeValue', { value: point.slope_pct })
        }
      />
      <DetailRow
        label={t('points.detail.width')}
        value={
          point.width_cm === null ? none : t('points.detail.widthValue', { value: point.width_cm })
        }
      />
      <DetailRow label={t('points.detail.photos')} value={String(point.photos.length)} />
      <DetailRow label={t('points.detail.approvals')} value={String(point.approve_count)} />
      <DetailRow label={t('points.detail.rejections')} value={String(point.reject_count)} />
    </ScrollView>
  );
}

export default function PointDetailScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const query = usePointDetail(id);
  const point = query.data;

  let body;
  if (query.isPending) {
    body = <StateMessage text={t('points.detail.loading')} busy testID="detail-loading" />;
  } else if (query.isError) {
    body = (
      <StateMessage text={t(errorMessageKey(query.error))} testID="detail-error">
        <ActionButton
          label={t('common.retry')}
          hint={t('common.retryHint')}
          onPress={() => void query.refetch()}
          testID="detail-retry"
        />
      </StateMessage>
    );
  } else if (!point) {
    body = <StateMessage text={t('points.detail.notFound')} testID="detail-not-found" />;
  } else {
    body = <PointDetailContent point={point} />;
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title={point ? t(`points.type.${point.type}`) : t('points.detail.title')} />
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  content: { padding: space[4], gap: space[3] },
  detailRow: {
    gap: space[1],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.subtle,
  },
  label: { fontSize: 14, lineHeight: 18, color: colors.text.secondary },
  value: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.text.primary },
});
