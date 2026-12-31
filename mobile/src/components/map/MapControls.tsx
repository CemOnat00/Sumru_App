import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { colors, radius, size, space, stroke } from '@/theme/tokens';

interface MapControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
  /**
   * Konum izni var mı. false ise düğme görünür ve basılabilir kalır (basınca nedeni gösterilir);
   * durum ipucu metniyle söylenir ve kenarlık kesikli olur (yalnızca renk/saydamlık değil).
   * accessibilityState.disabled kullanılmaz: ekran okuyucu düğmeyi pasif sanıp dokunulamaz bulurdu.
   */
  locateAvailable: boolean;
  /** Alçak haritada düğmeler yan yana dizilir; dikey yığın haritadan taşardı. */
  horizontal?: boolean;
}

interface ControlButtonProps {
  icon: IconName;
  label: string;
  hint?: string;
  unavailable?: boolean;
  onPress: () => void;
  testID: string;
}

function ControlButton({ icon, label, hint, unavailable, onPress, testID }: ControlButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      testID={testID}
      style={[styles.button, unavailable ? styles.buttonUnavailable : null]}
    >
      <MaterialIcon name={icon} size={24} color={colors.icon.primary} />
    </Pressable>
  );
}

// Haritanın hareketsiz alternatifleri (WCAG 2.5.1): yakınlaştır, uzaklaştır, konumuma git.
export function MapControls({
  onZoomIn,
  onZoomOut,
  onLocate,
  locateAvailable,
  horizontal = false,
}: MapControlsProps) {
  const { t } = useTranslation();
  return (
    <View
      style={[styles.stack, horizontal ? styles.row : null]}
      pointerEvents="box-none"
      testID="map-controls"
    >
      <ControlButton
        icon="add"
        label={t('map.controls.zoomIn')}
        onPress={onZoomIn}
        testID="map-control-zoom-in"
      />
      <ControlButton
        icon="remove"
        label={t('map.controls.zoomOut')}
        onPress={onZoomOut}
        testID="map-control-zoom-out"
      />
      <ControlButton
        icon="my_location"
        label={t('map.controls.locate')}
        hint={locateAvailable ? undefined : t('map.controls.locateUnavailableHint')}
        unavailable={!locateAvailable}
        onPress={onLocate}
        testID="map-control-locate"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[2], alignItems: 'flex-end', marginBottom: space[2] },
  row: { flexDirection: 'row' },
  button: {
    width: size.mapControl,
    height: size.mapControl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  buttonUnavailable: { borderStyle: 'dashed' },
});
