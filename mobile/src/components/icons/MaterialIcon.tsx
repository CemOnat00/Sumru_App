import Svg, { Path } from 'react-native-svg';

import { ICON_PATHS, type IconName } from './paths';

interface MaterialIconProps {
  name: IconName;
  size: number;
  color: string;
}

// Süs amaçlıdır: anlamı çevreleyen öğenin etiketi taşır, ekran okuyucudan gizlenir.
export function MaterialIcon({ name, size, color }: MaterialIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 -960 960 960"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID={`icon-${name}`}
    >
      <Path d={ICON_PATHS[name]} fill={color} />
    </Svg>
  );
}
