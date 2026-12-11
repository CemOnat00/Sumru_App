import { useEffect as mockUseEffect } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';

import PointDetailScreen from '@/app/point/[id]';
import tr from '@/i18n/locales/tr.json';
import { fetchPointDetail } from '@/points/api';
import { PointsApiError } from '@/points/errors';
import type { PointDetailRow } from '@/points/types';
import { createWrapper } from '@/test/query-wrapper';

// Not: router ve veri katmanı taklittir; ekran okuyucu davranışı cihazda doğrulanmadı.

const ID = '3f2b8c1e-5a4d-4e7b-9c10-2d6f8a9b0c11';
let mockParams: { id?: string | string[] } = { id: ID };
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
}));
jest.mock('@/points/api', () => ({ fetchPointDetail: jest.fn() }));

const fetchDetail = jest.mocked(fetchPointDetail);

const DETAIL: PointDetailRow = {
  id: ID,
  campus_id: 'c1',
  type: 'ramp',
  lat: 1,
  lng: 2,
  description: 'Giriş rampası',
  status: 'pending',
  slope_pct: 6.5,
  width_cm: 120,
  created_by: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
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
    await waitFor(() =>
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        tr.points.detail.loading,
      ),
    );
  });

  it('veri: tür başlıkta (header rolü); durum yazıyla; eğim, genişlik, foto sayısı, oylar', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.getByRole('header')).toHaveTextContent('Rampa');
    expect(rowLabel(tr.points.detail.status, 'Onay bekliyor')).toBeTruthy();
    expect(rowLabel(tr.points.detail.description, 'Giriş rampası')).toBeTruthy();
    expect(rowLabel(tr.points.detail.slope, 'yüzde 6.5')).toBeTruthy();
    expect(rowLabel(tr.points.detail.width, '120 santimetre')).toBeTruthy();
    expect(rowLabel(tr.points.detail.photos, '2')).toBeTruthy();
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
    expect(rowLabel(tr.points.detail.status, 'Onaylı')).toBeTruthy();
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
    expect(rowLabel(tr.points.detail.status, tr.points.status.rejected)).toBeTruthy();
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

  it('fotoğraf galerisi, oy ve rota düğmesi yok (T-58)', async () => {
    fetchDetail.mockResolvedValue(DETAIL);
    await renderScreen();

    await screen.findByTestId('point-detail');
    expect(screen.queryAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      tr.common.back,
    ]);
  });
});
