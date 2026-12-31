import { router, Stack, useNavigation } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { Text } from 'react-native';

import BuildingInfoScreen from '@/app/building/[code]';
import RouteLayout from '@/app/route/_layout';
import RouteStartScreen from '@/app/route/start';
import tr from '@/i18n/locales/tr.json';
import places from '@/route/fixtures/places.json';
import { createWrapper } from '@/test/query-wrapper';

// Gerçek yığın: router taklit edilmez.
jest.mock('@/route/delay', () => ({ fixtureDelay: async () => {}, FIXTURE_DELAY_MS: 0 }));

const eem = places.buildings.find((b) => b.code === 'KTU-EEMBM')!;
const Providers = createWrapper();

type Nav = { getState: () => { routes: { name: string; state?: unknown }[] } };
let root: Nav;
function Home() {
  const navigation = useNavigation() as unknown as Nav;
  useEffect(() => {
    root = navigation;
  }, [navigation]);
  return <Text>ana</Text>;
}
const Leaf = () => <Text>ekran</Text>;

const routes = {
  _layout: () => (
    <Providers>
      <Stack screenOptions={{ headerShown: false }} />
    </Providers>
  ),
  index: Home,
  'route/_layout': RouteLayout,
  'route/destination': Leaf,
  'route/start': RouteStartScreen,
  'route/result': Leaf,
  'building/[code]': BuildingInfoScreen,
};

type State = { routes: { name: string; state?: State }[] };
const stack = () =>
  root
    .getState()
    .routes.map((r) => (r.state ? [r.name, (r.state as State).routes.map((x) => x.name)] : r.name));

const OLD = '?dLat=40.998&dLng=39.771&dName=Eski+hedef&dKind=building';
const go = (path: string) => act(async () => router.push(path as never));

async function pressRouteHere() {
  await act(async () => {
    const button = await screen.findByTestId('building-route-here');
    fireEvent.press(button);
    fireEvent.press(button);
  });
  expect(await screen.findByText(`Hedef: ${eem.name}`)).toBeTruthy();
  expect(screen.queryByText('Hedef: Eski hedef')).toBeNull();
}

beforeEach(() => {
  delete process.env.EXPO_PUBLIC_DATA_SOURCE;
});

describe('bina sayfasından "Buraya rota" (gerçek yığın)', () => {
  it('sonuç ekranından: aynı rota yığınına döner, yeni hedef görünür', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await go('/route/destination');
    await go(`/route/start${OLD}`);
    await go(`/route/result${OLD}&sHere=1`);
    await go('/building/KTU-EEMBM');

    await pressRouteHere();
    expect(stack()).toEqual(['index', ['route', ['destination', 'start']]]);
  });

  it('hedef listesinden: liste yığında kalır', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await go('/route/destination');
    await go('/building/KTU-EEMBM');

    await pressRouteHere();
    expect(stack()).toEqual(['index', ['route', ['destination', 'start']]]);
  });

  it('doğrudan açılış: rota yığını yoksa bina sayfasının üstüne açılır', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await go('/building/KTU-EEMBM');

    await pressRouteHere();
    expect(stack()).toEqual(['index', 'building/[code]', ['route', ['start']]]);
    expect(screen.queryByText(tr.buildingInfo.loading)).toBeNull();
  });
});
