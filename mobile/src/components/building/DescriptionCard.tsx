import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useFocusOnMount } from '@/a11y/focus';
import { type DescriptionLine, parseDescription } from '@/building/description';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { colors, radius, space, typography } from '@/theme/tokens';

// Bu ölçeğin üstünde etiket ve değer alt alta dizilir.
const STACK_FONT_SCALE = 1.5;
const LABEL_WIDTH = 96;

export function IconNote({
  icon,
  text,
  warning = false,
}: {
  icon: IconName;
  text: string;
  warning?: boolean;
}) {
  return (
    <View accessible accessibilityLabel={text} style={styles.note}>
      <MaterialIcon
        name={icon}
        size={22}
        color={warning ? colors.status.warningBorder : colors.icon.primary}
      />
      <Text maxFontSizeMultiplier={2} style={[styles.noteText, warning ? styles.warning : null]}>
        {text}
      </Text>
    </View>
  );
}

function Paragraph({ text }: { text: string }) {
  return (
    <Text maxFontSizeMultiplier={2} style={styles.paragraph}>
      {text}
    </Text>
  );
}

function Line({ line }: { line: DescriptionLine }) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > STACK_FONT_SCALE;
  if (line.type === 'warning') return <IconNote icon="warning" text={line.text} warning />;
  if (line.type === 'text') return <Paragraph text={line.text} />;
  return (
    <View
      accessible
      accessibilityLabel={`${line.label}: ${line.value}`}
      style={stacked ? styles.stacked : styles.row}
    >
      <Text
        maxFontSizeMultiplier={2}
        style={[styles.label, stacked ? null : { width: LABEL_WIDTH * Math.max(fontScale, 1) }]}
      >
        {line.label}
      </Text>
      <Text maxFontSizeMultiplier={2} style={[styles.value, stacked ? null : styles.flex]}>
        {line.value}
      </Text>
    </View>
  );
}

interface DescriptionCardProps {
  title?: string;
  description: string | null;
  /** Verilirse kartta asansör satırı (açıklamada zaten geçiyorsa yazılmaz). */
  nearElevator?: boolean;
  /** Basamaksız, uygun giriş: ikon + metin. */
  accessibleEntrance?: boolean;
  /** Bağlanınca ekran okuyucu odağı başlığa gider. */
  focusTitle?: boolean;
  testID?: string;
}

export function DescriptionCard({
  title,
  description,
  nearElevator = false,
  accessibleEntrance = false,
  focusTitle = false,
  testID,
}: DescriptionCardProps) {
  const { t } = useTranslation();
  const titleRef = useFocusOnMount(focusTitle);
  const parsed = parseDescription(description);
  const note = t('buildingInfo.nearElevator');
  const lower = (s: string) => s.toLocaleLowerCase('tr-TR');
  const showNote =
    nearElevator && !lower(description ?? '').includes(lower(note).replace(/\.$/, ''));

  const lines = parsed.kind === 'lines' ? parsed.lines : [];
  // Asansör satırı uyarılardan önce gelir.
  const firstWarning = lines.findIndex((l) => l.type === 'warning');
  const split = firstWarning < 0 ? lines.length : firstWarning;
  const render = (l: DescriptionLine, i: number) => <Line key={i} line={l} />;

  return (
    <View style={styles.card} testID={testID}>
      {title ? (
        <Text
          ref={titleRef}
          accessibilityRole="header"
          maxFontSizeMultiplier={2}
          style={styles.title}
          testID="entrance-title"
        >
          {title}
        </Text>
      ) : null}
      {accessibleEntrance ? (
        <IconNote icon="accessible" text={t('route.kind.entranceAccessible')} />
      ) : null}
      {parsed.kind === 'empty' ? <Paragraph text={t('buildingInfo.noDetails')} /> : null}
      {parsed.kind === 'paragraph' ? <Paragraph text={parsed.text} /> : null}
      {lines.slice(0, split).map(render)}
      {showNote ? <IconNote icon="elevator" text={note} /> : null}
      {lines.slice(split).map((l, i) => render(l, split + i))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space[2],
    padding: space[4],
    borderRadius: radius.md,
    backgroundColor: colors.bg.muted,
  },
  title: { ...typography.headingM, color: colors.text.primary },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  stacked: { flexDirection: 'column' },
  flex: { flex: 1 },
  label: { ...typography.body, color: colors.text.secondary },
  value: { ...typography.bodyLStrong, color: colors.text.primary },
  paragraph: { ...typography.bodyL, color: colors.text.primary },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], marginTop: space[1] },
  noteText: { ...typography.body, flex: 1, color: colors.text.primary },
  warning: { color: colors.status.warningText },
});
