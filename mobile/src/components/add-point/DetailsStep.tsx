import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  type HostInstance,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FOCUS_DELAY_MS, focusNode } from '@/a11y/focus';
import { ActionButton } from '@/components/ActionButton';
import { PhotoPickerGrid } from '@/components/add-point/PhotoPickerGrid';
import { StepProgress } from '@/components/add-point/StepProgress';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import { LiveText } from '@/components/LiveText';
import { SampleDataNotice } from '@/components/SampleDataNotice';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusBanner } from '@/components/StatusBanner';
import { DESCRIPTION_NEAR_LIMIT_REMAINING } from '@/config/add-point';
import { MAX_DESCRIPTION_LENGTH } from '@/points/create-api';
import type { SubmitPointState } from '@/points/useSubmitPoint';
import type { DraftPhoto } from '@/points/types';
import { colors, radius, size, space, stroke, typography } from '@/theme/tokens';

interface DetailsStepProps {
  description: string;
  onDescriptionChange: (next: string) => void;
  photos: DraftPhoto[];
  onAddPhoto: (photo: DraftPhoto) => void;
  onRemovePhoto: (id: string) => void;
  submission: SubmitPointState;
  announce: (message: string) => void;
  /** Taslak sürdürülürken cihazda bulunamayıp çıkarılan fotoğraf sayısı. */
  droppedPhotos: number;
  /** Nokta sunucuda oluştu: açıklama artık değiştirilemez, geri dönülemez. */
  locked: boolean;
  onBack: () => void;
}

// E3 / E4 / E6: fotoğraf ve açıklama, gönderim, çevrimdışı taslak.
export function DetailsStep({
  description,
  onDescriptionChange,
  photos,
  onAddPhoto,
  onRemovePhoto,
  submission,
  announce,
  droppedPhotos,
  locked,
  onBack,
}: DetailsStepProps) {
  const { t } = useTranslation();
  const { submitting, offlineSaved, nearbyPoints, submitError, pointId } = submission;

  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const addPhotoRef = useRef<HostInstance | null>(null);
  const descriptionRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  const focusLater = useCallback(
    (ref: RefObject<HostInstance | ComponentRef<typeof TextInput> | null>) => {
      timers.current.push(
        setTimeout(() => {
          // TextInput: klavye açılır; ayrıca ekran okuyucu odağı alana taşınır.
          if (ref.current && 'focus' in ref.current) ref.current.focus();
          focusNode(ref.current);
        }, FOCUS_DELAY_MS),
      );
    },
    [],
  );

  const trimmed = description.trim();
  const photoMissing = photos.length === 0;
  const descriptionMissing = trimmed.length === 0;
  const descriptionTooLong = trimmed.length > MAX_DESCRIPTION_LENGTH;
  const descriptionInvalid = descriptionMissing || descriptionTooLong;
  const nearLimitAt = MAX_DESCRIPTION_LENGTH - DESCRIPTION_NEAR_LIMIT_REMAINING;

  const photoErrorText =
    showFieldErrors && photoMissing ? t('points.add.details.photoRequired') : null;
  const descriptionErrorText =
    showFieldErrors && descriptionInvalid
      ? descriptionTooLong
        ? t('points.add.details.descriptionTooLongError', { max: MAX_DESCRIPTION_LENGTH })
        : t('points.add.details.descriptionRequiredError')
      : null;

  const validationSummary = (() => {
    if (!showFieldErrors) return null;
    if (photoMissing && descriptionMissing) return t('points.add.details.summaryBothMissing');
    if (photoMissing) return t('points.add.details.summaryPhotoMissing');
    if (descriptionMissing) return t('points.add.details.summaryDescriptionMissing');
    if (descriptionTooLong) {
      return t('points.add.details.descriptionTooLongError', { max: MAX_DESCRIPTION_LENGTH });
    }
    return null;
  })();
  const errorBannerMessage = validationSummary ?? pickerError ?? submitError;
  const isStep4 = submitting || offlineSaved;
  const firstNearby = nearbyPoints[0] ?? null;

  const handleSubmit = (confirmDuplicate = false) => {
    if (submitting) return;
    setPickerError(null);
    submission.clearSubmitError();
    if (photoMissing || descriptionInvalid) {
      setShowFieldErrors(true);
      const summary =
        photoMissing && descriptionMissing
          ? t('points.add.details.summaryBothMissing')
          : photoMissing
            ? t('points.add.details.summaryPhotoMissing')
            : descriptionMissing
              ? t('points.add.details.summaryDescriptionMissing')
              : t('points.add.details.descriptionTooLongError', { max: MAX_DESCRIPTION_LENGTH });
      announce(summary);
      // Odak ilk hatalı alana (ekrandaki sıra: fotoğraf, sonra açıklama).
      focusLater(photoMissing ? addPhotoRef : descriptionRef);
      return;
    }
    setShowFieldErrors(false);
    void submission.submit(confirmDuplicate);
  };

  const handleDescriptionChange = (next: string) => {
    if (description.length < nearLimitAt && next.length >= nearLimitAt) {
      announce(
        t('points.add.details.descriptionRemaining', { count: DESCRIPTION_NEAR_LIMIT_REMAINING }),
      );
    }
    onDescriptionChange(next);
    submission.clearSubmitError();
  };

  const descriptionLabel = t('points.add.details.descriptionLabel');

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('points.add.title')}
        mode={locked ? 'close' : 'back'}
        onBack={onBack}
        disabled={submitting}
        bordered
        autoFocus={false}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.stepContent} keyboardShouldPersistTaps="handled">
          <StepProgress
            current={isStep4 ? 4 : 3}
            total={4}
            label={isStep4 ? t('points.add.steps.submit') : t('points.add.steps.details')}
            testID={isStep4 ? 'add-point-step-4' : 'add-point-step-3'}
            autoFocus={!isStep4}
          />
          <SampleDataNotice text={t('points.add.sampleData.notice')} />

          {/* Yakın nokta uyarısı odak sırasında en üsttedir; görününce duyurulur (hook).
              Şeritler hep bağlıdır (Android canlı bölgesi); iOS duyurusu çağırandadır. */}
          <StatusBanner
            variant="warning"
            message={
              firstNearby
                ? t('points.add.duplicate.banner', {
                    distance: Math.round(firstNearby.distance_m),
                    description: firstNearby.description,
                  })
                : null
            }
            actionLabel={t('points.add.duplicate.confirm')}
            actionHint={t('points.add.duplicate.confirmHint')}
            onAction={() => handleSubmit(true)}
            actionTestID="add-point-confirm-duplicate"
            testID="add-point-duplicate-banner"
          />

          {submitting ? (
            <View style={styles.submittingRow} testID="add-point-submitting">
              <ActivityIndicator color={colors.icon.primary} importantForAccessibility="no" />
              <LiveText
                message={t('points.add.submitting')}
                style={styles.submittingText}
                testID="add-point-submitting-text"
              />
            </View>
          ) : null}

          <StatusBanner
            variant="warning"
            message={offlineSaved ? t('points.add.offline.banner') : null}
            actionLabel={t('points.add.offline.retry')}
            actionHint={t('points.add.offline.retryHint')}
            onAction={() => handleSubmit(false)}
            actionTestID="add-point-offline-retry"
            testID="add-point-offline-banner"
          />
          <StatusBanner
            variant="error"
            message={offlineSaved ? null : errorBannerMessage}
            actionLabel={pointId && submitError ? t('common.retry') : undefined}
            actionHint={pointId && submitError ? t('common.retryHint') : undefined}
            onAction={pointId && submitError ? () => handleSubmit(false) : undefined}
            actionTestID="add-point-partial-retry"
            testID="add-point-error-banner"
          />

          {droppedPhotos > 0 ? (
            <StatusBanner
              variant="info"
              message={t('points.add.draft.photosDropped', { count: droppedPhotos })}
              testID="add-point-dropped-photos"
            />
          ) : null}

          <PhotoPickerGrid
            photos={photos}
            disabled={submitting}
            hasError={showFieldErrors && photoMissing}
            errorText={photoErrorText}
            addButtonRef={addPhotoRef}
            onAddPhoto={(photo) => {
              onAddPhoto(photo);
              setPickerError(null);
            }}
            onRemovePhoto={onRemovePhoto}
            onPickerError={(msg) => {
              setPickerError(msg);
              announce(msg);
            }}
          />
          {photoErrorText ? (
            <View style={styles.helperRow}>
              <MaterialIcon name="error" size={18} color={colors.status.errorBorder} />
              <Text
                maxFontSizeMultiplier={2}
                style={styles.fieldErrorText}
                testID="add-point-photo-error"
              >
                {photoErrorText}
              </Text>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <View style={styles.fieldLabelRow}>
              <Text maxFontSizeMultiplier={2} style={styles.fieldLabel}>
                {descriptionLabel}
              </Text>
              <Text maxFontSizeMultiplier={2} style={styles.counterText}>
                {t('points.add.details.descriptionCounter', {
                  count: description.length,
                  max: MAX_DESCRIPTION_LENGTH,
                })}
              </Text>
            </View>
            <View style={[styles.inputBox, descriptionErrorText ? styles.inputBoxError : null]}>
              <MaterialIcon name="info" size={24} color={colors.text.secondary} />
              <TextInput
                ref={descriptionRef}
                value={description}
                onChangeText={handleDescriptionChange}
                editable={!submitting && !locked}
                multiline
                maxLength={MAX_DESCRIPTION_LENGTH}
                placeholder={t('points.add.details.descriptionPlaceholder')}
                placeholderTextColor={colors.text.secondary}
                accessibilityLabel={
                  descriptionErrorText
                    ? `${descriptionLabel}. ${descriptionErrorText}`
                    : descriptionLabel
                }
                accessibilityHint={t('points.add.details.descriptionHint', {
                  max: MAX_DESCRIPTION_LENGTH,
                })}
                maxFontSizeMultiplier={2}
                style={styles.textInput}
                testID="add-point-description-input"
              />
            </View>
            <LiveText
              message={
                description.length >= nearLimitAt
                  ? t('points.add.details.descriptionNearLimit', { max: MAX_DESCRIPTION_LENGTH })
                  : null
              }
              testID="add-point-description-near-limit"
            />
            {descriptionErrorText ? (
              <View style={styles.helperRow} testID="add-point-description-error">
                <MaterialIcon name="error" size={18} color={colors.status.errorBorder} />
                <Text maxFontSizeMultiplier={2} style={styles.fieldErrorText}>
                  {descriptionErrorText}
                </Text>
              </View>
            ) : (
              <Text maxFontSizeMultiplier={2} style={styles.helperText}>
                {t('points.add.details.descriptionHelper')}
              </Text>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.footerActions}>
        <ActionButton
          variant="primary"
          fullWidth
          busy={submitting}
          label={t('points.add.details.submit')}
          hint={
            descriptionMissing || photoMissing
              ? t('points.add.details.submitMissingHint')
              : t('points.add.details.submitReadyHint')
          }
          onPress={() => handleSubmit(false)}
          testID="add-point-submit"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.surface },
  flex: { flex: 1 },
  stepContent: { padding: space[4], gap: space[4] },
  footerActions: {
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[3],
    paddingBottom: space[4],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  submittingRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  submittingText: { ...typography.bodyM, color: colors.text.primary, flex: 1 },
  fieldGroup: { gap: space[2], width: '100%' },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  fieldLabel: { ...typography.label, color: colors.text.primary, flexShrink: 1 },
  counterText: { ...typography.note, color: colors.text.secondary },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[2],
    minHeight: size.control,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  inputBoxError: { borderColor: colors.status.errorBorder },
  textInput: {
    flex: 1,
    ...typography.bodyL,
    color: colors.text.primary,
    padding: 0,
    minHeight: 24,
  },
  helperRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  helperText: { ...typography.note, color: colors.text.secondary },
  fieldErrorText: { ...typography.note, color: colors.status.errorText, flexShrink: 1 },
});
