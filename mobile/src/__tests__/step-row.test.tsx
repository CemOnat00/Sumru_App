import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { StepRow } from '@/components/route/StepRow';
import stairs from '@/route/fixtures/route-standard-stairs.json';
import type { RouteStep } from '@/route/types';

const step = stairs.written_steps[0] as unknown as RouteStep;

describe('StepRow', () => {
  it('mesafe yalnızca cümlenin içinde (çift yazılmaz)', async () => {
    await render(<StepRow step={step} index={1} total={7} testID="row" />);
    const matches = screen.getAllByText(/\d+ m\b/);
    expect(matches).toHaveLength(1);
  });

  it('etiket "Adım n, toplam m: ..." biçiminde', async () => {
    await render(<StepRow step={step} index={2} total={7} testID="row" />);
    expect(screen.getByTestId('row').props.accessibilityLabel).toMatch(/^Adım 2, toplam 7: /);
  });

  it('numara rozeti: en az 32, sabit genişlik yok, iki haneli numara 1,5 ölçekle sınırlı', async () => {
    await render(<StepRow step={step} index={12} total={14} />);
    const number = screen.getByText('12');
    expect(number.props.maxFontSizeMultiplier).toBe(1.5);
    const badge = screen.getByText('12').parent;
    const style = StyleSheet.flatten(badge?.props.style);
    expect(style).toMatchObject({ minWidth: 32, minHeight: 32 });
    expect(style.width).toBeUndefined();
    expect(style.paddingHorizontal).toBeGreaterThan(0);
  });
});
