import { render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';

import { LiveStatus } from '@/components/route/LiveStatus';
import { StateMessage } from '@/components/StateMessage';

describe('StateMessage (K1)', () => {
  it('Android: canlı bölge metnin kendisinde; kapsayıcı View etiketlenmez', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(
      <StateMessage text="Yükleniyor" busy testID="m">
        <Text>çocuk</Text>
      </StateMessage>,
    );

    const text = screen.getByText('Yükleniyor');
    expect(text.props.accessibilityLiveRegion).toBe('polite');
    const box = screen.getByTestId('m');
    expect(box.props.accessibilityLabel).toBeUndefined();
    expect(screen.getByText('çocuk')).toBeTruthy();
  });

  it('flush: dış boşluk yok; varsayılan 16', async () => {
    await render(<StateMessage text="Mesaj" testID="m" />);
    expect(StyleSheet.flatten(screen.getByTestId('m').props.style).margin).toBe(16);
    await screen.unmount();
    await render(<StateMessage text="Mesaj" flush testID="m" />);
    expect(StyleSheet.flatten(screen.getByTestId('m').props.style).margin).toBe(0);
  });

  it('iOS: canlı bölge yok', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<StateMessage text="Mesaj" />);
    expect(screen.getByText('Mesaj').props.accessibilityLiveRegion).toBeUndefined();
  });
});

describe('LiveStatus', () => {
  it('metin boşken etiket verilmez; içerik değişince aynı Text güncellenir', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const { rerender } = await render(<LiveStatus text="" testID="s" />);
    expect(screen.getByTestId('s').props.accessibilityLabel).toBeUndefined();

    await rerender(<LiveStatus text="Görünür" label="Okunan" testID="s" />);
    const node = screen.getByTestId('s');
    expect(node.props.accessibilityLabel).toBe('Okunan');
    expect(node.props.accessibilityLiveRegion).toBe('polite');
  });
});
