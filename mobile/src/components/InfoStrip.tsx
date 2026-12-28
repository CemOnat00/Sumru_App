import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { colors, radius, space, stroke } from '@/theme/tokens';

// Bilgi şeridi: "i" ikonu + metin + kalın çerçeve (renkten bağımsız). Salt okunur bilgi; odak almaz
// ama tek öğe olarak okunur.
export function InfoStrip({ text, testID }: { text: string; testID?: string }) {
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={text}
      style={styles.box}
      testID={testID}
    >
      <Svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Circle cx="12" cy="12" r="10" stroke={colors.icon.primary} strokeWidth={2} fill="none" />
        <Line
          x1="12"
          y1="11"
          x2="12"
          y2="17"
          stroke={colors.icon.primary}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <Circle cx="12" cy="7.5" r="1.4" fill={colors.icon.primary} />
      </Svg>
      <Text maxFontSizeMultiplier={2} style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  text: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.text.primary },
});
