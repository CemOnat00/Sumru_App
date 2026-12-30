import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  Image,
  Linking,
  Platform,
  StyleSheet,
} from 'react-native';

import { FOCUS_DELAY_MS } from '@/a11y/focus';
import AddPointScreen from '@/app/add-point';
import HomeScreen from '@/app/index';
import { useClearDraftOnSignOut } from '@/points/useClearDraftOnSignOut';
import { LOCATION_NUDGE_STEP_M } from '@/config/add-point';
import { CAMPUS_BBOX } from '@/config/campus';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { roundBbox } from '@/points/bbox';
import { checkNearbyPoints, submitPointWithPhotos } from '@/points/create-api';
import {
  addPointDraftKey,
  clearAddPointDraft,
  loadAddPointDraft,
  saveAddPointDraft,
} from '@/points/draft-storage';
import {
  ERROR_KEY_MAX_PHOTOS,
  ERROR_KEY_NEARBY_DUPLICATE,
  ERROR_KEY_NETWORK,
  ERROR_KEY_PHOTO_UNREADABLE,
  PartialSubmitError,
  PointsApiError,
} from '@/points/errors';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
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
  Redirect: () => null,
}));

const mockUseAuth = jest.fn();
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => mockUseAuth() }));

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

// eslint-disable-next-line @typescript-eslint/no-require-imports
const rn = require('react-native') as typeof import('react-native');

interface AuthUser {
  id: string;
  email: string;
}
const TEST_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'test@sumru.local',
};
const OTHER_USER: AuthUser = { id: 'other-user', email: 'baska@sumru.local' };

// Ali'nin AuthContext'i taklit edilir (useAuth); gerçek Supabase istemcisi çağrılmaz.
function authValue(user: AuthUser | null, isLoading = false) {
  return {
    session: user ? { user } : null,
    user,
    isLoading,
    isConfigured: true,
  };
}

function renderWithProviders(initialUser: AuthUser | null = TEST_USER) {
  mockUseAuth.mockReturnValue(authValue(initialUser));
  return render(<AddPointScreen />, { wrapper: createWrapper() });
}

async function openAddPoint(user: AuthUser | null = TEST_USER) {
  await renderWithProviders(user);
  if (user) {
    await screen.findByTestId('add-point-step-1');
    // Bölge olayları harita hazır olup kamera doğrulanana kadar yok sayılır.
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
  }
}

const layoutNotice = (y: number) =>
  act(async () => {
    screen.getByTestId('add-point-notice-area').props.onLayout({ nativeEvent: { layout: { y } } });
  });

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

async function fillValidForm(description = 'Girişin sağında, korkuluklu.') {
  await addOneGalleryPhoto();
  await fireEvent.changeText(screen.getByTestId('add-point-description-input'), description);
}

const okResult = (pointId = 'new-1') => ({
  pointId,
  point: {
    id: pointId,
    campus_id: 'c-1',
    type: 'ramp' as const,
    lat: 40.995,
    lng: 39.771,
    description: 'x',
    status: 'pending' as const,
    slope_pct: null,
    width_cm: null,
    created_at: '2026-12-17T10:00:00Z',
    updated_at: '2026-12-17T10:00:00Z',
  },
  attachedPhotos: [],
});

// RN jest ortamında pencere yazı ölçeği 2'dir; testler varsayılan olarak 1 ister.
function mockFontScale(fontScale: number) {
  return jest
    .spyOn(rn, 'useWindowDimensions')
    .mockReturnValue({ width: 400, height: 800, scale: 2, fontScale });
}

beforeEach(async () => {
  mockUseAuth.mockReset();
  mockUseAuth.mockReturnValue(authValue(TEST_USER));
  mockFontScale(1);
  // Jest'te findNodeHandle null döner; odak çağrıları sınanabilsin.
  jest.spyOn(rn, 'findNodeHandle').mockReturnValue(1);
  jest
    .spyOn(Image, 'getSize')
    .mockImplementation((() => Promise.resolve({ width: 1, height: 1 })) as never);
  await AsyncStorage.clear();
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

afterEach(() => {
  jest.restoreAllMocks();
});

describe('AddPointScreen — E0 giriş kapısı ve oturum', () => {
  it('oturum yokken E0 ekranını gösterir; Vazgeç haritaya döner', async () => {
    await openAddPoint(null);

    expect(screen.getByTestId('add-point-auth-title')).toBeTruthy();
    expect(screen.getByText(tr.points.add.auth.body)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('add-point-cancel'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('girişsiz: "Giriş yap" /auth/sign-in ekranını açar, E1 görünmez', async () => {
    await openAddPoint(null);

    await fireEvent.press(screen.getByTestId('add-point-login'));

    expect(mockPush).toHaveBeenCalledWith('/auth/sign-in');
    expect(screen.queryByTestId('add-point-step-1')).toBeNull();
  });

  it('giriş ekranından dönünce oturum gelmişse akış kendiliğinden E1 konum adımına geçer', async () => {
    const view = await renderWithProviders(null);
    expect(screen.getByTestId('add-point-auth-title')).toBeTruthy();

    mockUseAuth.mockReturnValue(authValue(TEST_USER));
    await view.rerender(<AddPointScreen />);

    expect(await screen.findByTestId('add-point-step-1')).toBeTruthy();
    expect(screen.queryByTestId('add-point-auth-title')).toBeNull();
  });

  it('oturum yükleniyorken yükleniyor görünümü vardır, E0 ve E1 görünmez', async () => {
    mockUseAuth.mockReturnValue(authValue(null, true));
    await render(<AddPointScreen />, { wrapper: createWrapper() });

    expect(screen.getByTestId('add-point-auth-loading')).toBeTruthy();
    expect(screen.queryByTestId('add-point-auth-title')).toBeNull();
    expect(screen.queryByTestId('add-point-step-1')).toBeNull();
  });

  it('kullanıcı değişince önceki kullanıcının form durumu ve taslağı görünmez', async () => {
    const draft = {
      coordinate: { latitude: 40.995, longitude: 39.771 },
      type: 'ramp' as const,
      description: 'ilk kullanıcının taslağı',
      photos: [],
      pointId: null,
    };
    await saveAddPointDraft(TEST_USER.id, draft);
    const view = await renderWithProviders(TEST_USER);
    await screen.findByTestId('add-point-draft-resume');

    mockUseAuth.mockReturnValue(authValue(OTHER_USER));
    await view.rerender(<AddPointScreen />);

    expect(await screen.findByTestId('add-point-step-1')).toBeTruthy();
    expect(screen.queryByTestId('add-point-draft-resume')).toBeNull();
    // Öncekinin taslağı silinmez; yalnızca yeni kullanıcıya gösterilmez.
    expect(await loadAddPointDraft(TEST_USER.id)).not.toBeNull();
  });

  it('oturum kapanınca o kullanıcının taslağı silinir, başkasınınki kalır', async () => {
    const draft = {
      coordinate: { latitude: 40.995, longitude: 39.771 },
      type: 'ramp' as const,
      description: 'd',
      photos: [],
      pointId: null,
    };
    await saveAddPointDraft(TEST_USER.id, draft);
    await saveAddPointDraft(OTHER_USER.id, draft);
    function Probe() {
      useClearDraftOnSignOut();
      return null;
    }
    mockUseAuth.mockReturnValue(authValue(TEST_USER));
    const view = await render(<Probe />);

    mockUseAuth.mockReturnValue(authValue(null));
    await view.rerender(<Probe />);

    await waitFor(async () => expect(await loadAddPointDraft(TEST_USER.id)).toBeNull());
    expect(await loadAddPointDraft(OTHER_USER.id)).not.toBeNull();
  });

  it('oturum yüklenirken geçici null kullanıcı taslağı silmez', async () => {
    const draft = {
      coordinate: { latitude: 40.995, longitude: 39.771 },
      type: 'ramp' as const,
      description: 'd',
      photos: [],
      pointId: null,
    };
    await saveAddPointDraft(TEST_USER.id, draft);
    function Probe() {
      useClearDraftOnSignOut();
      return null;
    }
    mockUseAuth.mockReturnValue(authValue(TEST_USER));
    const view = await render(<Probe />);

    mockUseAuth.mockReturnValue(authValue(null, true));
    await view.rerender(<Probe />);

    expect(await loadAddPointDraft(TEST_USER.id)).not.toBeNull();
  });
});

describe('AddPointScreen — E1 konum', () => {
  it('zoom düğmeleri 48x48, etiket ve ipucu taşır; "Bulunduğum yeri kullan" çalışır', async () => {
    await openAddPoint();

    const zoomIn = screen.getByTestId('add-point-zoom-in');
    expect(StyleSheet.flatten(zoomIn.props.style).width).toBe(48);
    expect(zoomIn.props.accessibilityHint).toBe(tr.map.controls.zoomInHint);

    await fireEvent.press(screen.getByTestId('add-point-use-current'));
    await waitFor(() =>
      expect(screen.getByTestId('add-point-coords').props.children).toContain('40.99550'),
    );
    // Yükleme sırasında etiket değişmez.
    expect(screen.getByTestId('add-point-use-current').props.accessibilityLabel).toBe(
      tr.points.add.location.useCurrent,
    );
  });

  it('kampüs dışı koordinatta uyarı gösterir ve E2ye geçirmez', async () => {
    await openAddPoint();
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onRegionChangeComplete({
        latitude: 41.5,
        longitude: 39.0,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
    });
    await fireEvent.press(screen.getByTestId('add-point-select-location'));

    expect(screen.getByText(tr.points.add.location.outsideCampus)).toBeTruthy();
    expect(screen.queryByTestId('add-point-step-2')).toBeNull();
  });

  it('konum izni reddedilince uyarıda "Ayarları aç" eylemi vardır', async () => {
    mockGetLocationPerm.mockResolvedValue({ granted: false, status: 'denied' } as never);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await openAddPoint();

    await fireEvent.press(screen.getByTestId('add-point-use-current'));
    const action = await screen.findByTestId('add-point-open-settings');
    await fireEvent.press(action);

    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('izin sorulmamışsa "Bulunduğum yeri kullan" ön ekranı açar, "Ayarları aç" göstermez', async () => {
    mockGetLocationPerm.mockResolvedValue({
      granted: false,
      status: 'undetermined',
      canAskAgain: true,
    } as never);
    await openAddPoint();

    await fireEvent.press(screen.getByTestId('add-point-use-current'));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/location-permission'));
    expect(screen.queryByTestId('add-point-open-settings')).toBeNull();
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();
  });

  it('konum servisleri kapalıysa nedeni yazar ve "Ayarları aç" sunar', async () => {
    jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValueOnce(false);
    await openAddPoint();

    await fireEvent.press(screen.getByTestId('add-point-use-current'));

    expect(await screen.findByText(tr.points.add.location.servicesDisabled)).toBeTruthy();
    expect(screen.getByTestId('add-point-open-settings')).toBeTruthy();
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();
  });

  it('kaydırma düğmeleri konumu ayardaki adımla taşır ve yönü duyurur (WCAG 2.5.7)', async () => {
    await openAddPoint();
    const before = screen.getByTestId('add-point-coords').props.children as string;

    for (const dir of ['north', 'south', 'east', 'west']) {
      const btn = screen.getByTestId(`add-point-nudge-${dir}`);
      expect(StyleSheet.flatten(btn.props.style).minHeight).toBeGreaterThanOrEqual(44);
      expect(btn.props.accessibilityRole).toBe('button');
      expect(btn.props.accessibilityHint).toBeTruthy();
    }

    await fireEvent.press(screen.getByTestId('add-point-nudge-north'));
    expect(screen.getByTestId('add-point-nudge-status').props.children).toBe(
      `Konum kuzeye ${LOCATION_NUDGE_STEP_M} m kaydırıldı`,
    );
    const after = screen.getByTestId('add-point-coords').props.children as string;
    expect(after).not.toBe(before);
    const lat = (s: string) => Number(/(\d+\.\d+),/.exec(s)?.[1]);
    expect(lat(after)).toBeGreaterThan(lat(before));

    await fireEvent.press(screen.getByTestId('add-point-nudge-east'));
    expect(screen.getByTestId('add-point-nudge-status').props.children).toContain('doğuya');
  });

  it.each([
    { fontScale: 1, style: { flexBasis: '45%', flexGrow: 1 } },
    { fontScale: 2, style: { width: '100%' } },
  ])(
    'ince ayar: yazı ölçeği $fontScale için sütun düzeni, sıra Kuzey-Güney-Doğu-Batı',
    async ({ fontScale, style }) => {
      const spy = mockFontScale(fontScale);
      try {
        await openAddPoint();
        const cells = screen.getAllByTestId(/^add-point-nudge-cell-/);
        expect(cells.map((c) => c.props.testID.split('-').pop())).toEqual([
          'north',
          'south',
          'east',
          'west',
        ]);
        cells.forEach((c) => expect(StyleSheet.flatten(c.props.style)).toEqual(style));
      } finally {
        spy.mockRestore();
      }
    },
  );

  it('daraltılmış sayfa ekranın en çok %58 kadarıdır (iki ince ayar satırı sığar), geniş %78', async () => {
    const spy = mockFontScale(1);
    try {
      await openAddPoint();
      const maxHeight = () =>
        StyleSheet.flatten(screen.getByTestId('add-point-location-sheet').props.style).maxHeight;
      expect(maxHeight()).toBe('58%');

      await fireEvent.press(screen.getByTestId('add-point-sheet-toggle'));

      expect(maxHeight()).toBe('78%');
    } finally {
      spy.mockRestore();
    }
  });

  it('ilerleme değeri 0 tabanlıdır: 1. adım %25', async () => {
    await openAddPoint();
    expect(screen.getByTestId('add-point-step-1').props.accessibilityValue).toEqual({
      min: 0,
      max: 4,
      now: 1,
    });
  });

  it('harita en az 160 pt kalır; harita alçalınca yakınlaştırma düğmeleri yan yana dizilir', async () => {
    await openAddPoint();
    const area = screen.getByTestId('add-point-map-area');
    expect(StyleSheet.flatten(area.props.style)).toMatchObject({
      minHeight: 160,
      overflow: 'hidden',
    });
    const direction = () =>
      StyleSheet.flatten(screen.getByTestId('add-point-zoom-controls').props.style).flexDirection;
    const setHeight = (height: number) =>
      act(async () => {
        area.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } });
      });

    await setHeight(500);
    expect(direction()).toBeUndefined();
    await setHeight(180);
    expect(direction()).toBe('row');
  });

  it('büyük yazıda altbilgide yalnızca "Bu konumu seç" kalır; diğer düğme içerikle kayar', async () => {
    mockFontScale(2);
    await openAddPoint();
    const scroll = within(screen.getByTestId('add-point-sheet-scroll'));
    expect(scroll.getByTestId('add-point-use-current')).toBeTruthy();
    expect(scroll.queryByTestId('add-point-select-location')).toBeNull();
    expect(screen.getByTestId('add-point-select-location')).toBeTruthy();
  });

  const coords = () => screen.getByTestId('add-point-coords');
  const DRAGGED = {
    latitude: 41.001,
    longitude: 39.771,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01,
  };
  const draggedText = () =>
    tr.points.add.location.coordinates
      .replace('{{lat}}', '41.00100')
      .replace('{{lng}}', '39.77100');

  it('onMapReady hiç gelmese de parmakla seçilen koordinat yazılır', async () => {
    await renderWithProviders();
    await screen.findByTestId('add-point-step-1');

    await act(async () => {
      screen
        .getByTestId('mock-map-view')
        .props.onRegionChangeComplete(DRAGGED, { isGesture: true });
    });

    expect(coords()).toHaveTextContent(draggedText());
  });

  it('kamera denetiminden sonra programlı bölge olayı da koordinatı günceller', async () => {
    await openAddPoint();

    await act(async () => {
      screen.getByTestId('mock-map-view').props.onRegionChangeComplete(DRAGGED);
    });

    expect(coords()).toHaveTextContent(draggedText());
  });

  it.each([1, 2])('yazı ölçeği %s: kampüs dışı uyarısı görünen yere kaydırılır', async (scale) => {
    const spy = mockFontScale(scale);
    const scrollTo = jest.spyOn(rn.ScrollView.prototype as never, 'scrollTo' as never);
    await openAddPoint();
    await act(async () => {
      screen
        .getByTestId('mock-map-view')
        .props.onRegionChangeComplete({ ...DRAGGED, latitude: 10 });
    });
    scrollTo.mockClear();

    await fireEvent.press(screen.getByTestId('add-point-select-location'));
    // Cihazdaki sıra: önce içerik boyutu değişir (konum henüz eski), sonra uyarı yerleşir.
    await fireEvent(screen.getByTestId('add-point-sheet-scroll'), 'contentSizeChange', 400, 900);
    expect(scrollTo).not.toHaveBeenCalled();
    await layoutNotice(320);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 320, animated: false });

    // Aynı uyarı ikinci kez: yerleşim değişmez, onLayout gelmez.
    scrollTo.mockClear();
    await fireEvent.press(screen.getByTestId('add-point-select-location'));
    expect(scrollTo).toHaveBeenCalledWith({ y: 320, animated: false });
    scrollTo.mockRestore();
    spy.mockRestore();
  });

  it('uyarı kalkınca bekleyen kaydırma düşer: sonraki yerleşim listeyi oynatmaz', async () => {
    const scrollTo = jest.spyOn(rn.ScrollView.prototype as never, 'scrollTo' as never);
    await openAddPoint();
    await act(async () => {
      screen
        .getByTestId('mock-map-view')
        .props.onRegionChangeComplete({ ...DRAGGED, latitude: 10 });
    });
    await fireEvent.press(screen.getByTestId('add-point-select-location'));
    await fireEvent.press(screen.getByTestId('add-point-nudge-north'));
    scrollTo.mockClear();

    await layoutNotice(320);

    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
  });

  it('büyük yazıda konum uyarısı "Bulunduğum yeri kullan"ın hemen üstündedir', async () => {
    const spy = mockFontScale(2);
    await openAddPoint();

    const area = screen.getByTestId('add-point-notice-area');
    const siblings = area.parent!.children.map((c) => (typeof c === 'string' ? c : c.props.testID));
    expect(siblings.indexOf('add-point-use-current')).toBe(
      siblings.indexOf('add-point-notice-area') + 1,
    );
    spy.mockRestore();
  });

  it('koordinat metni canlı bölge değildir (harita hareketinde duyurulmaz)', async () => {
    await openAddPoint();
    expect(screen.getByTestId('add-point-coords').props.accessibilityLiveRegion).toBeUndefined();
  });

  it('Genişlet/Daralt düğmesi expanded durumunu bildirir', async () => {
    await openAddPoint();
    const toggle = screen.getByTestId('add-point-sheet-toggle');
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false });

    await fireEvent.press(toggle);

    expect(screen.getByTestId('add-point-sheet-toggle').props.accessibilityState).toMatchObject({
      expanded: true,
    });
  });

  it('yazı ölçeği 1.5 üstündeyse alt sayfa genişlemiş açılır; "Bu konumu seç" kaydırmasız altbilgidedir', async () => {
    const spy = mockFontScale(2);
    try {
      await openAddPoint();
      expect(screen.getByTestId('add-point-sheet-toggle').props.accessibilityState).toMatchObject({
        expanded: true,
      });
      // Seç düğmesi kaydırılan içeriğin dışında (sheetFooter) durur.
      expect(
        within(screen.getByTestId('add-point-location-sheet')).getByTestId(
          'add-point-select-location',
        ),
      ).toBeTruthy();
    } finally {
      spy.mockReturnValue({ width: 400, height: 800, scale: 2, fontScale: 1 });
    }
  });
});

describe('AddPointScreen — E1 kayıtlı noktalar', () => {
  const [approved, pending, other] = SAMPLE_POINT_ROWS;
  const rows = [approved, pending, { ...other, status: 'rejected' as const }];

  it('onaylı ve onay bekleyen nokta haritada görünür, reddedilen görünmez', async () => {
    mockFetchPoints.mockResolvedValue(rows);
    await openAddPoint();

    const markers = await screen.findAllByTestId('mock-marker');
    expect(markers.map((m) => m.props.accessibilityLabel)).toEqual([
      `Rampa, ${approved.description}`,
      `Rampa, ${pending.description}, onay bekliyor`,
    ]);
    expect(mockFetchPoints).toHaveBeenCalledWith(roundBbox(CAMPUS_BBOX));
    expect(screen.queryByTestId('add-point-points-notice')).toBeNull();
  });

  it('işaretçiye basınca yönlendirme olmaz ve form adımı değişmez', async () => {
    mockFetchPoints.mockResolvedValue(rows);
    await openAddPoint();

    const [marker] = await screen.findAllByTestId('mock-marker');
    expect(marker.props.onPress).toBeUndefined();
    await fireEvent.press(marker);

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByTestId('add-point-step-1')).toBeTruthy();
  });

  it('harita kaydırılınca nokta sorgusu yeniden çağrılmaz', async () => {
    mockFetchPoints.mockResolvedValue(rows);
    await openAddPoint();
    await screen.findAllByTestId('mock-marker');

    await act(async () => {
      screen.getByTestId('mock-map-view').props.onRegionChangeComplete({
        latitude: 40.996,
        longitude: 39.772,
        latitudeDelta: 0.002,
        longitudeDelta: 0.002,
      });
    });

    expect(screen.getByTestId('add-point-coords').props.children).toContain('40.99600');
    expect(screen.getAllByTestId('mock-marker')).toHaveLength(2);
    expect(mockFetchPoints).toHaveBeenCalledTimes(1);
  });

  it('noktalar yüklenemezse uyarı gösterir; "Bu konumu seç" yine çalışır', async () => {
    mockFetchPoints.mockRejectedValue(new PointsApiError(ERROR_KEY_NETWORK));
    await openAddPoint();

    expect(await screen.findByTestId('add-point-points-notice')).toHaveTextContent(
      tr.points.add.location.pointsLoadFailed,
    );
    expect(screen.queryByTestId('add-point-location-notice')).toBeNull();

    await fireEvent.press(screen.getByTestId('add-point-select-location'));
    expect(screen.getByTestId('add-point-step-2')).toBeTruthy();
  });
});

describe('AddPointScreen — adım geçişinde odak ve Android geri tuşu', () => {
  it('her adım değişiminde odak yeni adımın "Adım n / 4" satırına gider', async () => {
    jest.useFakeTimers();
    const focus = jest
      .spyOn(AccessibilityInfo, 'setAccessibilityFocus')
      .mockImplementation(() => {});
    try {
      await openAddPoint();
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });
      const afterStep1 = focus.mock.calls.length;
      expect(afterStep1).toBeGreaterThan(0);

      await fireEvent.press(screen.getByTestId('add-point-select-location'));
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });
      const afterStep2 = focus.mock.calls.length;
      expect(afterStep2).toBeGreaterThan(afterStep1);
      expect(screen.getByTestId('add-point-step-2')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('point-type-ramp'));
      await fireEvent.press(screen.getByTestId('add-point-type-continue'));
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });
      expect(focus.mock.calls.length).toBeGreaterThan(afterStep2);
      expect(screen.getByTestId('add-point-step-3')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('geri tuşu bir önceki adıma döner; adım 3te veri varsa önce onay ister', async () => {
    let handler: (() => boolean) | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((
      _e: string,
      cb: () => boolean,
    ) => {
      handler = cb;
      return { remove: jest.fn() };
    }) as never);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openAddPoint();
    await advanceToDetails();

    // Veri yokken doğrudan adım 2'ye döner.
    await act(async () => {
      expect(handler?.()).toBe(true);
    });
    expect(screen.getByTestId('add-point-step-2')).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();

    // Adım 2'den adım 1'e.
    await act(async () => {
      expect(handler?.()).toBe(true);
    });
    expect(screen.getByTestId('add-point-step-1')).toBeTruthy();

    // Adım 1'de sistem davranışı.
    await act(async () => {
      expect(handler?.()).toBe(false);
    });

    // Adım 3te veri varsa onay.
    await advanceToDetails();
    await addOneGalleryPhoto();
    await act(async () => {
      expect(handler?.()).toBe(true);
    });
    expect(alertSpy).toHaveBeenCalledWith(
      tr.points.add.confirmBack.title,
      tr.points.add.confirmBack.message,
      expect.any(Array),
    );
    expect(screen.getByTestId('add-point-step-3')).toBeTruthy();
    const buttons = alertSpy.mock.calls[0][2] as { onPress?: () => void }[];
    await act(async () => {
      buttons[1].onPress?.();
    });
    expect(screen.getByTestId('add-point-step-2')).toBeTruthy();
  });
});

describe('AddPointScreen — E2 tür ve yakın nokta ön kontrolü', () => {
  it('tür seçmeden devam edilmez; seçince E3 açılır ve check_nearby_points bir kez çağrılır', async () => {
    await openAddPoint();
    await fireEvent.press(screen.getByTestId('add-point-select-location'));

    await fireEvent.press(screen.getByTestId('add-point-type-continue'));
    expect(screen.getByTestId('add-point-type-error')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('point-type-ramp'));
    expect(screen.getByTestId('point-type-ramp').props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByTestId('add-point-type-continue'));

    expect(screen.getByTestId('add-point-step-3')).toBeTruthy();
    expect(mockCheckNearby).toHaveBeenCalledTimes(1);
  });

  it('kullanıcı geri dönünce bekleyen ön kontrol sonucu gösterilmez', async () => {
    let resolveNearby: (rows: never[]) => void = () => {};
    mockCheckNearby.mockReturnValueOnce(new Promise((r) => (resolveNearby = r as never)));
    let handler: (() => boolean) | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((
      _e: string,
      cb: () => boolean,
    ) => {
      handler = cb;
      return { remove: jest.fn() };
    }) as never);
    await openAddPoint();
    await advanceToDetails();

    await act(async () => {
      handler?.();
    });
    expect(screen.getByTestId('add-point-step-2')).toBeTruthy();
    await act(async () => {
      resolveNearby([
        {
          id: 'n',
          type: 'ramp',
          lat: 1,
          lng: 1,
          description: 'Eski sonuç',
          status: 'approved',
          distance_m: 3,
        },
      ] as never);
    });
    await fireEvent.press(screen.getByTestId('add-point-type-continue'));

    expect(screen.queryByText(/Eski sonuç/)).toBeNull();
  });

  it('yakın nokta uyarısı bulununca duyurulur ve içerikte ilk sıradadır', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    mockCheckNearby.mockResolvedValue([
      {
        id: 'near-1',
        type: 'ramp',
        lat: 1,
        lng: 1,
        description: 'Mevcut rampa',
        status: 'approved',
        distance_m: 6,
      },
    ]);
    try {
      await openAddPoint();
      await advanceToDetails();
      const banner = await screen.findByTestId('add-point-duplicate-banner');
      await act(async () => {
        jest.advanceTimersByTime(600);
      });

      expect(announce).toHaveBeenCalledWith(expect.stringContaining('Mevcut rampa'));
      // Adım satırından sonraki ilk içerik öğesi.
      const progress = screen.getByTestId('add-point-step-3');
      const siblings = progress.parent?.children ?? [];
      const idx = siblings.findIndex((c) => typeof c !== 'string' && c === progress);
      const next = siblings[idx + 1];
      expect(typeof next !== 'string' && next.props.testID).toBe(
        'add-point-duplicate-banner-region',
      );
      expect(banner).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('AddPointScreen — E3 form hataları ve fotoğraflar', () => {
  it('boş gönderimde özet, alan hataları ve etiket/odak davranışı', async () => {
    jest.useFakeTimers();
    const focus = jest
      .spyOn(AccessibilityInfo, 'setAccessibilityFocus')
      .mockImplementation(() => {});
    try {
      await openAddPoint();
      await advanceToDetails();
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });
      expect(screen.getByText(tr.points.add.details.photosLabel)).toBeTruthy();
      expect(screen.getByText(tr.points.add.details.descriptionLabel)).toBeTruthy();
      focus.mockClear();

      await fireEvent.press(screen.getByTestId('add-point-submit'));
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });

      expect(screen.getByText(tr.points.add.details.summaryBothMissing)).toBeTruthy();
      expect(screen.getByTestId('add-point-photo-error')).toBeTruthy();
      expect(screen.getByTestId('add-point-description-error')).toBeTruthy();
      expect(mockSubmit).not.toHaveBeenCalled();
      expect(screen.getByTestId('add-photo-button').props.accessibilityLabel).toContain(
        tr.points.add.details.photoRequired,
      );
      expect(screen.getByTestId('add-point-description-input').props.accessibilityLabel).toContain(
        tr.points.add.details.descriptionRequiredError,
      );
      // Odak ilk hatalı alana (fotoğraf) gitti.
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('fotoğraf yokken yalnızca açıklama doluysa odak fotoğrafa, fotoğraf varsa açıklamaya gider', async () => {
    jest.useFakeTimers();
    const focus = jest
      .spyOn(AccessibilityInfo, 'setAccessibilityFocus')
      .mockImplementation(() => {});
    try {
      await openAddPoint();
      await advanceToDetails();
      await addOneGalleryPhoto();
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });
      focus.mockClear();

      await fireEvent.press(screen.getByTestId('add-point-submit'));
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });

      expect(screen.getByText(tr.points.add.details.summaryDescriptionMissing)).toBeTruthy();
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('fotoğraf ekleme/kaldırma: etiketler, duyuru, 44 pt kaldır düğmesi ve odak "Fotoğraf ekle"ye', async () => {
    jest.useFakeTimers();
    const focus = jest
      .spyOn(AccessibilityInfo, 'setAccessibilityFocus')
      .mockImplementation(() => {});
    try {
      await openAddPoint();
      await advanceToDetails();

      const addBtn = screen.getByTestId('add-photo-button');
      expect(addBtn.props.accessibilityState).toMatchObject({ expanded: false });
      await fireEvent.press(addBtn);
      expect(screen.getByTestId('add-photo-button').props.accessibilityState).toMatchObject({
        expanded: true,
      });
      expect(screen.getByTestId('pick-photo-cancel')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });
      expect(focus).toHaveBeenCalled(); // menü açılınca ilk seçeneğe

      await fireEvent.press(screen.getByTestId('pick-photo-gallery'));
      await screen.findByTestId('photo-slot-0');
      expect(screen.getByTestId('photo-image-0').props.accessibilityLabel).toBe('Fotoğraf 1 / 5');
      expect(screen.getByTestId('photo-status').props.children).toBe('Fotoğraf eklendi, 1 / 5');

      const removeBtn = screen.getByTestId('remove-photo-0');
      expect(removeBtn.props.accessibilityLabel).toBe('Fotoğraf 1, kaldır');
      expect(StyleSheet.flatten(removeBtn.props.style).width).toBeGreaterThanOrEqual(44);
      focus.mockClear();
      await fireEvent.press(removeBtn);
      await act(async () => {
        jest.advanceTimersByTime(FOCUS_DELAY_MS + 10);
      });

      expect(screen.queryByTestId('photo-slot-0')).toBeNull();
      expect(screen.getByTestId('photo-status').props.children).toBe('Fotoğraf kaldırıldı, 0 / 5');
      expect(focus).toHaveBeenCalledTimes(1);
      const slotStyle = StyleSheet.flatten(screen.getByTestId('add-photo-button').props.style);
      expect(slotStyle.minHeight).toBe(108);
      expect(slotStyle.overflow).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it('galeri izni reddedilince hata gösterilir; "İptal" menüyü kapatır', async () => {
    await openAddPoint();
    await advanceToDetails();
    mockRequestLibraryPerm.mockResolvedValueOnce({ granted: false, status: 'denied' } as never);
    await fireEvent.press(screen.getByTestId('add-photo-button'));
    await fireEvent.press(screen.getByTestId('pick-photo-gallery'));
    expect(await screen.findByText(tr.points.add.details.galleryPermissionDenied)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('add-photo-button'));
    await fireEvent.press(screen.getByTestId('pick-photo-cancel'));
    expect(screen.queryByTestId('photo-source-menu')).toBeNull();
  });

  it('karakter sayacı sınıra 50 karakter kalınca bir kez duyurulur', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    try {
      await openAddPoint();
      await advanceToDetails();
      const input = screen.getByTestId('add-point-description-input');

      await fireEvent.changeText(input, 'a'.repeat(449));
      await act(async () => {
        jest.advanceTimersByTime(600);
      });
      expect(announce).not.toHaveBeenCalledWith(
        tr.points.add.details.descriptionRemaining.replace('{{count}}', '50'),
      );

      await fireEvent.changeText(input, 'a'.repeat(450));
      await act(async () => {
        jest.advanceTimersByTime(600);
      });
      await fireEvent.changeText(input, 'a'.repeat(460));
      await act(async () => {
        jest.advanceTimersByTime(600);
      });

      const calls = announce.mock.calls.filter(([m]) => m === 'Sınıra 50 karakter kaldı');
      expect(calls).toHaveLength(1);
      expect(screen.getByTestId('add-point-description-near-limit')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('AddPointScreen — E4 gönderim, E5 başarı, E6 çevrimdışı', () => {
  it('başarılı gönderim: E5 başlığı ve "Onay bekliyor" terimi; Başka nokta ekle E1e döner ve taslağı siler', async () => {
    mockSubmit.mockResolvedValueOnce(okResult());
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect((await screen.findByTestId('add-point-success-title')).props.children).toBe(
      'Nokta gönderildi, onay bekliyor',
    );
    expect(screen.getByTestId('add-point-success-body').props.children).toContain(
      tr.points.status.pending,
    );
    expect(mockSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: TEST_USER.id,
        existingPointId: null,
        input: expect.objectContaining({ type: 'ramp', confirmDuplicate: false }),
      }),
    );

    await saveAddPointDraft(TEST_USER.id, {
      coordinate: { latitude: 1, longitude: 1 },
      type: null,
      description: '',
      photos: [],
      pointId: null,
    });
    await fireEvent.press(screen.getByTestId('add-point-add-another'));
    expect(screen.getByTestId('add-point-step-1')).toBeTruthy();
    expect(await loadAddPointDraft(TEST_USER.id)).toBeNull();
  });

  it('çift basma gönderimi bir kez çağırır; gönderim sırasında görünür metin gösterilir', async () => {
    let resolve: (v: ReturnType<typeof okResult>) => void = () => {};
    mockSubmit.mockReturnValue(new Promise((r) => (resolve = r)));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();

    const submit = screen.getByTestId('add-point-submit');
    await act(async () => {
      void fireEvent.press(submit);
      void fireEvent.press(submit);
    });

    expect(mockSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('add-point-submitting-text').props.children).toBe(
      tr.points.add.submitting,
    );
    await act(async () => {
      resolve(okResult());
    });
    await screen.findByTestId('add-point-success-title');
  });

  it('Android: gönderim metni canlı bölgedir; iOS: başarıda bekleyen duyuru iptal edilir', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    let resolve: (v: ReturnType<typeof okResult>) => void = () => {};
    mockSubmit.mockReturnValue(new Promise((r) => (resolve = r)));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();
    await fireEvent.press(screen.getByTestId('add-point-submit'));
    expect(screen.getByTestId('add-point-submitting-text').props.accessibilityLiveRegion).toBe(
      'polite',
    );
    await act(async () => {
      resolve(okResult());
    });
    await screen.findByTestId('add-point-success-title');
  });

  it('iOS: başarıya geçince "gönderiliyor" duyurusu hiç okunmaz', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    mockSubmit.mockResolvedValue(okResult());
    try {
      await openAddPoint();
      await advanceToDetails();
      await fillValidForm();
      await fireEvent.press(screen.getByTestId('add-point-submit'));
      await screen.findByTestId('add-point-success-title');
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(announce).not.toHaveBeenCalledWith(tr.points.add.submitting);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ağ hatasında taslak kullanıcıya bağlı saklanır; "Tekrar dene" başarıda taslağı siler', async () => {
    mockSubmit.mockRejectedValueOnce(new PointsApiError(ERROR_KEY_NETWORK));
    mockSubmit.mockResolvedValueOnce(okResult('retry-1'));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm('Kütüphane rampası');

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(await screen.findByTestId('add-point-offline-banner')).toBeTruthy();
    expect(screen.getByTestId('add-point-description-input').props.value).toBe('Kütüphane rampası');
    expect(await AsyncStorage.getItem(addPointDraftKey(TEST_USER.id))).not.toBeNull();
    const saved = await loadAddPointDraft(TEST_USER.id);
    expect(saved?.description).toBe('Kütüphane rampası');
    expect(saved?.pointId).toBeNull();

    await fireEvent.press(screen.getByTestId('add-point-offline-retry'));
    expect(await screen.findByTestId('add-point-success-title')).toBeTruthy();
    expect(await loadAddPointDraft(TEST_USER.id)).toBeNull();
  });

  it('kısmi hata: nokta kimliği tutulur, "Tekrar dene" existingPointId ile yalnızca eksikleri tamamlar', async () => {
    mockSubmit.mockImplementationOnce(async (params) => {
      params.onPhotoStatus?.(params.photos[0].id, 'error');
      throw new PartialSubmitError(new PointsApiError(ERROR_KEY_MAX_PHOTOS), 'point-77', []);
    });
    mockSubmit.mockResolvedValueOnce(okResult('point-77'));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    const banner = await screen.findByTestId('add-point-error-banner');
    expect(banner).toBeTruthy();
    expect(screen.getByText(new RegExp(tr.points.add.errors.maxPhotosReached))).toBeTruthy();
    expect(screen.getByTestId('add-point-description-input').props.editable).toBe(false);
    // Taslak pointId ile saklandı.
    expect((await loadAddPointDraft(TEST_USER.id))?.pointId).toBe('point-77');

    await fireEvent.press(screen.getByTestId('add-point-partial-retry'));

    expect(await screen.findByTestId('add-point-success-title')).toBeTruthy();
    expect(mockSubmit).toHaveBeenCalledTimes(2);
    expect(mockSubmit.mock.calls[1][0]).toMatchObject({ existingPointId: 'point-77' });
  });

  it('bilinmeyen hata "Nokta gönderilemedi" der, "Noktalar yüklenemedi" demez', async () => {
    mockSubmit.mockRejectedValueOnce(new Error('boom'));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(await screen.findByText(tr.points.add.errors.submitFailed)).toBeTruthy();
    expect(screen.queryByText(tr.errors.unknown)).toBeNull();
  });

  it('yerel fotoğraf okuma hatası taslak kaydetmez ve "yeniden seçin" der', async () => {
    mockSubmit.mockRejectedValueOnce(new PointsApiError(ERROR_KEY_PHOTO_UNREADABLE));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect(await screen.findByText(tr.points.add.errors.photoUnreadable)).toBeTruthy();
    expect(screen.queryByTestId('add-point-offline-banner')).toBeNull();
    expect(await loadAddPointDraft(TEST_USER.id)).toBeNull();
  });

  it('günlük sınır hatası kendi metnini gösterir', async () => {
    mockSubmit.mockRejectedValueOnce(new PointsApiError('points.add.errors.dailyLimitExceeded'));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();
    await fireEvent.press(screen.getByTestId('add-point-submit'));
    expect(await screen.findByText(tr.points.add.errors.dailyLimitExceeded)).toBeTruthy();
  });

  it('yetkisiz (42501) hatası giriş gerekli metnini gösterir', async () => {
    mockSubmit.mockRejectedValueOnce(new PointsApiError('errors.unauthorized'));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm();
    await fireEvent.press(screen.getByTestId('add-point-submit'));
    expect(await screen.findByText(tr.errors.unauthorized)).toBeTruthy();
  });

  it('yinelenen nokta (23505): ön kontrol sonucu yeniden kullanılır (ikinci sorgu yok); "Yine de ekle" confirmDuplicate=true gönderir', async () => {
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
    mockSubmit.mockRejectedValueOnce(new PointsApiError(ERROR_KEY_NEARBY_DUPLICATE));
    mockSubmit.mockResolvedValueOnce(okResult('dup-ok'));
    await openAddPoint();
    await advanceToDetails();
    await fillValidForm('Yan giriş rampası');
    expect(await screen.findByTestId('add-point-duplicate-banner')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('add-point-submit'));
    await screen.findByText(tr.points.add.errors.nearbyDuplicate);
    await fireEvent.press(screen.getByTestId('add-point-confirm-duplicate'));

    expect(await screen.findByTestId('add-point-success-title')).toBeTruthy();
    expect(mockSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ confirmDuplicate: true }) }),
    );
    expect(mockCheckNearby).toHaveBeenCalledTimes(1);
  });
});

describe('AddPointScreen — taslak sürdür / sil', () => {
  const draft = (over = {}) => ({
    coordinate: { latitude: 40.9955, longitude: 39.7725 },
    type: 'ramp' as const,
    description: 'Kaydedilmiş açıklama',
    photos: [
      { id: 'a', uri: 'file:///a.jpg', mimeType: 'image/jpeg', status: 'ready' as const },
      { id: 'b', uri: 'file:///yok.jpg', mimeType: 'image/jpeg', status: 'ready' as const },
    ],
    pointId: null,
    ...over,
  });

  it('taslak açılışta sorulur; "Sürdür" verileri yükler, olmayan fotoğrafı düşürür ve söyler', async () => {
    await saveAddPointDraft(TEST_USER.id, draft());
    jest
      .spyOn(Image, 'getSize')
      .mockImplementation(((uri: string) =>
        uri.includes('yok')
          ? Promise.reject(new Error('yok'))
          : Promise.resolve({ width: 1, height: 1 })) as never);
    await renderWithProviders();

    expect(await screen.findByTestId('add-point-draft-title')).toBeTruthy();
    expect(screen.queryByTestId('add-point-step-1')).toBeNull();

    await fireEvent.press(screen.getByTestId('add-point-draft-resume'));

    expect(await screen.findByTestId('add-point-step-3')).toBeTruthy();
    expect(screen.getByTestId('add-point-description-input').props.value).toBe(
      'Kaydedilmiş açıklama',
    );
    expect(screen.getByTestId('photo-slot-0')).toBeTruthy();
    expect(screen.queryByTestId('photo-slot-1')).toBeNull();
    expect(screen.getByTestId('add-point-dropped-photos')).toBeTruthy();
  });

  it('"Sil" taslağı siler ve E1e geçer', async () => {
    await saveAddPointDraft(TEST_USER.id, draft());
    await renderWithProviders();

    await fireEvent.press(await screen.findByTestId('add-point-draft-discard'));

    expect(await screen.findByTestId('add-point-step-1')).toBeTruthy();
    expect(await loadAddPointDraft(TEST_USER.id)).toBeNull();
  });

  it('başka kullanıcının taslağı sorulmaz', async () => {
    await saveAddPointDraft(OTHER_USER.id, draft());
    await renderWithProviders();

    expect(await screen.findByTestId('add-point-step-1')).toBeTruthy();
    expect(screen.queryByTestId('add-point-draft-title')).toBeNull();
  });

  it('pointId taşıyan taslak sürdürülünce "Tekrar dene" existingPointId ile gider', async () => {
    await saveAddPointDraft(TEST_USER.id, draft({ pointId: 'point-5' }));
    mockSubmit.mockResolvedValueOnce(okResult('point-5'));
    await renderWithProviders();
    await fireEvent.press(await screen.findByTestId('add-point-draft-resume'));
    await screen.findByTestId('add-point-step-3');

    await fireEvent.press(screen.getByTestId('add-point-submit'));

    await screen.findByTestId('add-point-success-title');
    expect(mockSubmit.mock.calls[0][0]).toMatchObject({ existingPointId: 'point-5' });
    expect(mockCheckNearby).not.toHaveBeenCalled();
  });
});

describe('AddPointScreen — örnek veri (fixture) modu', () => {
  const NOTICE = tr.points.add.sampleData.notice;

  it('her adımda "gönderilmez" uyarısı vardır; başarı ekranı "gönderildi" demez', async () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
    mockSubmit.mockResolvedValueOnce(okResult());
    await openAddPoint();
    expect(screen.getByTestId('sample-data-notice')).toHaveTextContent(NOTICE);
    await fireEvent.press(screen.getByTestId('add-point-select-location'));
    expect(screen.getByTestId('sample-data-notice')).toHaveTextContent(NOTICE);
    await fireEvent.press(screen.getByTestId('point-type-ramp'));
    await fireEvent.press(screen.getByTestId('add-point-type-continue'));
    expect(screen.getByTestId('sample-data-notice')).toHaveTextContent(NOTICE);
    await fillValidForm();
    await fireEvent.press(screen.getByTestId('add-point-submit'));

    expect((await screen.findByTestId('add-point-success-title')).props.children).toBe(
      tr.points.add.sampleData.successTitle,
    );
    expect(screen.getByTestId('add-point-success-body').props.children).toBe(
      tr.points.add.sampleData.successBody,
    );
    expect(screen.getByTestId('sample-data-notice')).toHaveTextContent(NOTICE);
    expect(screen.queryByText(tr.points.add.success.title)).toBeNull();
    expect(screen.queryByText(/onay bekliyor/i)).toBeNull();
  });

  it('live modda uyarı yoktur', async () => {
    await openAddPoint();
    expect(screen.queryByTestId('sample-data-notice')).toBeNull();
    await advanceToDetails();
    expect(screen.queryByTestId('sample-data-notice')).toBeNull();
  });
});

describe('AddPointScreen — şerit kapsayıcıları (Android canlı bölge)', () => {
  it('mesaj yokken de bağlıdır', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await openAddPoint();
    expect(
      screen.getByTestId('add-point-location-notice-region').props.accessibilityLiveRegion,
    ).toBe('polite');
    expect(screen.queryByTestId('add-point-location-notice')).toBeNull();

    await fireEvent.press(screen.getByTestId('add-point-select-location'));
    expect(screen.getByTestId('add-point-type-error-region').props.accessibilityLiveRegion).toBe(
      'assertive',
    );
    expect(screen.queryByTestId('add-point-type-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('add-point-type-continue'));
    expect(screen.getByTestId('add-point-type-error')).toHaveTextContent(
      tr.points.add.type.required,
    );
    await fireEvent.press(screen.getByTestId('point-type-ramp'));
    await fireEvent.press(screen.getByTestId('add-point-type-continue'));
    for (const [id, politeness] of [
      ['add-point-duplicate-banner', 'polite'],
      ['add-point-offline-banner', 'polite'],
      ['add-point-error-banner', 'assertive'],
    ]) {
      expect(screen.getByTestId(`${id}-region`).props.accessibilityLiveRegion).toBe(politeness);
      expect(screen.queryByTestId(id)).toBeNull();
    }
    // Mesaj yokken eylem düğmeleri ne çizilir ne de ekran okuyucuya açılır.
    for (const id of ['confirm-duplicate', 'offline-retry', 'partial-retry']) {
      expect(screen.queryByTestId(`add-point-${id}`, { includeHiddenElements: true })).toBeNull();
    }
    for (const name of [
      tr.points.add.duplicate.confirm,
      tr.points.add.offline.retry,
      tr.common.retry,
    ]) {
      expect(screen.queryByRole('button', { name, includeHiddenElements: true })).toBeNull();
    }
  });
});

describe('HomeScreen -> Nokta ekle girişi', () => {
  // Test kurulumu AsyncStorage'ı sıfırlıyor olabilir; ana ekran onboarding'e yönlenmesin.
  beforeEach(async () => {
    await AsyncStorage.setItem('sumru.onboarding.profileAsked.v1', 'true');
  });

  it('"Nokta ekle" düğmesi /add-point ekranını açar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    await fireEvent.press(screen.getByTestId('open-add-point'));
    expect(mockPush).toHaveBeenCalledWith('/add-point');
  });

  it('iki düğme sarılabilir satırdadır (büyük yazıda alt alta)', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });
    const row = screen.getByTestId('open-add-point').parent;
    expect(StyleSheet.flatten(row?.props.style).flexWrap).toBe('wrap');
  });
});

void clearAddPointDraft;
