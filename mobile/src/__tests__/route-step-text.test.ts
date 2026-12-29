import i18n from '@/i18n';
import tr from '@/i18n/locales/tr.json';
import { buildStepA11yText, buildStepText, formatRouteDuration } from '@/route/step-text';
import type { RouteStep } from '@/route/types';

const t = i18n.t.bind(i18n);

function step(over: Partial<RouteStep> & { params?: RouteStep['instruction_params'] }): RouteStep {
  const { params, ...rest } = over;
  return {
    step_no: 1,
    turn: 'straight',
    instruction_key: 'route.step.straight',
    instruction_params: params ?? {},
    instruction: 'KULLANILMAZ',
    distance_m: 120,
    highway: 'footway',
    highway_key: 'footway',
    road_name: null,
    is_steps: false,
    location: { latitude: 0, longitude: 0 },
    ...rest,
  };
}

describe('buildStepText', () => {
  it('instruction alanını kullanmaz', () => {
    expect(buildStepText(step({}), t)).not.toContain('KULLANILMAZ');
  });

  it('start: ad, yol türü, yaklaşık mesafe', () => {
    const s = step({
      turn: 'start',
      instruction_key: 'route.step.start',
      params: { start_label: 'Kapı' },
    });
    expect(buildStepText(s, t)).toBe(
      'Kapı yakınından başlayın, yaya yolu boyunca yaklaşık 120 m ilerleyin.',
    );
    expect(buildStepA11yText(s, t)).toBe(
      'Kapı yakınından başlayın, yaya yolu boyunca yaklaşık 120 metre ilerleyin.',
    );
  });

  it('straight: büyük harfle başlar', () => {
    expect(buildStepText(step({}), t)).toBe('Yaya yolu boyunca düz 120 m devam edin.');
  });

  it('turn: tüm dönüş kodları tr.json cümlesiyle', () => {
    const codes = Object.keys(tr.route.turn).filter((c) => c !== 'unknown');
    expect(codes).toHaveLength(7);
    for (const code of codes) {
      const text = buildStepText(
        step({ turn: code as never, instruction_key: 'route.step.turn' }),
        t,
      );
      expect(text.startsWith((tr.route.turn as Record<string, string>)[code])).toBe(true);
      expect(text).toContain('ve yaya yolu boyunca 120 m ilerleyin.');
    }
  });

  it('bilinmeyen dönüş kodu genel ifadeye düşer', () => {
    const text = buildStepText(
      step({ turn: 'zigzag' as never, instruction_key: 'route.step.turn' }),
      t,
    );
    expect(text.startsWith(tr.route.turn.unknown)).toBe(true);
  });

  it('turn kodu step.turn yoksa params.turn içinden', () => {
    const text = buildStepText(
      step({
        turn: 'zigzag' as never,
        instruction_key: 'route.step.turn',
        params: { turn: 'left' },
      }),
      t,
    );
    expect(text.startsWith('Sola dönün')).toBe(true);
  });

  it('13 yol türü + bilinmeyen ve null "yol"', () => {
    const keys = Object.keys(tr.route.highway).filter((k) => k !== 'yol');
    expect(keys).toHaveLength(13); // SQL'deki 11 eşleme + ramp + elevator
    for (const k of keys) {
      const text = buildStepText(step({ highway: k, highway_key: k }), t);
      expect(text.toLowerCase()).toContain((tr.route.highway as Record<string, string>)[k]);
    }
    expect(buildStepText(step({ highway: 'motorway', highway_key: 'motorway' }), t)).toContain(
      'Yol boyunca',
    );
    expect(buildStepText(step({ highway: null, highway_key: null }), t)).toContain('Yol boyunca');
  });

  it('road_name varsa ad kullanılır; ekran okuyucuda parantezsiz', () => {
    const s = step({ road_name: 'Ana Cadde', highway: 'pedestrian', highway_key: 'pedestrian' });
    expect(buildStepText(s, t)).toBe('Ana Cadde (yaya yolu) boyunca düz 120 m devam edin.');
    expect(buildStepA11yText(s, t)).toBe('Ana Cadde, yaya yolu boyunca düz 120 metre devam edin.');
  });

  it('merdiven uyarısı is_steps ile eklenir, varışta eklenmez', () => {
    const s = step({ is_steps: true, highway: 'steps', highway_key: 'steps' });
    expect(buildStepText(s, t)).toMatch(/Uyarı: bu bölüm merdiven içerir\.$/);
    expect(buildStepText(step({ is_steps: false }), t)).not.toContain('merdiven içerir');
    expect(
      buildStepText(
        step({ instruction_key: 'route.step.arrive', turn: 'arrive', is_steps: true }),
        t,
      ),
    ).not.toContain('Uyarı');
  });

  it('1000 m ve üstü kilometre, ekran okuyucuda "kilometre"', () => {
    const s = step({ distance_m: 1250 });
    expect(buildStepText(s, t)).toContain('1,3 km');
    expect(buildStepA11yText(s, t)).toContain('1,3 kilometre');
    expect(buildStepA11yText(s, t)).not.toMatch(/\bkm\b|\d m\b/);
  });

  it('bilinmeyen instruction_key: dönüş + mesafeden genel cümle, çökmez', () => {
    const text = buildStepText(step({ instruction_key: 'route.step.x' as never, turn: 'left' }), t);
    expect(text).toBe('Sola dönün ve yaya yolu boyunca 120 m ilerleyin.');
    expect(buildStepA11yText(step({ instruction_key: 'route.step.x' as never }), t)).toBe(
      'Düz ilerleyin ve yaya yolu boyunca 120 metre ilerleyin.',
    );
  });

  it('bilinmeyen anahtar ve bilinmeyen dönüş: yalnızca yol + mesafe', () => {
    const text = buildStepText(
      step({ instruction_key: 'route.step.x' as never, turn: 'zigzag' as never }),
      t,
    );
    expect(text).toBe('Yaya yolu boyunca 120 m ilerleyin.');
  });

  it('eksik alanlarla (params/highway yok) çökmez', () => {
    const bare = { step_no: 1, turn: 'arrive', instruction_key: 'route.step.start' } as never;
    expect(() => buildStepText(bare, t)).not.toThrow();
    expect(() =>
      buildStepA11yText({ ...(bare as object), instruction_key: 'x' } as never, t),
    ).not.toThrow();
  });

  it('ramp: eğim varsa "Eğim yüzde 6", ad varsa parantezde', () => {
    const base = {
      instruction_key: 'route.step.ramp' as const,
      highway: 'ramp',
      highway_key: 'ramp',
    };
    expect(buildStepText(step({ ...base, distance_m: 18 }), t)).toBe(
      'Erişilebilir rampadan 18 m ilerleyin.',
    );
    expect(buildStepA11yText(step({ ...base, distance_m: 18, slope_pct: 6 }), t)).toBe(
      'Erişilebilir rampadan 18 metre ilerleyin. Eğim yüzde 6.',
    );
    expect(
      buildStepText(
        step({ ...base, distance_m: 18, road_name: 'Yan rampa', params: { slope_pct: 5 } }),
        t,
      ),
    ).toBe('Erişilebilir rampadan (Yan rampa) 18 m ilerleyin. Eğim yüzde 5.');
  });

  it('elevator: ad varsa parantezde', () => {
    const base = { instruction_key: 'route.step.elevator' as const };
    expect(buildStepText(step(base), t)).toBe('Asansörü kullanın.');
    expect(buildStepText(step({ ...base, road_name: 'Dış asansör' }), t)).toBe(
      'Asansörü kullanın (Dış asansör).',
    );
  });
});

describe('null / boş etiket yedekleri', () => {
  const start = (label: string | null | undefined) =>
    step({ turn: 'start', instruction_key: 'route.step.start', params: { start_label: label } });
  const arrive = (d: string | null | undefined) =>
    step({ turn: 'arrive', instruction_key: 'route.step.arrive', params: { destination: d } });
  const already = (d: string | null | undefined) =>
    step({
      turn: 'arrive',
      instruction_key: 'route.step.already_at_destination',
      params: { destination: d },
    });

  it('ramp: ondalık eğim virgülle okunur', () => {
    const s = step({ instruction_key: 'route.step.ramp', distance_m: 18, slope_pct: 39.2 });
    expect(buildStepA11yText(s, t)).toContain('Eğim yüzde 39,2.');
  });

  it.each([null, undefined, '', '   '])('start_label %p -> "Başlangıç noktası"', (v) => {
    expect(buildStepText(start(v), t)).toMatch(/^Başlangıç noktası yakınından/);
  });

  it.each([null, undefined, ''])('arrive.destination %p -> "Hedef noktası"', (v) => {
    expect(buildStepText(arrive(v), t)).toBe('Hedefe ulaştınız: Hedef noktası.');
  });

  it('arrive adı varsa kullanılır', () => {
    expect(buildStepText(arrive('Bina A'), t)).toBe('Hedefe ulaştınız: Bina A.');
  });

  it('already_at_destination: gelen ad gösterilir', () => {
    expect(buildStepText(already('Bina A'), t)).toBe('Zaten hedef noktasındasınız: Bina A.');
  });

  it('already_at_destination: SQL yedeği "Hedef noktası" i18n yedeğine düşer', () => {
    expect(tr.route.label.destination).toBe('Hedef noktası');
    const text = buildStepText(already('Hedef noktası'), t);
    expect(text).toBe(`Zaten hedef noktasındasınız: ${tr.route.label.destination}.`);
    expect(buildStepText(already(null), t)).toBe(text);
    expect(buildStepA11yText(already(' Hedef noktası '), t)).toBe(text);
  });
});

describe('formatRouteDuration', () => {
  it.each([
    [0, '1 dakikadan kısa'],
    [0.4, '1 dakikadan kısa'],
    [3.6, 'yaklaşık 4 dakika'],
    [10.3, 'yaklaşık 10 dakika'],
    [60, 'yaklaşık 1 saat'],
    [75, 'yaklaşık 1 saat 15 dakika'],
  ])('%p dk -> %s', (m, expected) => {
    expect(formatRouteDuration(m, t)).toBe(expected);
  });
});

describe('varış adımı: giriş bilgisi', () => {
  const arrive = (params: RouteStep['instruction_params'], over: Partial<RouteStep> = {}) =>
    step({
      turn: 'straight',
      instruction_key: 'route.step.arrive',
      distance_m: 0,
      params: { destination: 'Bilgisayar Mühendisliği', ...params },
      ...over,
    });

  it('alanlar yoksa bugünkü metin aynen kalır', () => {
    expect(buildStepText(arrive({}), t)).toBe('Hedefe ulaştınız: Bilgisayar Mühendisliği.');
  });

  it('giriş adı ve erişilebilirliği cümleye girer', () => {
    const s = arrive({
      entrance_label: 'Ana ve Erişilebilir Giriş',
      entrance_is_accessible: true,
    });
    expect(buildStepText(s, t)).toBe(
      'Hedefe ulaştınız: Bilgisayar Mühendisliği, Ana ve Erişilebilir Giriş (erişilebilir giriş).',
    );
    expect(
      buildStepText(arrive({ entrance_label: 'Yan Giriş', entrance_is_accessible: false }), t),
    ).toContain('(erişilebilir olmayan giriş)');
  });

  it('erişilebilirlik bilinmiyorsa (null) yalnızca giriş adı', () => {
    expect(
      buildStepText(arrive({ entrance_label: 'Yan Giriş', entrance_is_accessible: null }), t),
    ).toBe('Hedefe ulaştınız: Bilgisayar Mühendisliği, Yan Giriş.');
  });

  it('accessibility_feature (rampa, asansör) eklenir; ekran okuyucu metni de aynı', () => {
    const ramp = arrive({}, { accessibility_feature: 'ramp' });
    expect(buildStepText(ramp, t)).toBe(
      'Hedefe ulaştınız: Bilgisayar Mühendisliği. Girişe rampayla ulaşılır.',
    );
    expect(buildStepA11yText(arrive({ accessibility_feature: 'elevator' }), t)).toContain(
      'Girişe asansörle ulaşılır.',
    );
  });
});
