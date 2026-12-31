import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { PointPhotoGallery } from '@/components/PointPhotoGallery';
import tr from '@/i18n/locales/tr.json';

const photo = (id: string, p: string) => ({
  id,
  storage_path: p,
  created_at: '2026-12-01T00:00:00Z',
});
beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
});

describe('PointPhotoGallery', () => {
  it('0 fotoğraf: kutu değil kısa satır', async () => {
    await render(<PointPhotoGallery photos={[]} />);
    expect(screen.getByText(tr.points.detail.noPhotos)).toBeTruthy();
    const style = StyleSheet.flatten(screen.getByTestId('photos-empty').props.style);
    expect(style.aspectRatio).toBeUndefined();
    expect(style.minHeight).toBeUndefined();
  });

  it('1 fotoğraf: "Fotoğraf 1 / 1" etiketi ve sayaç, gezinme düğmesi yok', async () => {
    await render(<PointPhotoGallery photos={[photo('a', 'fixture/photo-1.png')]} />);
    expect(screen.getByLabelText('Fotoğraf 1 / 1')).toBeTruthy();
    expect(screen.getByTestId('photo-counter')).toHaveTextContent('Fotoğraf 1 / 1');
    expect(screen.queryByTestId('photo-next')).toBeNull();
  });

  it('3 fotoğraf: önceki/sonraki düğmeleri sayacı günceller, uçlarda devre dışı', async () => {
    const photos = ['a', 'b', 'c'].map((i) => photo(i, 'fixture/photo-1.png'));
    await render(<PointPhotoGallery photos={photos} />);
    expect(screen.getAllByRole('image')).toHaveLength(3);
    expect(screen.getByTestId('photo-counter')).toHaveTextContent('Fotoğraf 1 / 3');
    expect(screen.getByRole('button', { name: tr.points.detail.photoPrev })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: tr.points.detail.photoNext }));
    expect(screen.getByTestId('photo-counter')).toHaveTextContent('Fotoğraf 2 / 3');
    await fireEvent.press(screen.getByRole('button', { name: tr.points.detail.photoNext }));
    expect(screen.getByTestId('photo-counter')).toHaveTextContent('Fotoğraf 3 / 3');
    expect(screen.getByRole('button', { name: tr.points.detail.photoNext })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: tr.points.detail.photoPrev }));
    expect(screen.getByTestId('photo-counter')).toHaveTextContent('Fotoğraf 2 / 3');
  });

  it('kaydırma bitince sayaç güncellenir', async () => {
    const photos = ['a', 'b', 'c'].map((i) => photo(i, 'fixture/photo-1.png'));
    await render(<PointPhotoGallery photos={photos} />);
    await fireEvent(screen.getByTestId('photo-scroll'), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 100000 } },
    });
    expect(screen.getByTestId('photo-counter')).toHaveTextContent('Fotoğraf 3 / 3');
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
