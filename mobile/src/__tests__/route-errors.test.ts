import { isPermanentRouteError } from '@/route/errors';
import {
  getHerePosition,
  roundCoord,
  setHerePosition,
  clearHerePosition,
} from '@/route/here-position';

describe('kalıcı rota hataları', () => {
  it.each([
    'route.error.out_of_campus',
    'route.error.too_far_from_path',
    'route.error.invalid_profile',
    'route.error.invalid_coordinates',
    'route.error.no_route',
  ])('%s kalıcı: tekrar dene yok', (key) => {
    expect(isPermanentRouteError(key)).toBe(true);
  });

  it.each(['errors.network', 'route.error.generic', 'route.error.notConfigured'])(
    '%s geçici: tekrar dene kalır',
    (key) => {
      expect(isPermanentRouteError(key)).toBe(false);
    },
  );
});

describe('paylaşılan konum', () => {
  it('5 ondalığa yuvarlar, silinebilir', () => {
    expect(roundCoord(40.9950004)).toBe(40.995);
    expect(setHerePosition({ lat: 40.99512345, lng: 39.77212345 })).toEqual({
      lat: 40.99512,
      lng: 39.77212,
    });
    expect(getHerePosition()).toEqual({ lat: 40.99512, lng: 39.77212 });
    clearHerePosition();
    expect(getHerePosition()).toBeNull();
  });
});
