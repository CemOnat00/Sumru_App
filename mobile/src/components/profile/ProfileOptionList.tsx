import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { useDelayedAnnounce } from '@/a11y/announce';
import { FocusPressable } from '@/components/FocusPressable';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import type { IconName } from '@/components/icons/paths';
import { isActiveProfile, PROFILE_CODES, type ProfileCode } from '@/profile/types';
import { colors, radius, space, stroke, typography } from '@/theme/tokens';

export const PROFILE_ICON: Record<ProfileCode, IconName> = {
  hareket_kisitli: 'accessible',
  gorme_engelli: 'visibility',
  isitme_engelli: 'hearing',
  basit_mod: 'lightbulb',
  standart: 'directions_walk',
};

interface ProfileOptionListProps {
  value: ProfileCode;
  onChange: (code: ProfileCode) => void;
}

// Rota profili seçimi (F1 ve F2 ortak). Radyo grubu: seçim hem dolu daire/kalın kenarlıkla hem
// `checked` durumuyla verilir. Etkin olmayan profil seçilebilir; açık bilgi metni kartın altında
// görünür ve duyurulur.
export function ProfileOptionList({ value, onChange }: ProfileOptionListProps) {
  const { t } = useTranslation();
  // Duyuru yalnızca kullanıcı seçince yapılır (ekran açılırken değil).
  const [announce, setAnnounce] = useState<{ message: string; tick: number } | null>(null);
  useDelayedAnnounce(announce?.message, announce?.tick);

  const select = (code: ProfileCode) => {
    onChange(code);
    if (!isActiveProfile(code)) {
      setAnnounce((prev) => ({
        message: t('profile.inactiveNotice'),
        tick: (prev?.tick ?? 0) + 1,
      }));
    }
  };

  const notice = !isActiveProfile(value) ? t('profile.inactiveNotice') : '';
  return (
    <View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('profile.radioGroupLabel')}
        testID="profile-radiogroup"
      >
        {PROFILE_CODES.map((code) => {
          const active = isActiveProfile(code);
          const checked = code === value;
          const name = t(`profile.options.${code}.name`);
          const description = active ? t(`profile.options.${code}.description`) : t('profile.soon');
          const label = active ? `${name}, ${description}` : `${name}, ${t('profile.soonA11y')}`;
          return (
            <FocusPressable
              key={code}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={label}
              accessibilityHint={t('profile.optionHint')}
              onPress={() => select(code)}
              style={[styles.card, checked ? styles.cardChecked : null]}
              testID={`profile-option-${code}`}
            >
              <MaterialIcon name={PROFILE_ICON[code]} size={24} color={colors.icon.primary} />
              <View style={styles.text}>
                <Text maxFontSizeMultiplier={2} style={styles.name}>
                  {name}
                </Text>
                <Text maxFontSizeMultiplier={2} style={styles.description}>
                  {description}
                </Text>
              </View>
              <View style={styles.radio} testID={`profile-radio-${code}`}>
                {checked ? <View style={styles.radioDot} /> : null}
              </View>
            </FocusPressable>
          );
        })}
      </View>
      {/* Canlı bölge: Text hep bağlı, yalnızca içerik değişir; radiogroup dışında. */}
      <Text
        accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
        maxFontSizeMultiplier={2}
        style={notice ? styles.noticeText : styles.noticeEmpty}
        testID={notice ? 'profile-inactive-notice' : undefined}
      >
        {notice}
      </Text>
    </View>
  );
}

const RADIO = 24;

const styles = StyleSheet.create({
  card: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginTop: space[3],
    paddingHorizontal: space[3],
    paddingVertical: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.default,
    borderColor: colors.border.default,
    backgroundColor: colors.bg.muted,
  },
  cardChecked: {
    borderWidth: stroke.strong,
    borderColor: colors.action.primary,
    backgroundColor: colors.bg.selected,
  },
  text: { flex: 1 },
  name: { ...typography.label, fontSize: 16, color: colors.text.primary },
  description: { ...typography.note, color: colors.text.secondary },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.surface,
  },
  radioDot: {
    width: RADIO / 2,
    height: RADIO / 2,
    borderRadius: RADIO / 4,
    backgroundColor: colors.border.strong,
  },
  noticeText: {
    ...typography.body,
    marginTop: space[3],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
    color: colors.text.primary,
  },
  noticeEmpty: { height: 0 },
});
