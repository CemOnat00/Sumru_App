import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet, Text, useWindowDimensions } from 'react-native';

import { ANNOUNCE_DELAY_MS } from '@/a11y/announce';

import { AuthFormLayout } from '@/components/auth/AuthFormLayout';
import { AuthTextField } from '@/components/auth/AuthTextField';
import { StatusBanner } from '@/components/StatusBanner';
import { stroke } from '@/theme/tokens';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
  useFocusEffect: jest.fn(),
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 390, height: 844, scale: 3, fontScale: 1 })),
}));
const mockedDimensions = jest.mocked(useWindowDimensions);

describe('StatusBanner (ortak)', () => {
  it('mesaj yokken şerit çizilmez ama kapsayıcı bağlı kalır', async () => {
    await render(<StatusBanner variant="error" message={null} testID="b" />);
    expect(screen.getByTestId('b-region')).toBeTruthy();
    expect(screen.queryByTestId('b')).toBeNull();
  });

  it('hata şeridi alert rolündedir; diğerleri değildir', async () => {
    const { rerender } = await render(<StatusBanner variant="error" message="Olmadı" testID="b" />);
    expect(screen.getByLabelText('Hata: Olmadı').props.accessibilityRole).toBe('alert');

    await rerender(<StatusBanner variant="success" message="Tamam" testID="b" />);
    expect(screen.getByLabelText('Başarılı: Tamam').props.accessibilityRole).toBeUndefined();
  });

  it.each([
    ['warning', 'Uyarı: Mesaj'],
    ['error', 'Hata: Mesaj'],
    ['info', 'Bilgi: Mesaj'],
    ['success', 'Başarılı: Mesaj'],
  ] as const)('ekran okuyucu etiketi türü önekle söyler (%s)', async (variant, label) => {
    await render(<StatusBanner variant={variant} message="Mesaj" />);
    expect(screen.getByLabelText(label)).toBeTruthy();
  });

  it('announceTick verilmezse kendisi duyurmaz; verilirse iOS üzerinde mesajı duyurur', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    try {
      const { rerender } = await render(<StatusBanner variant="info" message="Bilgi metni" />);
      await act(() => new Promise((r) => setTimeout(r, ANNOUNCE_DELAY_MS + 200)));
      expect(announce).not.toHaveBeenCalled();

      await rerender(<StatusBanner variant="info" message="Bilgi metni" announceTick={0} />);
      await waitFor(() => expect(announce).toHaveBeenCalledWith('Bilgi metni'));
      expect(announce).toHaveBeenCalledTimes(1);
    } finally {
      announce.mockRestore();
    }
  });

  it('highlight kenarlığı kalınlaştırır, varsayılan kenarlık değişmez', async () => {
    const borderWidth = () =>
      StyleSheet.flatten(screen.getByTestId('b').props.style).borderWidth as number;
    const { rerender } = await render(<StatusBanner variant="warning" message="M" testID="b" />);
    expect(borderWidth()).toBe(stroke.strong);
    await rerender(<StatusBanner variant="warning" message="M" highlight testID="b" />);
    expect(borderWidth()).toBe(stroke.focus + 1);
  });

  it('mesaj yokken kapsayıcı akış dışındadır (üst düzenin gap boşluğunu almaz)', async () => {
    const { rerender } = await render(<StatusBanner variant="error" message={null} testID="b" />);
    expect(StyleSheet.flatten(screen.getByTestId('b-region').props.style)).toMatchObject({
      position: 'absolute',
      width: 0,
      height: 0,
    });
    await rerender(<StatusBanner variant="error" message="Olmadı" testID="b" />);
    expect(StyleSheet.flatten(screen.getByTestId('b-region').props.style) ?? {}).not.toHaveProperty(
      'position',
    );
  });

  it('isteğe bağlı eylem düğmesini gösterir ve çağırır', async () => {
    const onAction = jest.fn();
    await render(
      <StatusBanner
        variant="warning"
        message="Konum izni kapalı"
        actionLabel="Ayarları aç"
        actionHint="Uygulama ayarlarını açar"
        onAction={onAction}
        actionTestID="banner-action"
      />,
    );
    await fireEvent.press(screen.getByTestId('banner-action'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it.each(['warning', 'info'] as const)('%s türünü çizer', async (variant) => {
    await render(<StatusBanner variant={variant} message="Bilgi" testID="b" />);
    expect(screen.getByTestId('b')).toBeTruthy();
  });
});

describe('AuthTextField', () => {
  it('görünen etiket ekran okuyucudan gizlidir; hata etiketin sonuna eklenir ve ipucu boşalır', async () => {
    const { rerender } = await render(
      <AuthTextField
        label="E-posta"
        icon="mail"
        value=""
        onChangeText={jest.fn()}
        helperText="Yardım"
        testID="f"
      />,
    );
    expect(screen.getByTestId('f').props.accessibilityLabel).toBe('E-posta');
    expect(screen.getByTestId('f').props.accessibilityHint).toBe('Yardım');
    // Ekran okuyucu ağacında yok (RNTL gizli öğeleri varsayılan olarak bulmaz), görsel olarak var.
    expect(screen.queryByText('E-posta')).toBeNull();
    expect(screen.getByText('E-posta', { includeHiddenElements: true })).toBeTruthy();

    await rerender(
      <AuthTextField
        label="E-posta"
        icon="mail"
        value=""
        onChangeText={jest.fn()}
        helperText="Yardım"
        errorText="Geçersiz"
        testID="f"
        errorTestID="f-error"
      />,
    );
    expect(screen.getByTestId('f').props.accessibilityLabel).toBe('E-posta, Geçersiz');
    expect(screen.getByTestId('f').props.accessibilityHint).toBeUndefined();
    expect(screen.getByTestId('f-error')).toBeTruthy();
  });

  it('kutunun tamamı dokunulabilir alandır', async () => {
    await render(
      <AuthTextField label="Şifre" icon="lock" value="" onChangeText={jest.fn()} testID="p" />,
    );
    expect(screen.getByTestId('p-box').props.accessible).toBe(false);
    await fireEvent.press(screen.getByTestId('p-box'));
  });
});

describe('AuthFormLayout', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    Platform.OS = originalOS;
    mockedDimensions.mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  });

  it('normal yazı ölçeğinde alt düğmeler sabit çubuktadır', async () => {
    await render(
      <AuthFormLayout
        title="Giriş"
        headerMode="close"
        onDismiss={jest.fn()}
        footer={<Text>F</Text>}
      >
        <Text>İçerik</Text>
      </AuthFormLayout>,
    );
    expect(screen.getByTestId('auth-footer')).toBeTruthy();
    expect(screen.queryByTestId('auth-footer-inline')).toBeNull();
  });

  it('büyük yazı ölçeğinde alt düğmeler içerikle birlikte kayar', async () => {
    mockedDimensions.mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 2 });
    await render(
      <AuthFormLayout
        title="Giriş"
        headerMode="close"
        onDismiss={jest.fn()}
        footer={<Text>F</Text>}
      >
        <Text>İçerik</Text>
      </AuthFormLayout>,
    );
    expect(screen.getByTestId('auth-footer-inline')).toBeTruthy();
    expect(screen.queryByTestId('auth-footer')).toBeNull();
  });
});
