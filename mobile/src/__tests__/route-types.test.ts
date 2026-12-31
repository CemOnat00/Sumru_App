import { CAMPUS_SLUG } from '@/config/campus';
import { getDataSource, isFixtureSource } from '@/config/data-source';
import alreadyAt from '@/route/fixtures/route-already-at-destination.json';
import unnamed from '@/route/fixtures/route-coordinates-unnamed.json';
import restricted from '@/route/fixtures/route-restricted-long.json';
import stairs from '@/route/fixtures/route-standard-stairs.json';
import places from '@/route/fixtures/places.json';
import { type RouteResponse } from '@/route/types';

const KEYS = [
  'route.step.start',
  'route.step.straight',
  'route.step.turn',
  'route.step.arrive',
  'route.step.already_at_destination',
];

describe('veri kaynağı anahtarı', () => {
  const original = process.env.EXPO_PUBLIC_DATA_SOURCE;
  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_DATA_SOURCE;
    else process.env.EXPO_PUBLIC_DATA_SOURCE = original;
  });

  it('varsayılan fixture', () => {
    delete process.env.EXPO_PUBLIC_DATA_SOURCE;
    expect(getDataSource()).toBe('fixture');
    expect(isFixtureSource()).toBe(true);
  });

  it('yalnızca live canlıya geçirir; bilinmeyen değer fixture', () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    expect(getDataSource()).toBe('live');
    expect(isFixtureSource()).toBe(false);
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'prod';
    expect(getDataSource()).toBe('fixture');
  });
});

it('kampüs slug ayar dosyasından gelir', () => {
  expect(CAMPUS_SLUG).toBe('ktu-kanuni');
});

describe.each([
  ['standart merdivenli', stairs],
  ['hareket kısıtlı', restricted],
  ['adsız koordinat', unnamed],
  ['zaten hedefte', alreadyAt],
])('fixture biçimi: %s', (_n, raw) => {
  const r = raw as unknown as RouteResponse;

  it('kök alanlar ve özet tutarlı', () => {
    expect(r.campus_slug).toBe(CAMPUS_SLUG);
    expect(r.voice_guidance).toBe(false);
    expect(r.summary.written_step_count).toBe(r.written_steps.length);
    expect(r.summary.polyline_points_count).toBe(r.polyline.length);
    expect(r.summary.steps_segments_count).toBe(r.written_steps.filter((s) => s.is_steps).length);
  });

  it('adımlar sıralı, anahtarlar geçerli, polyline {latitude, longitude}', () => {
    r.written_steps.forEach((s, i) => {
      expect(s.step_no).toBe(i + 1);
      expect(KEYS).toContain(s.instruction_key);
    });
    r.polyline.forEach((p) => {
      expect(typeof p.latitude).toBe('number');
      expect(typeof p.longitude).toBe('number');
    });
  });
});

describe('fixture içerikleri', () => {
  it('standart rotada merdivenli adım ve dönüşler var', () => {
    const r = stairs as unknown as RouteResponse;
    expect(r.written_steps.some((s) => s.is_steps)).toBe(true);
    expect(r.written_steps[0].instruction_key).toBe('route.step.start');
    expect(r.written_steps.at(-1)?.instruction_key).toBe('route.step.arrive');
    expect(r.written_steps.some((s) => s.instruction_key === 'route.step.turn')).toBe(true);
  });

  it('hareket kısıtlı rotada merdiven yok', () => {
    const r = restricted as unknown as RouteResponse;
    expect(r.profile).toBe('hareket_kisitli');
    expect(r.written_steps.some((s) => s.is_steps)).toBe(false);
    expect(r.summary.total_distance_m).toBeGreaterThan(500);
  });

  it('adsız rotada etiketler null', () => {
    const r = unnamed as unknown as RouteResponse;
    expect(r.written_steps[0].instruction_params.start_label).toBeNull();
    expect(r.written_steps.at(-1)?.instruction_params.destination).toBeNull();
  });

  it('zaten hedefte: SQL yedeği "Hedef noktası"', () => {
    const r = alreadyAt as unknown as RouteResponse;
    expect(r.already_at_destination).toBe(true);
    expect(r.written_steps[0].instruction_params.destination).toBe('Hedef noktası');
  });

  it('yer fixture: EEM/BM ana girişi saha ölçümündeki ad ve erişilebilirlikle', () => {
    const main = places.entrances.find((e) => e.id === 'fixture-entrance-KTU-EEMBM-1');
    expect(main).toMatchObject({
      label: 'EEM/BM Ana Giriş (Zemin Kat)',
      is_main: true,
      is_accessible: false,
    });
  });

  it('yer fixture: tüm girişler fixture binasına bağlı', () => {
    expect(places.buildings.length).toBeGreaterThan(0);
    const ids = new Set(places.buildings.map((b) => b.id));
    places.entrances.forEach((e) => expect(ids.has(e.building_id)).toBe(true));
    expect(places.entrances.some((e) => e.is_accessible)).toBe(true);
    (places.pois as { building_id: string | null }[]).forEach((p) =>
      expect(p.building_id === null || ids.has(p.building_id)).toBe(true),
    );
  });
});
