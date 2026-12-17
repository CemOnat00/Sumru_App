import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import type { ReactNode } from 'react';
import { Alert, StyleSheet } from 'react-native';

import AddPointScreen from '@/app/add-point';
import HomeScreen from '@/app/index';
import { AuthSessionProvider, MOCK_AUTH_USER, type AuthUser } from '@/auth/session';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { checkNearbyPoints, submitPointWithPhotos } from '@/points/create-api';
import { clearAddPointDraft, loadAddPointDraft } from '@/points/draft-storage';
import { ERROR_KEY_NEARBY_DUPLICATE, ERROR_KEY_NETWORK, PointsApiError } from '@/points/errors';
import { createWrapper } from '@/test/query-wrapper';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => true,
  }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));

jest.mock('@/points/api', () => ({
  fetchPointsInBbox: jest.fn(async () => []),
}));

jest.mock('@/points/create-api', () => {
  const actual = jest.requireActual('@/points/create-api');
  return {
    ...actual,
    checkNearbyPoints: jest.fn(async () => []),
    submitPointWithPhotos: jest.fn(),
  };
});

const mockCheckNearby = jest.mocked(checkNearbyPoints);
const mockSubmit = jest.mocked(submitPointWithPhotos);
const mockLaunchLibrary = jest.mocked(ImagePicker.launchImageLibraryAsync);
const mockRequestLibraryPerm = jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync);
const mockGetLocationPerm = jest.mocked(Location.getForegroundPermissionsAsync);
const mockGetCurrentPosition = jest.mocked(Location.getCurrentPositionAsync);
const mockFetchPoints = jest.mocked(fetchPointsInBbox);

function renderWithProviders(initialUser: AuthUser | null = MOCK_AUTH_USER) {
  const QueryWrapper = createWrapper();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryWrapper>
      <AuthSessionProvider initialUser={initialUser}>{children}</AuthSessionProvider>
    </QueryWrapper>
  );
  return render(<AddPointScreen />, { wrapper: Wrapper });
}

async function advanceToDetails() {
  await fireEvent.press(screen.getByTestId('add-point-select-location'));
  await fireEvent.press(screen.getByTestId('point-type-ramp'));
  await fireEvent.press(screen.getByTestId('add-point-type-continue'));
}

async function addOneGalleryPhoto() {
  await fireEvent.press(screen.getByTestId('add-photo-button'));
  await fireEvent.press(screen.getByTestId('pick-photo-gallery'));
  await screen.findByTestId('photo-slot-0');
}

const savedDataSource = process.env.EXPO_PUBLIC_DATA_SOURCE;
const savedMockAuth = process.env.EXPO_PUBLIC_MOCK_AUTH;

beforeEach(async () => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
  process.env.EXPO_PUBLIC_MOCK_AUTH = 'false';
  await clearAddPointDraft();
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCheckNearby.mockReset();
  mockCheckNearby.mockResolvedValue([]);
  mockSubmit.mockReset();
  mockLaunchLibrary.mockReset();
  mockLaunchLibrary.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///ramp.jpg', mimeType: 'image/jpeg' }],
  } as never);
  mockRequestLibraryPerm.mockReset();
  mockRequestLibraryPerm.mockResolvedValue({ granted: true, status: 'granted' } as never);
  mockGetLocationPerm.mockReset();
  mockGetLocationPerm.mockResolvedValue({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  } as never);
  mockGetCurrentPosition.mockReset();
  mockGetCurrentPosition.mockResolvedValue({
    coords: { latitude: 40.9955, longitude: 39.7725 },
  } as never);
  mockFetchPoints.mockReset();
  mockFetchPoints.mockResolvedValue([]);
});

afterAll(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = savedDataSource;
  process.env.EXPO_PUBLIC_MOCK_AUTH = savedMockAuth;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('AddPointScreen — E0 giriş kapısı', () => {
  it('oturum yokken E0 ekranını gösterir; Vazgeç haritaya döner', async () => {
    await renderWithProviders(null);

    expect(screen.getByTestId('add-point-auth-title')).toBeTruthy();
    expect(screen.getByText(tr.points.add.auth.title)).toBeTruthy();
    expect(screen.getByText(tr.points.add.auth.body)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('add-point-cancel'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('canlı modda T-54 yokken "Giriş yap" loginSoon uyarısını açar', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithProviders(null);

    await fireEvent.press(screen.getByTestId('add-point-login'));

    expect(alertSpy).toHaveBeenCalledWith(
      tr.auth.loginSoon.title,
      tr.auth.loginSoon.message,
      expect.any(Array),
    );
  });

  it('mock oturum etkinken "Giriş yap" doğrudan E1 konum adımına geçirir', async () => {
    process.env.EXPO_PUBLIC_MOCK_AUTH = 'true';
    await renderWithProviders(null);

    await fireEvent.press(screen.getByTestId('add-point-login'));

    expect(await screen.findByTestId('add-point-step-1')).toBeTruthy();
  });
});

describe('AddPointScreen — E1 konum ve E2 tür adımları', () => {
  it('E1: konum haritası, 48x48 zoom düğmeleri ve "Bulunduğum yeri kullan" çalışır', async () => {
    await renderWithProviders();

    expect(screen.getByTestId('add-point-step-1')).toBeTruthy();
    const zoomIn = screen.getByTestId('add-point-zoom-in');
    expect(StyleSheet.flatten(zoomIn.props.style).width).toBe(48);
    expect(StyleSheet.flatten(zoomIn.props.style).height).toBe(48);

    await fireEvent.press(screen.getByTestId('add-point-use-current'));
    await waitFor(() =>
      expect(screen.getByTestId('add-point-coords').props.children).toContain('40.99550'),
    );
  });

  it('E1: kampüs dışı koordinatta uyarı gösterir ve E2ye geçirmez', async () => {
    await renderWithProviders();
    const map = screen.getByTestId('mock-map-view');

    await act(async () => {
      map.props.onRegionChangeComplete({
        latitude: 41.5,
        longitude: 39.0,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
    });
    await fireEvent.press(screen.getByTestId('add-point-select-location'));

    expect(screen.getByTestId('add-point-location-notice')).toBeTruthy();
    expect(screen.getByText(tr.points.add.location.outsideCampus)).toBeTruthy();
    expect(screen.queryByTestId('add-point-step-2')).toBeNull();
  });

  it('E2: tür seçmeden devam edilmez; tür seçilince radio durumu güncellenir ve E3 açılır', async () => {
    await renderWithProviders();
    await fireEvent.press(screen.getByTestId('add-point-select-location'));

    await fireEvent.press(screen.getByTestId('add-point-type-continue'));
    expect(screen.getByTestId('add-point-type-error')).toBeTruthy();

    const rampCard = screen.getByTestId('point-type-ramp');
    expect(rampCard.props.accessibilityRole).toBe('radio');
    expect(rampCard.props.accessibilityState.checked).toBe(false);

    await fireEvent.press(rampCard);
    expect(screen.getByTestId('point-type-ramp').props.accessibilityState.checked).toBe(true);

    await fireEvent.press(screen.getByTestId('add-point-type-continue'));
    expect(screen.getByTestId('add-point-step-3')).toBeTruthy();
    expect(mockCheckNearby).toHaveBeenCalledTimes(1);
  });
});

describe('AddPointScreen — E3 doğrulama, E4 gönderim, E5 başarı ve E6 çevrimdışı', () => {
  it('E3: boş gönderimde 2 eksik özetini, fotoğraf ve açıklama hatalarını gösterir', async () => {
    await renderWithProviders();
    await advanceToDetails();

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(screen.getByText(tr.points.add.details.summaryBothMissing)).toBeTruthy();
    expect(screen.getByTestId('add-point-photo-error')).toBeTruthy();
    expect(screen.getByTestId('add-point-description-error')).toBeTruthy();
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it('E3: fotoğraf ekleme/kaldırma (44 pt) ve galeri izin reddi doğru çalışır', async () => {
    await renderWithProviders();
    await advanceToDetails();

    await addOneGalleryPhoto();
    const removeBtn = screen.getByTestId('remove-photo-0');
    expect(removeBtn.props.accessibilityLabel).toBe('Fotoğraf 1, kaldır');
    expect(StyleSheet.flatten(removeBtn.props.style).width).toBeGreaterThanOrEqual(44);
    expect(StyleSheet.flatten(removeBtn.props.style).height).toBeGreaterThanOrEqual(44);

    await fireEvent.press(removeBtn);
    expect(screen.queryByTestId('photo-slot-0')).toBeNull();

    // İzin reddedilince hata şeridi gösterilir.
    mockRequestLibraryPerm.mockResolvedValueOnce({ granted: false, status: 'denied' } as never);
    await fireEvent.press(screen.getByTestId('add-photo-button'));
    await fireEvent.press(screen.getByTestId('pick-photo-gallery'));
    expect(await screen.findByText(tr.points.add.details.galleryPermissionDenied)).toBeTruthy();
  });

  it('E4 -> E5: geçerli gönderim yapılır, pending başarı ekranı görünür ve Başka nokta ekle E1e döner', async () => {
    mockSubmit.mockResolvedValueOnce({
      point: {
        id: 'new-1',
        campus_id: 'c-1',
        type: 'ramp',
        lat: 40.995,
        lng: 39.771,
        description: 'Girişin sağında, korkuluklu.',
        status: 'pending',
        slope_pct: null,
        width_cm: null,
        created_at: '2026-12-17T10:00:00Z',
        updated_at: '2026-12-17T10:00:00Z',
      },
      attachedPhotos: [],
    });

    await renderWithProviders();
    await advanceToDetails();
    await addOneGalleryPhoto();
    await fireEvent.changeText(
      screen.getByTestId('add-point-description-input'),
      'Girişin sağında, korkuluklu.',
    );

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(await screen.findByTestId('add-point-success-title')).toBeTruthy();
    expect(screen.getByText(tr.points.add.success.body)).toBeTruthy();
    expect(mockSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: MOCK_AUTH_USER.id,
        input: expect.objectContaining({
          type: 'ramp',
          description: 'Girişin sağında, korkuluklu.',
          confirmDuplicate: false,
        }),
      }),
    );

    await fireEvent.press(screen.getByTestId('add-point-add-another'));
    expect(screen.getByTestId('add-point-step-1')).toBeTruthy();
  });

  it('E6: ağ hatasında verileri cihazda taslak olarak saklar ve "Tekrar dene" ile yeniden gönderir', async () => {
    mockSubmit.mockRejectedValueOnce(new PointsApiError(ERROR_KEY_NETWORK));
    mockSubmit.mockResolvedValueOnce({
      point: {
        id: 'retry-1',
        campus_id: 'c-1',
        type: 'ramp',
        lat: 40.995,
        lng: 39.771,
        description: 'Kütüphane rampası',
        status: 'pending',
        slope_pct: null,
        width_cm: null,
        created_at: '2026-12-17T10:00:00Z',
        updated_at: '2026-12-17T10:00:00Z',
      },
      attachedPhotos: [],
    });

    await renderWithProviders();
    await advanceToDetails();
    await addOneGalleryPhoto();
    await fireEvent.changeText(
      screen.getByTestId('add-point-description-input'),
      'Kütüphane rampası',
    );

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(await screen.findByTestId('add-point-offline-banner')).toBeTruthy();
    expect(screen.getByText(tr.points.add.offline.banner)).toBeTruthy();
    // Girdi kaybolmaz ve AsyncStorage'a kaydedilir.
    expect(screen.getByTestId('add-point-description-input').props.value).toBe('Kütüphane rampası');
    const savedDraft = await loadAddPointDraft();
    expect(savedDraft?.description).toBe('Kütüphane rampası');
    expect(savedDraft?.photos).toHaveLength(1);

    // "Tekrar dene" başarıya ulaşır ve taslak temizlenir.
    await fireEvent.press(screen.getByTestId('add-point-offline-retry'));
    expect(await screen.findByTestId('add-point-success-title')).toBeTruthy();
    expect(await loadAddPointDraft()).toBeNull();
  });

  it('yinelenen yakın nokta (23505) uyarısında "Yine de ekle" confirmDuplicate=true ile tekrar dener', async () => {
    mockSubmit.mockRejectedValueOnce(new PointsApiError(ERROR_KEY_NEARBY_DUPLICATE));
    mockCheckNearby.mockResolvedValue([
      {
        id: 'near-1',
        type: 'ramp',
        lat: 40.995,
        lng: 39.771,
        description: 'Mevcut rampa',
        status: 'approved',
        distance_m: 6,
      },
    ]);
    mockSubmit.mockResolvedValueOnce({
      point: {
        id: 'dup-ok',
        campus_id: 'c-1',
        type: 'ramp',
        lat: 40.995,
        lng: 39.771,
        description: 'Yan giriş rampası',
        status: 'pending',
        slope_pct: null,
        width_cm: null,
        created_at: '2026-12-17T10:00:00Z',
        updated_at: '2026-12-17T10:00:00Z',
      },
      attachedPhotos: [],
    });

    await renderWithProviders();
    await advanceToDetails();
    await addOneGalleryPhoto();
    await fireEvent.changeText(
      screen.getByTestId('add-point-description-input'),
      'Yan giriş rampası',
    );

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(await screen.findByTestId('add-point-duplicate-banner')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-point-confirm-duplicate'));

    expect(await screen.findByTestId('add-point-success-title')).toBeTruthy();
    expect(mockSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({ confirmDuplicate: true }),
      }),
    );
  });
});

describe('HomeScreen -> Nokta ekle girişi', () => {
  it('"Nokta ekle" düğmesi /add-point ekranını açar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    await fireEvent.press(screen.getByTestId('open-add-point'));
    expect(mockPush).toHaveBeenCalledWith('/add-point');
  });
});
