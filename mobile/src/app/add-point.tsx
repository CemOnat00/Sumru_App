import { useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDelayedAnnounce } from '@/a11y/announce';
import { useFocusOnMount } from '@/a11y/focus';
import { useLoginSoon } from '@/auth/login-soon';
import { useAuthSession } from '@/auth/session';
import { ActionButton } from '@/components/ActionButton';
import { PhotoPickerGrid } from '@/components/add-point/PhotoPickerGrid';
import { PointTypeSelector } from '@/components/add-point/PointTypeSelector';
import { StepProgress } from '@/components/add-point/StepProgress';
import { MaterialIcon } from '@/components/icons/MaterialIcon';
import {
  SumruMap,
  type MapCoordinate,
  type MapRegion,
  type SumruMapHandle,
} from '@/components/map';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StatusBanner } from '@/components/StatusBanner';
import { isWithinCampusBbox } from '@/config/campus';
import { DEFAULT_REGION } from '@/config/default-region';
import {
  checkNearbyPoints,
  MAX_DESCRIPTION_LENGTH,
  submitPointWithPhotos,
} from '@/points/create-api';
import { clearAddPointDraft, loadAddPointDraft, saveAddPointDraft } from '@/points/draft-storage';
import { errorMessageKey, isNearbyDuplicateError, isNetworkError } from '@/points/errors';
import type { AccessibilityPointType, DraftPhoto, NearbyPointRow } from '@/points/types';
import { colors, minTarget, radius, size, space, stroke, typography } from '@/theme/tokens';

type AddPointStep = 'location' | 'type' | 'details' | 'success';

const INITIAL_COORDINATE: MapCoordinate = {
  latitude: DEFAULT_REGION.latitude,
  longitude: DEFAULT_REGION.longitude,
};

// Nokta ekleme akışı (Figma E0–E6, T-63).
// Backend: Ali'nin T-56 RPC sözleşmesi (check_nearby_points, create_accessibility_point,
// point-photos Storage yüklemesi, attach_point_photo).
export default function AddPointScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, mockAuthEnabled, signInMock } = useAuthSession();
  const loginSoon = useLoginSoon();

  const [step, setStep] = useState<AddPointStep>('location');
  const [coordinate, setCoordinate] = useState<MapCoordinate>(INITIAL_COORDINATE);
  const [pointType, setPointType] = useState<AccessibilityPointType | null>(null);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);

  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [typeError, setTypeError] = useState<string | null>(null);

  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [nearbyPoints, setNearbyPoints] = useState<NearbyPointRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [announceTick, setAnnounceTick] = useState(0);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  const mapRef = useRef<SumruMapHandle>(null);
  const successHeadingRef = useFocusOnMount(step === 'success');
  const authHeadingRef = useFocusOnMount(!user);

  useDelayedAnnounce(announcement, announceTick);

  const announce = useCallback((msg: string) => {
    setAnnouncement(msg);
    setAnnounceTick((n) => n + 1);
  }, []);

  // Çevrimdışı kaydedilen taslak varsa geri yüklenir.
  useEffect(() => {
    let active = true;
    void loadAddPointDraft().then((draft) => {
      if (!active || !draft) return;
      setCoordinate(draft.coordinate);
      setPointType(draft.type);
      setDescription(draft.description);
      setPhotos(draft.photos);
    });
    return () => {
      active = false;
    };
  }, []);

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const resetWizard = useCallback(() => {
    setStep('location');
    setCoordinate(INITIAL_COORDINATE);
    setPointType(null);
    setDescription('');
    setPhotos([]);
    setLocationNotice(null);
    setTypeError(null);
    setShowFieldErrors(false);
    setPickerError(null);
    setSubmitError(null);
    setOfflineSaved(false);
    setNearbyPoints([]);
    setSubmitting(false);
  }, []);

  // --- E0: Giriş gerekli ---
  if (!user) {
    const handleLoginPress = () => {
      if (mockAuthEnabled) {
        // T-54 (Ali) gelene kadar prototip akışını denemek için mock oturum açılır.
        signInMock();
      } else {
        loginSoon();
      }
    };

    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ScreenHeader title={t('points.add.title')} mode="close" bordered />
        <ScrollView contentContainerStyle={styles.statusContent}>
          <MaterialIcon name="person" size={56} color={colors.icon.primary} />
          <Text
            ref={authHeadingRef}
            accessibilityRole="header"
            maxFontSizeMultiplier={2}
            style={styles.heroTitle}
            testID="add-point-auth-title"
          >
            {t('points.add.auth.title')}
          </Text>
          <Text maxFontSizeMultiplier={2} style={styles.bodyText}>
            {t('points.add.auth.body')}
          </Text>
        </ScrollView>
        <View style={styles.footerActions}>
          <ActionButton
            variant="primary"
            fullWidth
            label={t('points.add.auth.login')}
            hint={t('points.add.auth.loginHint')}
            onPress={handleLoginPress}
            testID="add-point-login"
          />
          <ActionButton
            variant="secondary"
            fullWidth
            label={t('points.add.auth.cancel')}
            hint={t('points.add.auth.cancelHint')}
            onPress={leaveScreen}
            testID="add-point-cancel"
          />
        </View>
      </SafeAreaView>
    );
  }

  // --- E5: Başarı ---
  if (step === 'success') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ScreenHeader title={t('points.add.title')} mode="close" onBack={leaveScreen} bordered />
        <ScrollView contentContainerStyle={styles.statusContent}>
          <MaterialIcon name="check_circle" size={56} color={colors.status.successBorder} />
          <Text
            ref={successHeadingRef}
            accessibilityRole="header"
            maxFontSizeMultiplier={2}
            style={styles.heroTitle}
            testID="add-point-success-title"
          >
            {t('points.add.success.title')}
          </Text>
          <Text maxFontSizeMultiplier={2} style={styles.bodyText}>
            {t('points.add.success.body')}
          </Text>
        </ScrollView>
        <View style={styles.footerActions}>
          <ActionButton
            variant="primary"
            fullWidth
            icon="map"
            label={t('points.add.success.backToMap')}
            hint={t('points.add.success.backToMapHint')}
            onPress={leaveScreen}
            testID="add-point-back-to-map"
          />
          <ActionButton
            variant="secondary"
            fullWidth
            icon="add_location_alt"
            label={t('points.add.success.addAnother')}
            hint={t('points.add.success.addAnotherHint')}
            onPress={resetWizard}
            testID="add-point-add-another"
          />
        </View>
      </SafeAreaView>
    );
  }

  // --- E1: Konum (Adım 1 / 4) ---
  if (step === 'location') {
    const handleRegionChange = (region: MapRegion) => {
      setCoordinate({ latitude: region.latitude, longitude: region.longitude });
      setLocationNotice(null);
    };

    const handleUseCurrentLocation = async () => {
      if (locating) return;
      setLocating(true);
      setLocationNotice(null);
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted) {
          const msg = t('points.add.location.permissionDenied');
          setLocationNotice(msg);
          announce(msg);
          return;
        }
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setCoordinate(next);
        mapRef.current?.animateTo(next);
      } catch {
        const msg = t('points.add.location.fetchFailed');
        setLocationNotice(msg);
        announce(msg);
      } finally {
        setLocating(false);
      }
    };

    const handleSelectLocation = () => {
      if (!isWithinCampusBbox(coordinate.latitude, coordinate.longitude)) {
        const msg = t('points.add.location.outsideCampus');
        setLocationNotice(msg);
        announce(msg);
        return;
      }
      setLocationNotice(null);
      setStep('type');
    };

    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ScreenHeader title={t('points.add.title')} mode="close" onBack={leaveScreen} bordered />
        <View style={styles.mapContainer}>
          <SumruMap
            ref={mapRef}
            accessibilityLabel={t('points.add.location.mapLabel')}
            initialRegion={{
              ...DEFAULT_REGION,
              latitude: coordinate.latitude,
              longitude: coordinate.longitude,
            }}
            onRegionChange={handleRegionChange}
            testID="add-point-map"
          >
            <View style={styles.zoomControls} pointerEvents="box-none">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('map.controls.zoomIn')}
                onPress={() => mapRef.current?.zoomIn()}
                style={styles.zoomBtn}
                testID="add-point-zoom-in"
              >
                <MaterialIcon name="add" size={24} color={colors.icon.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('map.controls.zoomOut')}
                onPress={() => mapRef.current?.zoomOut()}
                style={styles.zoomBtn}
                testID="add-point-zoom-out"
              >
                <MaterialIcon name="remove" size={24} color={colors.icon.primary} />
              </Pressable>
            </View>
          </SumruMap>
          {/* Harita ortasında sabit iğne (Figma E1, 20:957); harita altında kayar. */}
          <View style={styles.pinOverlay} pointerEvents="none" accessible={false}>
            <View style={styles.pinHead}>
              <MaterialIcon name="add_location_alt" size={24} color={colors.icon.onAction} />
            </View>
            <View style={styles.pinStem} />
          </View>
        </View>

        <View
          style={[styles.bottomSheet, sheetExpanded ? styles.bottomSheetExpanded : null]}
          testID="add-point-location-sheet"
        >
          <View style={styles.sheetHandleWrap} accessible={false}>
            <View style={styles.sheetHandle} />
          </View>
          <View style={styles.sheetHeaderRow}>
            <Text maxFontSizeMultiplier={2} style={styles.sheetTitle}>
              {t('points.add.location.title')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                sheetExpanded ? t('points.add.location.collapse') : t('points.add.location.expand')
              }
              onPress={() => setSheetExpanded((prev) => !prev)}
              style={styles.expandBtn}
              testID="add-point-sheet-toggle"
            >
              <Text maxFontSizeMultiplier={2} style={styles.expandLabel}>
                {sheetExpanded
                  ? t('points.add.location.collapse')
                  : t('points.add.location.expand')}
              </Text>
              <MaterialIcon
                name={sheetExpanded ? 'keyboard_arrow_down' : 'keyboard_arrow_up'}
                size={24}
                color={colors.text.link}
              />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetContent}>
            <StepProgress
              current={1}
              total={4}
              label={t('points.add.steps.location')}
              testID="add-point-step-1"
            />
            <Text maxFontSizeMultiplier={2} style={styles.bodyText}>
              {t('points.add.location.instruction')}
            </Text>
            <Text maxFontSizeMultiplier={2} style={styles.coordNote} testID="add-point-coords">
              {t('points.add.location.coordinates', {
                lat: coordinate.latitude.toFixed(5),
                lng: coordinate.longitude.toFixed(5),
              })}
            </Text>
            <View accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}>
              {locationNotice ? (
                <StatusBanner
                  variant="warning"
                  message={locationNotice}
                  testID="add-point-location-notice"
                />
              ) : null}
            </View>
            <ActionButton
              variant="secondary"
              fullWidth
              icon="my_location"
              busy={locating}
              label={t('points.add.location.useCurrent')}
              hint={t('points.add.location.useCurrentHint')}
              onPress={() => void handleUseCurrentLocation()}
              testID="add-point-use-current"
            />
            <ActionButton
              variant="primary"
              fullWidth
              label={t('points.add.location.select')}
              hint={t('points.add.location.selectHint')}
              onPress={handleSelectLocation}
              testID="add-point-select-location"
            />
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  }

  // --- E2: Tür (Adım 2 / 4) ---
  if (step === 'type') {
    const handleContinueFromType = () => {
      if (!pointType) {
        const msg = t('points.add.type.required');
        setTypeError(msg);
        announce(msg);
        return;
      }
      setTypeError(null);
      setNearbyPoints([]);
      setStep('details');
      // İsteğe bağlı ön kontrol (T-56 check_nearby_points); hata verirse akışı engellemez.
      void checkNearbyPoints({
        type: pointType,
        lat: coordinate.latitude,
        lng: coordinate.longitude,
      })
        .then((rows) => {
          if (rows.length > 0) setNearbyPoints(rows);
        })
        .catch(() => {});
    };

    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <ScreenHeader
          title={t('points.add.title')}
          mode="back"
          onBack={() => setStep('location')}
          bordered
        />
        <ScrollView contentContainerStyle={styles.stepContent}>
          <StepProgress
            current={2}
            total={4}
            label={t('points.add.steps.type')}
            testID="add-point-step-2"
          />
          <Text maxFontSizeMultiplier={2} style={styles.sectionTitle}>
            {t('points.add.type.title')}
          </Text>
          <View accessibilityLiveRegion={Platform.OS === 'android' ? 'assertive' : undefined}>
            {typeError ? (
              <StatusBanner variant="error" message={typeError} testID="add-point-type-error" />
            ) : null}
          </View>
          <PointTypeSelector
            value={pointType}
            onChange={(next) => {
              setPointType(next);
              setTypeError(null);
            }}
          />
        </ScrollView>
        <View style={styles.footerActions}>
          <ActionButton
            variant="primary"
            fullWidth
            label={t('points.add.type.continue')}
            hint={t('points.add.type.continueHint')}
            onPress={handleContinueFromType}
            testID="add-point-type-continue"
          />
        </View>
      </SafeAreaView>
    );
  }

  // --- E3 / E4 / E6: Fotoğraf ve açıklama + Gönderim + Çevrimdışı ---
  const trimmedDescription = description.trim();
  const photoMissing = photos.length === 0;
  const descriptionMissing = trimmedDescription.length === 0;
  const descriptionTooLong = trimmedDescription.length > MAX_DESCRIPTION_LENGTH;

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

  const handlePhotoStatus = (photoId: string, status: DraftPhoto['status']) => {
    setPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, status } : p)));
  };

  const handleSubmit = async (confirmDuplicate = false) => {
    if (submitting || !pointType) return;
    setPickerError(null);
    setSubmitError(null);

    if (photoMissing || descriptionMissing || descriptionTooLong) {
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
      return;
    }

    setShowFieldErrors(false);
    setOfflineSaved(false);
    setSubmitting(true);
    announce(t('common.loading'));

    try {
      await submitPointWithPhotos({
        userId: user.id,
        input: {
          type: pointType,
          lat: coordinate.latitude,
          lng: coordinate.longitude,
          description: trimmedDescription,
          confirmDuplicate,
        },
        photos,
        onPhotoStatus: handlePhotoStatus,
      });
      await clearAddPointDraft();
      await queryClient.invalidateQueries({ queryKey: ['points'] });
      setStep('success');
    } catch (error) {
      if (isNetworkError(error)) {
        await saveAddPointDraft({
          coordinate,
          type: pointType,
          description,
          photos: photos.map((p) => ({ ...p, status: 'ready' })),
        });
        setOfflineSaved(true);
        announce(t('points.add.offline.banner'));
      } else if (isNearbyDuplicateError(error)) {
        try {
          const found = await checkNearbyPoints({
            type: pointType,
            lat: coordinate.latitude,
            lng: coordinate.longitude,
          });
          setNearbyPoints(found);
        } catch {
          // Yakın kayıt listesi alınamazsa yine genel yinelenen mesajı gösterilir.
        }
        const msg = t(errorMessageKey(error));
        setSubmitError(msg);
        announce(msg);
      } else {
        const msg = t(errorMessageKey(error));
        setSubmitError(msg);
        announce(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const firstNearby = nearbyPoints[0] ?? null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title={t('points.add.title')}
        mode="back"
        onBack={() => setStep('type')}
        disabled={submitting}
        bordered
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
          />

          <View accessibilityLiveRegion={Platform.OS === 'android' ? 'assertive' : undefined}>
            {offlineSaved ? (
              <StatusBanner
                variant="warning"
                message={t('points.add.offline.banner')}
                actionLabel={t('points.add.offline.retry')}
                actionHint={t('points.add.offline.retryHint')}
                onAction={() => void handleSubmit(false)}
                actionTestID="add-point-offline-retry"
                testID="add-point-offline-banner"
              />
            ) : errorBannerMessage ? (
              <StatusBanner
                variant="error"
                message={errorBannerMessage}
                testID="add-point-error-banner"
              />
            ) : null}
          </View>

          {firstNearby ? (
            <StatusBanner
              variant="warning"
              message={t('points.add.duplicate.banner', {
                distance: Math.round(firstNearby.distance_m),
                description: firstNearby.description,
              })}
              actionLabel={t('points.add.duplicate.confirm')}
              actionHint={t('points.add.duplicate.confirmHint')}
              onAction={() => void handleSubmit(true)}
              actionTestID="add-point-confirm-duplicate"
              testID="add-point-duplicate-banner"
            />
          ) : null}

          <PhotoPickerGrid
            photos={photos}
            disabled={submitting}
            hasError={showFieldErrors && photoMissing}
            onAddPhoto={(photo) => {
              setPhotos((prev) => [...prev, photo]);
              setPickerError(null);
            }}
            onRemovePhoto={(id) => {
              setPhotos((prev) => prev.filter((p) => p.id !== id));
            }}
            onPickerError={(msg) => {
              setPickerError(msg);
              announce(msg);
            }}
          />
          {showFieldErrors && photoMissing ? (
            <Text
              maxFontSizeMultiplier={2}
              style={styles.fieldErrorText}
              testID="add-point-photo-error"
            >
              {t('points.add.details.photoRequired')}
            </Text>
          ) : null}

          <View style={styles.fieldGroup}>
            <View style={styles.fieldLabelRow}>
              <Text maxFontSizeMultiplier={2} style={styles.fieldLabel}>
                {t('points.add.details.descriptionLabel')}
              </Text>
              <Text maxFontSizeMultiplier={2} style={styles.counterText}>
                {t('points.add.details.descriptionCounter', {
                  count: description.length,
                  max: MAX_DESCRIPTION_LENGTH,
                })}
              </Text>
            </View>
            <View
              style={[
                styles.inputBox,
                showFieldErrors && (descriptionMissing || descriptionTooLong)
                  ? styles.inputBoxError
                  : null,
              ]}
            >
              <MaterialIcon name="info" size={24} color={colors.text.secondary} />
              <TextInput
                value={description}
                onChangeText={(next) => {
                  setDescription(next);
                  setSubmitError(null);
                }}
                editable={!submitting}
                multiline
                maxLength={MAX_DESCRIPTION_LENGTH}
                placeholder={t('points.add.details.descriptionPlaceholder')}
                placeholderTextColor={colors.text.secondary}
                accessibilityLabel={t('points.add.details.descriptionLabel')}
                accessibilityHint={t('points.add.details.descriptionHint', {
                  max: MAX_DESCRIPTION_LENGTH,
                })}
                maxFontSizeMultiplier={2}
                style={styles.textInput}
                testID="add-point-description-input"
              />
            </View>
            {showFieldErrors && (descriptionMissing || descriptionTooLong) ? (
              <View style={styles.helperRow} testID="add-point-description-error">
                <MaterialIcon name="error" size={18} color={colors.status.errorBorder} />
                <Text maxFontSizeMultiplier={2} style={styles.fieldErrorText}>
                  {descriptionTooLong
                    ? t('points.add.details.descriptionTooLongError', {
                        max: MAX_DESCRIPTION_LENGTH,
                      })
                    : t('points.add.details.descriptionRequiredError')}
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
          onPress={() => void handleSubmit(false)}
          testID="add-point-submit"
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.surface,
  },
  flex: {
    flex: 1,
  },
  statusContent: {
    paddingHorizontal: space[4],
    paddingTop: space[6],
    paddingBottom: space[4],
    gap: space[3],
  },
  heroTitle: {
    ...typography.headingXl,
    color: colors.text.primary,
  },
  bodyText: {
    ...typography.bodyL,
    color: colors.text.primary,
  },
  sectionTitle: {
    ...typography.title,
    color: colors.text.primary,
  },
  stepContent: {
    padding: space[4],
    gap: space[4],
  },
  footerActions: {
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[3],
    paddingBottom: space[4],
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    backgroundColor: colors.bg.surface,
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  zoomControls: {
    gap: space[2],
    alignItems: 'flex-end',
    marginBottom: space[2],
  },
  zoomBtn: {
    width: size.mapControl,
    height: size.mapControl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: stroke.strong,
    borderColor: colors.border.strong,
    backgroundColor: colors.bg.surface,
  },
  pinOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -22,
    marginTop: -62,
    alignItems: 'center',
  },
  pinHead: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bg.inverse,
    borderWidth: stroke.focus,
    borderColor: colors.border.onMap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinStem: {
    width: 4,
    height: 18,
    backgroundColor: colors.bg.inverse,
  },
  bottomSheet: {
    backgroundColor: colors.bg.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: stroke.default,
    borderTopColor: colors.border.subtle,
    maxHeight: '55%',
  },
  bottomSheetExpanded: {
    maxHeight: '78%',
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingTop: space[2],
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border.default,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space[4],
    paddingRight: space[2],
    paddingVertical: space[1],
    gap: space[2],
  },
  sheetTitle: {
    ...typography.title,
    color: colors.text.primary,
    flex: 1,
  },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: minTarget,
    paddingHorizontal: space[2],
    gap: space[1],
  },
  expandLabel: {
    ...typography.button,
    color: colors.text.link,
    textDecorationLine: 'underline',
  },
  sheetContent: {
    paddingHorizontal: space[4],
    paddingBottom: space[4],
    gap: space[3],
  },
  coordNote: {
    ...typography.note,
    color: colors.text.secondary,
  },
  fieldGroup: {
    gap: space[2],
    width: '100%',
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    ...typography.label,
    color: colors.text.primary,
  },
  counterText: {
    ...typography.note,
    color: colors.text.secondary,
  },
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
  inputBoxError: {
    borderColor: colors.status.errorBorder,
  },
  textInput: {
    flex: 1,
    ...typography.bodyL,
    color: colors.text.primary,
    padding: 0,
    minHeight: 24,
  },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  helperText: {
    ...typography.note,
    color: colors.text.secondary,
  },
  fieldErrorText: {
    ...typography.note,
    color: colors.status.errorText,
    flex: 1,
  },
});
