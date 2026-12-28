// Eklenme tarihi: dile göre uzun biçim ("12 Kasım 2026"). Geçersiz tarihte null (satır gizlenir).
export function formatCreatedDate(iso: string, language: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(date);
  } catch {
    return null;
  }
}
