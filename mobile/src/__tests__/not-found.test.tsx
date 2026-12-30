import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import NotFoundScreen from '@/app/+not-found';
import tr from '@/i18n/locales/tr.json';

// Gerçek expo-router: bozuk bir derin bağlantıyla soğuk açılış (yığında ana ekran yok).
describe('tanımsız adres ekranı', () => {
  it('Türkçe başlık ve metin; "Haritaya dön" yığında tek ana ekran bırakır', async () => {
    const app = await renderRouter(
      { index: () => <Text>ana ekran</Text>, '+not-found': NotFoundScreen },
      { initialUrl: '/yok' },
    );

    expect(screen.getByRole('header')).toHaveTextContent(tr.notFound.title);
    expect(screen.getByText(tr.notFound.body)).toBeTruthy();
    const button = screen.getByRole('button', { name: tr.notFound.backToMap });
    expect(button.props.accessibilityHint).toBe(tr.notFound.backToMapHint);
    await fireEvent.press(button);

    expect(app.getPathname()).toBe('/');
    expect(screen.getByText('ana ekran')).toBeTruthy();
    expect(screen.queryByText(tr.notFound.body)).toBeNull();
  });
});
