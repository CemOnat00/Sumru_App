import Svg, { Line, Path } from 'react-native-svg';

import { colors } from '@/theme/tokens';

// Merdiven uyarı işareti: üçgen + ünlem (şekille verilir; metin "Uyarı: ..." ayrıca adım
// cümlesinde yazılıdır). Süstür, ekran okuyucudan gizlenir.
export function StairsMark() {
  return (
    <Svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="stairs-mark"
    >
      <Path
        d="M12 3 L22 20 L2 20 Z"
        stroke={colors.icon.primary}
        strokeWidth={2}
        strokeLinejoin="round"
        fill="none"
      />
      <Line
        x1="12"
        y1="9.5"
        x2="12"
        y2="14.5"
        stroke={colors.icon.primary}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Line
        x1="12"
        y1="17"
        x2="12.01"
        y2="17"
        stroke={colors.icon.primary}
        strokeWidth={2.6}
        strokeLinecap="round"
      />
    </Svg>
  );
}
