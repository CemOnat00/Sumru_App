import { useTranslation } from 'react-i18next';

import { InfoStrip } from '@/components/InfoStrip';
import { isFixtureSource } from '@/config/data-source';

// Fixture modunda rota/yer verisi gerçek sanılmasın diye şerit; canlıda hiçbir şey çizmez.
export function RouteFixtureBanner() {
  const { t } = useTranslation();
  if (!isFixtureSource()) return null;
  return <InfoStrip text={t('route.fixtureBanner')} testID="route-fixture-banner" />;
}
