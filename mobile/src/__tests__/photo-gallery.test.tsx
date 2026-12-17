import { fireEvent, render, screen } from '@testing-library/react-native';

import { PointPhotoGallery } from '@/components/PointPhotoGallery';
import tr from '@/i18n/locales/tr.json';

const photo = (id: string, p: string) => ({
  id,
  storage_path: p,
  created_at: '2026-12-01T00:00:00Z',
});
const prev = process.env.EXPO_PUBLIC_DATA_SOURCE;
beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
});
afterEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = prev;
});

describe('PointPhotoGallery', () => {
  it('0 fotoğraf: boş kutu', async () => {
    await render(<PointPhotoGallery photos={[]} />);
    expect(screen.getByText(tr.points.detail.noPhotos)).toBeTruthy();
  });

  it('1 fotoğraf: "Fotoğraf 1 / 1" etiketi ve sayaç, kaydırma ipucu yok', async () => {
    await render(<PointPhotoGallery photos={[photo('a', 'fixture/photo-1.png')]} />);
    expect(screen.getByLabelText('Fotoğraf 1 / 1')).toBeTruthy();
    expect(
      screen.getByTestId('photo-counter-1', { includeHiddenElements: true }),
    ).toHaveTextContent('Fotoğraf 1 / 1');
    expect(screen.queryByText(/kaydırarak/)).toBeNull();
  });

  it('3 fotoğraf: üç görsel, her sayaçta kaydırma ipucu', async () => {
    const photos = ['a', 'b', 'c'].map((i) => photo(i, 'fixture/photo-1.png'));
    await render(<PointPhotoGallery photos={photos} />);
    expect(screen.getAllByRole('image')).toHaveLength(3);
    expect(screen.getByLabelText('Fotoğraf 3 / 3')).toBeTruthy();
    expect(
      screen.getByTestId('photo-counter-2', { includeHiddenElements: true }),
    ).toHaveTextContent(/2 \/ 3 · kaydırarak/);
  });

  it('URL üretilemeyen yol: "Fotoğraf yüklenemedi" yer tutucusu', async () => {
    await render(<PointPhotoGallery photos={[photo('a', 'u/p/1.jpg')]} />);
    expect(screen.getByTestId('photo-error-1')).toHaveTextContent(tr.points.detail.photoError);
    expect(screen.getByLabelText('Fotoğraf 1 / 1, yüklenemedi')).toBeTruthy();
  });

  it('görsel yüklenirken hata verirse yer tutucuya döner', async () => {
    await render(<PointPhotoGallery photos={[photo('a', 'fixture/photo-1.png')]} />);
    await fireEvent(screen.getByTestId('photo-1'), 'error');
    expect(screen.getByTestId('photo-error-1')).toBeTruthy();
    expect(screen.queryByTestId('photo-1')).toBeNull();
  });
});
