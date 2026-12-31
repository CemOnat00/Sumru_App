import type { TFunction } from 'i18next';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type HostInstance,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusOnMount } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { FormButton } from '@/components/FormButton';
import { InfoStrip } from '@/components/InfoStrip';
import { LoginPrompt } from '@/components/LoginPrompt';
import { PointPhotoGallery } from '@/components/PointPhotoGallery';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { StatusBadge } from '@/components/StatusBadge';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StateMessage } from '@/components/StateMessage';
import { INDOOR_POINT_TYPES } from '@/config/route-targets';
import i18n from '@/i18n';
import { useGuardedPush } from '@/navigation/useGuardedPush';
import { formatNumber } from '@/points/distance';
import { errorMessageKey } from '@/points/errors';
import { formatCreatedDate } from '@/points/format';
import { usePointDetail } from '@/points/hooks';
import { isUuid } from '@/points/validate';
import type { PointDetailRow } from '@/points/types';
import { colors, radius, space, stroke } from '@/theme/tokens';

function DetailRow({
  label,
  value,
  spokenValue,
  rowRef,
}: {
  label: string;
  value: string;
  /** Ekran okuyucu için farklı okunuş (ör. "yüzde 8", "120 santimetre"); görünür metin değişmez. */
  spokenValue?: string;
  rowRef?: React.Ref<HostInstance>;
}) {
  const { t } = useTranslation();
  return (
    <View
      ref={rowRef}
      accessible
      accessibilityLabel={t('points.detail.row', { label, value: spokenValue ?? value })}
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

const ACTIONS_MAX_HEIGHT_RATIO = 0.5;
// Rota hedef adında açıklamanın en çok bu kadar karakteri kullanılır.
const ROUTE_NAME_DESCRIPTION_CHARS = 40;

// "Rampa: Ana giriş yanındaki rampa": yalnızca tür değil, noktayı ayırt eden bağlam da yazılır.
// Açıklama boşsa yalnızca tür.
function pointRouteName(point: PointDetailRow, t: TFunction): string {
  const type = t(`points.type.${point.type}`);
  const raw = point.description.trim();
  if (!raw) return type;
  const description =
    raw.length > ROUTE_NAME_DESCRIPTION_CHARS
      ? `${raw.slice(0, ROUTE_NAME_DESCRIPTION_CHARS).trimEnd()}…`
      : raw;
  return t('route.entry.pointName', { type, description });
}

// İçerik kayar; eylemler altta sabit kalır (Figma B3). Birincil eylem "Buraya rota": hedef
// seçimi atlanır, doğrudan başlangıç seçimine gidilir (hedef adı tür etiketidir). Bina içi türlerde
// düğmenin yerinde neden olmadığını ve ne yapılacağını söyleyen not durur.
function PointActions({ point }: { point: PointDetailRow }) {
  const { t } = useTranslation();
  const router = useRouter();
  const push = useGuardedPush();
  const { height } = useWindowDimensions();
  const indoor = INDOOR_POINT_TYPES.includes(point.type);
  const showOnMap = () =>
    router.navigate({
      pathname: '/',
      params: {
        focusLat: String(point.lat),
        focusLng: String(point.lng),
        focusId: point.id,
        focusTick: String(Date.now()),
      },
    } as never);
  const routeHere = () =>
    push({
      pathname: '/route/start',
      params: {
        dLat: String(point.lat),
        dLng: String(point.lng),
        dName: pointRouteName(point, t),
        dKind: 'point',
      },
    });
  return (
    <View style={styles.actions} testID="point-actions">
      <ScrollView
        testID="point-actions-scroll"
        style={{ maxHeight: height * ACTIONS_MAX_HEIGHT_RATIO }}
        contentContainerStyle={styles.actionsContent}
      >
        {point.status !== 'rejected' && indoor ? (
          <InfoStrip text={t('points.detail.indoorNoRoute')} testID="indoor-no-route" />
        ) : null}
        {point.status !== 'rejected' && !indoor ? (
          <FormButton
            variant="primary"
            label={t('route.entry.toHere')}
            hint={t('route.entry.toHereHint')}
            onPress={routeHere}
            testID="route-here"
          />
        ) : null}
        <ActionButton
          label={t('points.detail.showOnMap')}
          hint={t('points.detail.showOnMapHint')}
          onPress={showOnMap}
          testID="show-on-map"
        />
        <LoginPrompt />
      </ScrollView>
    </View>
  );
}

function PointDetailContent({
  point,
  focusOnMount,
}: {
  point: PointDetailRow;
  focusOnMount: boolean;
}) {
  const { t } = useTranslation();
  const firstRowRef = useFocusOnMount(focusOnMount);
  const none = t('points.detail.notSpecified');
  const created = formatCreatedDate(point.created_at, i18n.language);
  // Girişin eğimi olmaz; genişlik kapınındır.
  const isEntrance = point.type === 'entrance';
  return (
    <>
      <ScrollView contentContainerStyle={styles.content} testID="point-detail">
        <SampleDataNotice />
        <PointPhotoGallery photos={point.photos} />
        {/* Durum her zaman yazı + şekille verilir (renk tek başına bilgi taşımaz). */}
        {point.status === 'rejected' ? (
          <DetailRow
            rowRef={firstRowRef}
            label={t('points.detail.status')}
            value={t(`points.status.${point.status}`)}
            spokenValue={t('points.a11yLabel', {
              type: t(`points.type.${point.type}`),
              name: t(`points.status.${point.status}`),
            })}
          />
        ) : (
          <StatusBadge
            ref={firstRowRef}
            status={point.status}
            text={t(`points.detail.statusBadge.${point.status}`)}
            a11yLabel={t('points.a11yLabel', {
              type: t(`points.type.${point.type}`),
              name: t(`points.detail.statusBadge.${point.status}`),
            })}
          />
        )}
        {point.status === 'pending' ? (
          <InfoStrip text={t('points.detail.pendingNotice')} testID="pending-notice" />
        ) : null}
        <DetailRow label={t('points.detail.description')} value={point.description} />
        {isEntrance ? null : (
          <DetailRow
            label={t('points.detail.slope')}
            value={
              point.slope_pct === null
                ? none
                : t('points.detail.slopeValue', { value: formatNumber(point.slope_pct) })
            }
            spokenValue={
              point.slope_pct === null
                ? undefined
                : t('points.detail.slopeValueA11y', { value: formatNumber(point.slope_pct) })
            }
          />
        )}
        <DetailRow
          label={t(isEntrance ? 'points.detail.doorWidth' : 'points.detail.width')}
          value={
            point.width_cm === null
              ? none
              : t('points.detail.widthValue', { value: formatNumber(point.width_cm) })
          }
          spokenValue={
            point.width_cm === null
              ? undefined
              : t('points.detail.widthValueA11y', { value: formatNumber(point.width_cm) })
          }
        />
        {created ? <DetailRow label={t('points.detail.createdAt')} value={created} /> : null}
        {/* Oylama yok (Dönem 2); sayılar yalnızca salt okunur bilgi. */}
        <DetailRow label={t('points.detail.approvals')} value={String(point.approve_count)} />
        <DetailRow label={t('points.detail.rejections')} value={String(point.reject_count)} />
      </ScrollView>
      <PointActions point={point} />
    </>
  );
}

export default function PointDetailScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  // Geçersiz kimlikte (derin bağlantı) istek atılmaz; "bulunamadı" gösterilir, tekrar dene yoktur.
  const id = isUuid(rawId) ? rawId : undefined;
  const query = usePointDetail(id);
  const point = query.data;
  // "Tekrar dene" sonrası odak kaybolmasın: yeni durum kutusuna (veya içeriğe) verilir.
  const [retried, setRetried] = useState(false);
  const handleRetry = () => {
    setRetried(true);
    void query.refetch();
  };

  let body;
  if (!id) {
    body = <StateMessage text={t('points.detail.notFound')} testID="detail-not-found" />;
  } else if (query.isPending) {
    body = (
      <StateMessage
        text={t('points.detail.loading')}
        busy
        focusOnMount={retried}
        testID="detail-loading"
      />
    );
  } else if (query.isError) {
    body = (
      <StateMessage
        text={t(errorMessageKey(query.error))}
        focusOnMount={retried}
        testID="detail-error"
      >
        <ActionButton
          label={t('common.retry')}
          hint={t('common.retryHint')}
          onPress={handleRetry}
          testID="detail-retry"
        />
      </StateMessage>
    );
  } else if (!point) {
    body = (
      <StateMessage
        text={t('points.detail.notFound')}
        focusOnMount={retried}
        testID="detail-not-found"
      />
    );
  } else {
    body = <PointDetailContent point={point} focusOnMount={retried} />;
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
  actions: {
    borderTopWidth: stroke.strong,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  actionsContent: { padding: space[4], gap: space[3] },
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
