import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, BackHandler, Image } from 'react-native';

import { useAnnouncer } from '@/a11y/useAnnouncer';
import { useAuth } from '@/auth/AuthContext';
import { useOpenSignIn } from '@/auth/useOpenSignIn';
import { AuthRequiredView } from '@/components/add-point/AuthRequiredView';
import { DetailsStep } from '@/components/add-point/DetailsStep';
import { DraftPrompt } from '@/components/add-point/DraftPrompt';
import { LocationStep } from '@/components/add-point/LocationStep';
import { SuccessView } from '@/components/add-point/SuccessView';
import { TypeStep } from '@/components/add-point/TypeStep';
import type { MapCoordinate } from '@/components/map';
import { StateMessage } from '@/components/StateMessage';
import { DEFAULT_REGION } from '@/config/default-region';
import {
  clearAddPointDraft,
  loadAddPointDraft,
  splitAvailablePhotos,
  type AddPointDraft,
} from '@/points/draft-storage';
import type { AccessibilityPointType, DraftPhoto } from '@/points/types';
import { useSubmitPoint } from '@/points/useSubmitPoint';

type AddPointStep = 'location' | 'type' | 'details' | 'success';
type DraftState = 'loading' | 'prompt' | 'none';

const INITIAL_COORDINATE: MapCoordinate = {
  latitude: DEFAULT_REGION.latitude,
  longitude: DEFAULT_REGION.longitude,
};

function photoFileExists(uri: string): Promise<boolean> {
  return Image.getSize(uri).then(
    () => true,
    () => false,
  );
}

// Nokta ekleme akışı (Figma E0–E6, T-63).
// Backend: Ali'nin T-56 RPC sözleşmesi (check_nearby_points, create_accessibility_point,
// point-photos Storage yüklemesi, attach_point_photo). Adımlar `components/add-point/` altındadır;
// gönderim mantığı `useSubmitPoint` hook'undadır.
export default function AddPointScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const openSignIn = useOpenSignIn();

  const leaveScreen = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Oturum durumu okunurken E0 yanıp sönmesin.
  if (isLoading) {
    return <StateMessage text={t('common.loading')} busy testID="add-point-auth-loading" />;
  }
  // E0: giriş gerekli. Giriş ekranı başarılı girişte geri döner; oturum gelince akış E1'den sürer.
  if (!user) {
    return <AuthRequiredView onLogin={openSignIn} onCancel={leaveScreen} />;
  }
  // key: kullanıcı değişince önceki kullanıcının form durumu taşınmaz, taslak yeniden okunur.
  return <AddPointFlow key={user.id} userId={user.id} />;
}

function AddPointFlow({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { announce, cancel: cancelAnnounce } = useAnnouncer();

  const [step, setStep] = useState<AddPointStep>('location');
  const [coordinate, setCoordinate] = useState<MapCoordinate>(INITIAL_COORDINATE);
  const [pointType, setPointType] = useState<AccessibilityPointType | null>(null);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [droppedPhotos, setDroppedPhotos] = useState(0);

  // Kaydedilmiş taslak yalnızca açılışta bulunur ve kullanıcıya sorulur ("Sürdür / Sil").
  const [draftState, setDraftState] = useState<DraftState>('loading');
  const [pendingDraft, setPendingDraft] = useState<AddPointDraft | null>(null);

  const submission = useSubmitPoint({
    userId,
    coordinate,
    pointType,
    description,
    photos,
    setPhotos,
    announce,
    cancelAnnounce,
    onSuccess: useCallback(() => setStep('success'), []),
  });
  const { adoptPointId, cancelPrecheck, startPrecheck, reset: resetSubmission } = submission;

  useEffect(() => {
    let active = true;
    void loadAddPointDraft(userId).then((draft) => {
      if (!active) return;
      setPendingDraft(draft);
      setDraftState(draft ? 'prompt' : 'none');
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const resetWizard = useCallback(() => {
    resetSubmission();
    setStep('location');
    setCoordinate(INITIAL_COORDINATE);
    setPointType(null);
    setDescription('');
    setPhotos([]);
    setDroppedPhotos(0);
    setPendingDraft(null);
    setDraftState('none');
    void clearAddPointDraft(userId);
  }, [resetSubmission, userId]);

  const handleResumeDraft = useCallback(async () => {
    if (!pendingDraft) return;
    const { kept, dropped } = await splitAvailablePhotos(pendingDraft.photos, photoFileExists);
    setCoordinate(pendingDraft.coordinate);
    setPointType(pendingDraft.type);
    setDescription(pendingDraft.description);
    setPhotos(kept.map((p) => (p.status === 'uploaded' ? p : { ...p, status: 'ready' })));
    setDroppedPhotos(dropped);
    adoptPointId(pendingDraft.pointId);
    setStep(pendingDraft.type ? 'details' : 'type');
    setPendingDraft(null);
    setDraftState('none');
    if (dropped > 0) announce(t('points.add.draft.photosDropped', { count: dropped }));
  }, [adoptPointId, announce, pendingDraft, t]);

  const handleDiscardDraft = useCallback(() => {
    void clearAddPointDraft(userId);
    setPendingDraft(null);
    setDraftState('none');
  }, [userId]);

  // E3'ten geri: nokta sunucuda oluştuysa geri dönülmez (ekrandan çıkılır, taslak "Sürdür" ile
  // eksik fotoğrafları tamamlar). Veri varsa önce onay istenir; onaylanırsa bu adımın verisi silinir.
  const handleDetailsBack = useCallback(() => {
    if (submission.submitting) return;
    if (submission.pointId) {
      leaveScreen();
      return;
    }
    const goBack = () => {
      cancelPrecheck();
      setDescription('');
      setPhotos([]);
      setDroppedPhotos(0);
      setStep('type');
    };
    if (photos.length === 0 && description.trim().length === 0) {
      goBack();
      return;
    }
    Alert.alert(t('points.add.confirmBack.title'), t('points.add.confirmBack.message'), [
      { text: t('points.add.confirmBack.cancel'), style: 'cancel' },
      { text: t('points.add.confirmBack.confirm'), style: 'destructive', onPress: goBack },
    ]);
  }, [cancelPrecheck, description, leaveScreen, photos.length, submission, t]);

  const handleTypeBack = useCallback(() => setStep('location'), []);

  // Android geri tuşu bir önceki adıma döner; ilk adımda ve başarı ekranında sistem davranışı.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (draftState !== 'none') return false;
      if (step === 'type') {
        handleTypeBack();
        return true;
      }
      if (step === 'details') {
        handleDetailsBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [draftState, handleDetailsBack, handleTypeBack, step, userId]);

  if (draftState === 'loading') {
    return <StateMessage text={t('common.loading')} busy testID="add-point-draft-loading" />;
  }
  if (draftState === 'prompt') {
    return <DraftPrompt onResume={() => void handleResumeDraft()} onDiscard={handleDiscardDraft} />;
  }

  if (step === 'success') {
    return <SuccessView onBackToMap={leaveScreen} onAddAnother={resetWizard} />;
  }

  if (step === 'location') {
    return (
      <LocationStep
        coordinate={coordinate}
        onCoordinateChange={setCoordinate}
        onSelect={() => setStep('type')}
        onClose={leaveScreen}
        announce={announce}
      />
    );
  }

  if (step === 'type') {
    return (
      <TypeStep
        value={pointType}
        onChange={setPointType}
        onBack={handleTypeBack}
        onContinue={(type) => {
          setStep('details');
          // Yeni türde ön kontrol; taslakla devam edilen noktada (pointId var) çalışmaz.
          if (!submission.pointId) startPrecheck(type);
        }}
        announce={announce}
      />
    );
  }

  return (
    <DetailsStep
      description={description}
      onDescriptionChange={setDescription}
      photos={photos}
      onAddPhoto={(photo) => setPhotos((prev) => [...prev, photo])}
      onRemovePhoto={(id) => setPhotos((prev) => prev.filter((p) => p.id !== id))}
      submission={submission}
      announce={announce}
      droppedPhotos={droppedPhotos}
      locked={submission.pointId !== null}
      onBack={handleDetailsBack}
    />
  );
}
