import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import type { AccessibilityPointType } from '@/points/types';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

interface PointTypeOption {
  value: AccessibilityPointType;
  icon: IconName;
  color: string;
}

const OPTIONS: readonly PointTypeOption[] = [
  { value: 'ramp', icon: 'accessible_forward', color: colors.poi.ramp },
  { value: 'elevator', icon: 'elevator', color: colors.poi.elevator },
  { value: 'accessible_wc', icon: 'wc', color: colors.poi.wc },
  { value: 'accessible_parking', icon: 'local_parking', color: colors.poi.parking },
];

interface PointTypeSelectorProps {
  value: AccessibilityPointType | null;
  onChange: (next: AccessibilityPointType) => void;
}

// Tek seçimli tür kartları (Figma E2, 9:120). Seçili durum: radyo noktası + kenarlık + zemin.
export function PointTypeSelector({ value, onChange }: PointTypeSelectorProps) {
  const { t } = useTranslation();

  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {OPTIONS.map((opt) => {
        const selected = value === opt.value;
        const label = t(`points.add.type.options.${opt.value}.label`);
        const subtitle = t(`points.add.type.options.${opt.value}.subtitle`);
        return (
          <FocusPressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityLabel={`${label}. ${subtitle}`}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(opt.value)}
            testID={`point-type-${opt.value}`}
            style={[styles.card, selected ? styles.cardSelected : styles.cardDefault]}
          >
            <MaterialIcon name={opt.icon} size={24} color={opt.color} />
            <View style={styles.textColumn}>
              <Text maxFontSizeMultiplier={2} style={styles.cardTitle}>
                {label}
              </Text>
              <Text maxFontSizeMultiplier={2} style={styles.cardSubtitle}>
                {subtitle}
              </Text>
            </View>
            <View
              style={[styles.radioOuter, selected ? styles.radioOuterSelected : null]}
              accessible={false}
            >
              {selected ? <View style={styles.radioInner} /> : null}
            </View>
          </FocusPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: space[3],
    width: '100%',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: 72,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
  },
  cardDefault: {
    backgroundColor: colors.bg.surface,
    borderColor: colors.border.strong,
  },
  cardSelected: {
    backgroundColor: colors.bg.selected,
    borderColor: colors.status.infoBorder,
  },
  textColumn: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    ...typography.bodyLStrong,
    color: colors.text.primary,
  },
  cardSubtitle: {
    ...typography.bodyM,
    color: colors.text.secondary,
  },
  radioOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: colors.status.infoBorder,
  },
  radioInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.action.primary,
  },
});
