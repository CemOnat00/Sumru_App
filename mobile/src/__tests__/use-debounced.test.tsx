import { act, renderHook } from '@testing-library/react-native';

import { useDebounced } from '@/points/hooks';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('useDebounced', () => {
  it('hızlı ardışık değişimde yalnızca son değeri, sürenin sonunda verir', async () => {
    const { result, rerender } = await renderHook(({ v }: { v: string }) => useDebounced(v, 300), {
      initialProps: { v: 'a' },
    });

    await rerender({ v: 'b' });
    await act(async () => void jest.advanceTimersByTime(200));
    await rerender({ v: 'c' });
    await act(async () => void jest.advanceTimersByTime(299));
    expect(result.current).toBe('a'); // süre her değişimde yeniden başlar

    await act(async () => void jest.advanceTimersByTime(2));
    expect(result.current).toBe('c');
  });

  it('değer ilk haline dönerse bekleyen güncellemeyi iptal eder', async () => {
    const { result, rerender } = await renderHook(({ v }: { v: string }) => useDebounced(v, 300), {
      initialProps: { v: 'a' },
    });

    await rerender({ v: 'b' });
    await rerender({ v: 'a' });
    await act(async () => void jest.advanceTimersByTime(1000));

    expect(result.current).toBe('a');
  });

  it('unmount olunca bekleyen zamanlayıcı temizlenir, değer güncellenmez', async () => {
    const { result, rerender, unmount } = await renderHook(
      ({ v }: { v: string }) => useDebounced(v, 300),
      { initialProps: { v: 'a' } },
    );

    await rerender({ v: 'b' });
    const clear = jest.spyOn(globalThis, 'clearTimeout');
    await unmount();

    expect(clear).toHaveBeenCalled();
    await act(async () => void jest.advanceTimersByTime(1000));
    expect(result.current).toBe('a');
    clear.mockRestore();
  });
});
