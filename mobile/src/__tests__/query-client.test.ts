import { shouldRetry } from '@/lib/query-client';
import { PointsApiError } from '@/points/errors';

describe('shouldRetry', () => {
  it('ağ hatasında yalnızca 1 kez yeniden dener', () => {
    const net = new PointsApiError('errors.network');
    expect(shouldRetry(0, net)).toBe(true);
    expect(shouldRetry(1, net)).toBe(false);
    expect(shouldRetry(2, net)).toBe(false);
  });

  it('ham ağ hatasını (fetch iletisi) da ağ sayar', () => {
    expect(shouldRetry(0, new TypeError('Network request failed'))).toBe(true);
  });

  it.each([
    ['42501', 'errors.unauthorized'],
    ['23514', 'errors.invalidValue'],
    ['23505', 'errors.alreadyVoted'],
    ['notConfigured', 'errors.notConfigured'],
    ['bilinmeyen', 'errors.unknown'],
  ])('%s hatasında yeniden denemez', (_name, key) => {
    expect(shouldRetry(0, new PointsApiError(key))).toBe(false);
  });

  it('Postgres kodlu ham hatada yeniden denemez', () => {
    expect(shouldRetry(0, { code: '42501', message: 'denied' })).toBe(false);
    expect(shouldRetry(0, { code: '23514', message: 'check' })).toBe(false);
    expect(shouldRetry(0, { code: '23505', message: 'dup' })).toBe(false);
  });
});
