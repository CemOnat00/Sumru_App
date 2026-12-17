import { useTranslation } from 'react-i18next';

import { InfoStrip } from '@/components/InfoStrip';
import { isFixtureSource } from '@/config/data-source';

// Fixture modunda demo verisi gerçek sanılmasın diye küçük bilgi şeridi; canlıda hiçbir şey çizmez.
export function SampleDataNotice() {
  const { t } = useTranslation();
  if (!isFixtureSource()) return null;
  return <InfoStrip text={t('points.sampleData')} testID="sample-data-notice" />;
}
