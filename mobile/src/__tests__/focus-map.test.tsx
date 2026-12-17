import { render, screen, waitFor } from '@testing-library/react-native';

import HomeScreen from '@/app/index';
import { DEFAULT_REGION } from '@/config/default-region';
import tr from '@/i18n/locales/tr.json';
import { mapMock } from '@/test/map-mock';
import { createWrapper } from '@/test/query-wrapper';

let mockSearchParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => mockSearchParams,
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn(async () => []) }));

const renderHome = () => render(<HomeScreen />, { wrapper: createWrapper() });
beforeEach(() => {
  mockSearchParams = {};
});

describe('harita odak parametresi (Haritada göster)', () => {
  it('geçerli parametre haritayı noktaya ortalar', async () => {
    mockSearchParams = { focusLat: '40.1', focusLng: '39.2', focusId: 'x', focusTick: '1' };
    await renderHome();

    await waitFor(() => expect(mapMock.animateToRegion).toHaveBeenCalled());
    expect(mapMock.animateToRegion.mock.calls[0][0]).toMatchObject({
      latitude: 40.1,
      longitude: 39.2,
    });
  });

  it('geçersiz veya eksik parametre yok sayılır', async () => {
    mockSearchParams = { focusLat: 'abc', focusLng: '39.2' };
    await renderHome();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
  });

  it('parametre yokken harita kaymaz', async () => {
    await renderHome();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
    expect(DEFAULT_REGION).toBeTruthy();
  });

  it('fixture modunda "Örnek veri" şeridi görünür; canlıda yok', async () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
    const { unmount } = await renderHome();
    expect(screen.getByTestId('sample-data-notice')).toHaveTextContent(tr.points.sampleData);
    await unmount();
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    await renderHome();
    expect(screen.queryByTestId('sample-data-notice')).toBeNull();
  });
});
