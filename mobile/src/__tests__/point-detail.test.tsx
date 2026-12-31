import { useEffect as mockUseEffect } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as RN from 'react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';

import { ANNOUNCE_DELAY_MS } from '@/a11y/announce';
import PointDetailScreen from '@/app/point/[id]';
import tr from '@/i18n/locales/tr.json';
import { fetchPointDetail } from '@/points/api';
import { PointsApiError } from '@/points/errors';
import type { PointDetailRow } from '@/points/types';
import { createWrapper } from '@/test/query-wrapper';

// Not: router ve veri katmanı taklittir; ekran okuyucu davranışı cihazda doğrulanmadı.

const ID = '3f2b8c1e-5a4d-4e7b-9c10-2d6f8a9b0c11';
const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockUseAuth = jest.fn();
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => mockUseAuth() }));
const signedOut = { session: null, user: null, isLoading: false, isConfigured: true };
let mockParams: { id?: string | string[] } = { id: ID };
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    navigate: mockNavigate,
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
}));
jest.mock('@/points/api', () => ({ fetchPointDetail: jest.fn() }));

const fetchDetail = jest.mocked(fetchPointDetail);
const FIXED_DATE = '2026-11-12T12:00:00Z';

const DETAIL: PointDetailRow = {
  id: ID,
  campus_id: 'c1',
  type: 'ramp',
  lat: 40.5,
  lng: 39.5,
  description: 'Giriş rampası',
  status: 'pending',
  slope_pct: 6.5,
  width_cm: 120,
  created_by: null,
  created_at: FIXED_DATE,
  updated_at: FIXED_DATE,
  photos: [
    { id: 'a', storage_path: 'x/1.jpg', created_at: '2026-12-01T00:00:00Z' },
    { id: 'b', storage_path: 'x/2.jpg', created_at: '2026-12-02T00:00:00Z' },
  ],
  approve_count: 3,
  reject_count: 1,
};

const renderScreen = () => render(<PointDetailScreen />, { wrapper: createWrapper() });
const rowLabel = (label: string, value: string) => screen.getByLabelText(`${label}: ${value}`);

beforeEach(() => {
  mockParams = { id: ID };
  mockNavigate.mockClear();
  mockPush.mockClear();
  mockUseAuth.mockReturnValue(signedOut);
  fetchDetail.mockReset();
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('PointDetailScreen', () => {
  it('id ile get_point_detail sorgular; yükleniyor metni görünür ve duyurulur (iOS)', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    fetchDetail.mockReturnValue(new Promise(() => {}));
    await renderScreen();

    expect(fetchDetail).toHaveBeenCalledWith(ID);
    expect(screen.getByText(tr.points.detail.loading)).toBeTruthy();
    // Duyuru ekran geçişiyle çakışmasın diye gecikmeli gelir.
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    // Fake timers React Query zamanlayıcısını bozduğu için gerçek zamanlayıcı + geniş zaman aşımı.
    await waitFor(
      () =>
        expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
          tr.points.detail.loading,
        ),
      { timeout: ANNOUNCE_DELAY_MS * 6 },
    );
  });

  it('ondalık eğim virgülle yazılır ve okunur', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, slope_pct: 39.2 });
    await render(<PointDetailScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('point-detail');
    expect(rowLabel(tr.points.detail.slope, 'yüzde 39,2')).toBeTruthy();
    expect(screen.getByText('%39,2')).toBeTruthy();
  });

  it('veri: tür başlıkta (header rolü); durum yazıyla; eğim, genişlik, foto sayısı, oylar', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.getByRole('header')).toHaveTextContent('Rampa');
    expect(screen.getByTestId('status-badge-pending')).toBeTruthy();
    expect(rowLabel(tr.points.detail.description, 'Giriş rampası')).toBeTruthy();
    expect(rowLabel(tr.points.detail.slope, 'yüzde 6,5')).toBeTruthy();
    expect(rowLabel(tr.points.detail.width, '120 santimetre')).toBeTruthy();
    expect(rowLabel(tr.points.detail.approvals, '3')).toBeTruthy();
    expect(rowLabel(tr.points.detail.rejections, '1')).toBeTruthy();
  });

  it('onaylı durum "Onaylı"; eğim/genişlik null ise "Belirtilmemiş"', async () => {
    fetchDetail.mockResolvedValue({
      ...DETAIL,
      status: 'approved',
      slope_pct: null,
      width_cm: null,
    });
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.getByTestId('status-badge-approved')).toBeTruthy();
    expect(screen.getByText('Onaylı')).toBeTruthy();
    expect(rowLabel(tr.points.detail.slope, tr.points.detail.notSpecified)).toBeTruthy();
    expect(rowLabel(tr.points.detail.width, tr.points.detail.notSpecified)).toBeTruthy();
  });

  it('bulunamadı (null/boş dizi): açıklayıcı metin, başlık genel', async () => {
    fetchDetail.mockResolvedValue(null);
    await renderScreen();

    expect(await screen.findByText(tr.points.detail.notFound)).toBeTruthy();
    expect(screen.getByRole('header')).toHaveTextContent(tr.points.detail.title);
  });

  it('hata: eşlenen metin ve "Tekrar dene"', async () => {
    fetchDetail.mockRejectedValueOnce(new PointsApiError('errors.network'));
    await renderScreen();

    expect(await screen.findByText(tr.errors.network)).toBeTruthy();
    fetchDetail.mockResolvedValue(DETAIL);
    await fireEvent.press(screen.getByRole('button', { name: tr.common.retry }));
    expect(await screen.findByTestId('point-detail')).toBeTruthy();
  });

  it('geçersiz id (UUID değil): istek atılmaz, "bulunamadı" görünür, tekrar dene yok', async () => {
    mockParams = { id: 'p1' };
    await renderScreen();

    expect(await screen.findByText(tr.points.detail.notFound)).toBeTruthy();
    expect(fetchDetail).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: tr.common.retry })).toBeNull();
    expect(screen.queryByText(tr.points.detail.loading)).toBeNull();
  });

  it('id yoksa ve dizi içinde geçersizse de istek atılmaz', async () => {
    mockParams = { id: ['../x', ID] };
    await renderScreen();

    expect(await screen.findByText(tr.points.detail.notFound)).toBeTruthy();
    expect(fetchDetail).not.toHaveBeenCalled();
  });

  it('reddedilen durumlu kayıt "Reddedildi" yazısıyla gösterilir', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, status: 'rejected' });
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(rowLabel(tr.points.detail.status, `Rampa, ${tr.points.status.rejected}`)).toBeTruthy();
  });

  it('sunucu hatası (rejected sözü): notConfigured metni ve tekrar dene düğmesi', async () => {
    fetchDetail.mockRejectedValueOnce(new PointsApiError('errors.notConfigured'));
    await renderScreen();

    expect(await screen.findByText(tr.errors.notConfigured)).toBeTruthy();
    expect(screen.getByRole('button', { name: tr.common.retry })).toBeTruthy();
  });

  it('ekran okuyucu etiketinde genişlik "santimetre", eğim "yüzde"; görünür metin aynı', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, slope_pct: 8, width_cm: 120 });
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(rowLabel(tr.points.detail.width, '120 santimetre')).toBeTruthy();
    expect(rowLabel(tr.points.detail.slope, 'yüzde 8')).toBeTruthy();
    expect(screen.getByText('120 cm')).toBeTruthy();
    expect(screen.getByText('%8')).toBeTruthy();
  });

  it('eylemler: Buraya rota (birincil, ilk), Haritada göster, Giriş yap ve Geri; oy yok', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.queryAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      tr.common.back,
      tr.points.detail.photoPrev,
      tr.points.detail.photoNext,
      tr.route.entry.toHere,
      tr.points.detail.showOnMap,
      tr.points.detail.login,
    ]);
  });

  it('"Buraya rota": hedef seçimi atlanır, koordinat ve tür etiketiyle başlangıç seçimine gider', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    fireEvent.press(await screen.findByTestId('route-here'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: {
        dLat: '40.5',
        dLng: '39.5',
        dName: `${tr.points.type.ramp}: ${DETAIL.description}`,
        dKind: 'point',
      },
    });
  });

  it('"Buraya rota" hedef adı: açıklama 40 karaktere kısalır', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, description: 'a'.repeat(60) });
    await renderScreen();
    fireEvent.press(await screen.findByTestId('route-here'));
    expect(mockPush.mock.calls.at(-1)?.[0].params.dName).toBe(
      `${tr.points.type.ramp}: ${'a'.repeat(40)}…`,
    );
  });

  it('"Buraya rota" hedef adı: açıklama boşsa yalnızca tür', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, description: '   ' });
    await renderScreen();
    fireEvent.press(await screen.findByTestId('route-here'));
    expect(mockPush.mock.calls.at(-1)?.[0].params.dName).toBe(tr.points.type.ramp);
  });

  it('"Buraya rota" çift basışta bir kez gider (çift basma kilidi)', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();
    const before = mockPush.mock.calls.length;
    const button = await screen.findByTestId('route-here');
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(mockPush.mock.calls.length - before).toBe(1);
  });

  it('reddedilen noktada "Buraya rota" yok', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, status: 'rejected' });
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.queryByTestId('route-here')).toBeNull();
  });

  it.each(['elevator', 'accessible_wc'] as const)(
    'bina içi nokta (%s): "Buraya rota" yok, not var; "Haritada göster" durur',
    async (type) => {
      fetchDetail.mockResolvedValue({ ...DETAIL, type, status: 'approved' });
      await renderScreen();

      await screen.findByTestId('point-detail');
      expect(screen.queryByTestId('route-here')).toBeNull();
      expect(screen.getByTestId('indoor-no-route').props.accessibilityLabel).toBe(
        tr.points.detail.indoorNoRoute,
      );
      expect(screen.getByTestId('show-on-map')).toBeTruthy();
    },
  );

  it('giriş: eğim satırı yok, genişlik "Kapı genişliği" olarak okunur', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, type: 'entrance', slope_pct: null, width_cm: 88 });
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.queryByText(tr.points.detail.slope)).toBeNull();
    expect(screen.queryByText(tr.points.detail.width)).toBeNull();
    expect(screen.getByText(tr.points.detail.doorWidth)).toBeTruthy();
  });

  it.each(['ramp', 'accessible_parking', 'entrance'] as const)(
    'dış mekân noktası (%s): "Buraya rota" durur, not yok',
    async (type) => {
      fetchDetail.mockResolvedValue({ ...DETAIL, type, status: 'approved' });
      await renderScreen();

      expect(await screen.findByTestId('route-here')).toBeTruthy();
      expect(screen.queryByTestId('indoor-no-route')).toBeNull();
    },
  );

  it('eylemler içerikten ayrı, sabit çubukta durur (kaydırılan ScrollView dışında)', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    const content = await screen.findByTestId('point-detail');
    expect(screen.getByTestId('point-actions')).toBeTruthy();
    expect(within(content).queryByTestId('point-actions')).toBeNull();
    expect(within(content).queryByTestId('show-on-map')).toBeNull();
  });

  it('"Haritada göster" ana haritaya konum parametreleriyle döner', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    await fireEvent.press(await screen.findByRole('button', { name: tr.points.detail.showOnMap }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    const arg = mockNavigate.mock.calls[0][0];
    expect(arg.pathname).toBe('/');
    expect(arg.params).toMatchObject({ focusLat: '40.5', focusLng: '39.5', focusId: ID });
  });

  it('"Giriş yap" /auth/sign-in açar', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    expect(await screen.findByText('Yeni nokta eklemek için giriş yapın.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: tr.points.detail.login }));
    expect(mockPush).toHaveBeenCalledWith('/auth/sign-in');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('giriş yapılmışsa LoginPrompt gösterilmez; "Haritada göster" kalır', async () => {
    mockUseAuth.mockReturnValue({ ...signedOut, session: {}, user: { email: 'a@b.c' } });
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    expect(await screen.findByTestId('show-on-map')).toBeTruthy();
    expect(screen.queryByTestId('login-prompt')).toBeNull();
    expect(screen.queryByText(tr.points.detail.loginPrompt)).toBeNull();
  });

  it('beklemede: rozet ve "rota hesaplamada kullanılmaz" şeridi; onaylıda şerit yok', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    const { unmount } = await renderScreen();
    expect(await screen.findByText(tr.points.detail.statusBadge.pending)).toBeTruthy();
    expect(screen.getByTestId('pending-notice')).toHaveTextContent(tr.points.detail.pendingNotice);
    expect(
      screen.getByTestId('status-shape-pending', { includeHiddenElements: true }),
    ).toBeTruthy();
    await unmount();

    fetchDetail.mockResolvedValue({ ...DETAIL, status: 'approved' });
    await renderScreen();
    expect(await screen.findByText(tr.points.detail.statusBadge.approved)).toBeTruthy();
    expect(
      screen.getByTestId('status-shape-approved', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.queryByTestId('pending-notice')).toBeNull();
  });

  it('eklenme tarihi uzun biçimde gösterilir; geçersiz tarihte satır yok', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    const { unmount } = await renderScreen();
    expect(await screen.findByText('12 Kasım 2026')).toBeTruthy();
    expect(rowLabel(tr.points.detail.createdAt, '12 Kasım 2026')).toBeTruthy();
    await unmount();

    fetchDetail.mockResolvedValue({ ...DETAIL, created_at: 'bozuk' });
    await renderScreen();
    await screen.findByTestId('point-detail');
    expect(screen.queryByText(tr.points.detail.createdAt)).toBeNull();
  });

  it('galeri: fotoğraf sayısı kadar etiketli görsel ve görünür sayaç', async () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
    fetchDetail.mockResolvedValue({
      ...DETAIL,
      photos: DETAIL.photos.map((p) => ({ ...p, storage_path: 'fixture/photo-1.png' })),
    });
    await renderScreen();

    await screen.findByTestId('photo-gallery');
    expect(screen.getAllByRole('image')).toHaveLength(2);
    expect(screen.getByLabelText('Fotoğraf 1 / 2')).toBeTruthy();
    expect(screen.getByLabelText('Fotoğraf 2 / 2')).toBeTruthy();
    expect(screen.getByText(/Fotoğraf 1 \/ 2/, { includeHiddenElements: true })).toBeTruthy();
  });

  it('satır sırası: durum, açıklama, eğim, genişlik, tarih, oylar; "Tür" satırı yok', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();
    await screen.findByTestId('point-detail');

    const tree = JSON.stringify(screen.toJSON());
    const order = [
      'status-badge-pending',
      'pending-notice',
      `${tr.points.detail.description}: `,
      `${tr.points.detail.slope}: `,
      `${tr.points.detail.width}: `,
      `${tr.points.detail.createdAt}: `,
      `${tr.points.detail.approvals}: `,
      `${tr.points.detail.rejections}: `,
    ].map((s) => tree.indexOf(s));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(screen.queryByLabelText('Tür: Rampa')).toBeNull();
  });

  it.each([
    ['approved', 'Rampa, Onaylı', 'Onaylı'],
    ['pending', 'Rampa, Henüz doğrulanmadı', 'Henüz doğrulanmadı'],
    ['rejected', 'Durum: Rampa, Reddedildi', 'Reddedildi'],
  ] as const)(
    '%s: ekran okuyucu etiketi türü söyler, görünen metin aynı',
    async (status, label, text) => {
      fetchDetail.mockResolvedValue({ ...DETAIL, status });
      await renderScreen();
      await screen.findByTestId('point-detail');

      expect(screen.getByLabelText(label)).toBeTruthy();
      expect(screen.getByText(text)).toBeTruthy();
    },
  );

  it('fotoğraf yoksa "Henüz fotoğraf yok" satırı', async () => {
    fetchDetail.mockResolvedValue({ ...DETAIL, photos: [] });
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.getByTestId('photos-empty')).toHaveTextContent(tr.points.detail.noPhotos);
    expect(screen.queryByTestId('photo-gallery')).toBeNull();
  });

  it('tekrar dene: hata şeridi, geri düğmesi her zaman var', async () => {
    fetchDetail.mockRejectedValueOnce(new PointsApiError('errors.network'));
    await renderScreen();

    expect(await screen.findByTestId('detail-error')).toBeTruthy();
    expect(screen.getByRole('button', { name: tr.common.back })).toBeTruthy();
    expect(screen.queryByTestId('point-actions')).toBeNull();
  });

  it('yazı ölçeği 2.0: sabit eylem çubuğu ekranın yarısını aşmaz, içerik ayrı kayar', async () => {
    RN.Dimensions.set({ window: { width: 390, height: 800, scale: 2, fontScale: 2 } });
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    await screen.findByTestId('point-detail');

    const style = StyleSheet.flatten(screen.getByTestId('point-actions-scroll').props.style);
    expect(style.maxHeight).toBeLessThanOrEqual(400);
    expect(screen.getByRole('button', { name: tr.points.detail.showOnMap })).toBeTruthy();
  });
});
