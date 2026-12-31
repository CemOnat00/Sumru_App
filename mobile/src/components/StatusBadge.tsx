import { type HostInstance, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { colors, radius, space, stroke } from '@/theme/tokens';

export type BadgeStatus = 'approved' | 'pending';

const SIZE = 24;
const INK = colors.icon.primary;

// Onaylı = dolu daire + onay işareti, düz çerçeve; beklemede = kesikli daire + saat, kesikli
// çerçeve (Figma B1/B2). Şekil ve yazı birlikte verilir; renk tek başına bilgi taşımaz.
function StatusShape({ status }: { status: BadgeStatus }) {
  return (
    <Svg
      width={SIZE}
      height={SIZE}
      viewBox="0 0 28 28"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={`status-shape-${status}`}
    >
      {status === 'approved' ? (
        <>
          <Circle cx="14" cy="14" r="12" fill={INK} />
          <Path
            d="M8 14.5 L12.5 19 L20 9.5"
            stroke={colors.icon.onAction}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <Circle
            cx="14"
            cy="14"
            r="12"
            stroke={INK}
            strokeWidth={2.5}
            strokeDasharray="5 3.5"
            fill="none"
          />
          <Line
            x1="14"
            y1="7.5"
            x2="14"
            y2="14"
            stroke={INK}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <Line
            x1="14"
            y1="14"
            x2="18.5"
            y2="16.5"
            stroke={INK}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}

export function StatusBadge({
  status,
  text,
  a11yLabel,
  ref,
}: {
  status: BadgeStatus;
  text: string;
  /** Ekran okuyucu görünen metinden fazlasını söylesin diye (ör. nokta türü). */
  a11yLabel?: string;
  ref?: React.Ref<HostInstance>;
}) {
  return (
    <View
      ref={ref}
      accessible
      accessibilityLabel={a11yLabel ?? text}
      style={[styles.badge, status === 'pending' ? styles.pending : null]}
      testID={`status-badge-${status}`}
    >
      <StatusShape status={status} />
      <Text maxFontSizeMultiplier={2} style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    minHeight: 32,
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
  },
  pending: { borderStyle: 'dashed' },
  text: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: colors.text.primary,
  },
});
