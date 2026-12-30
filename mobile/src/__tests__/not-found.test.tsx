import { fireEvent, render, screen } from '@testing-library/react-native';

import NotFoundScreen from '@/app/+not-found';
import tr from '@/i18n/locales/tr.json';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, back: jest.fn(), canGoBack: () => false }),
  useFocusEffect: jest.fn(),
}));

describe('tanımsız adres ekranı', () => {
  it('Türkçe başlık ve metin; "Haritaya dön" ana ekrana gider', async () => {
    await render(<NotFoundScreen />);

    expect(screen.getByRole('header')).toHaveTextContent(tr.notFound.title);
    expect(screen.getByText(tr.notFound.body)).toBeTruthy();
    const button = screen.getByRole('button', { name: tr.notFound.backToMap });
    expect(button.props.accessibilityHint).toBe(tr.notFound.backToMapHint);
    await fireEvent.press(button);
    expect(mockReplace).toHaveBeenCalledWith('/');
  });
});
