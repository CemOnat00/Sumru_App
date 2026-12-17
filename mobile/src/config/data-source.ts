// Veri kaynağı: 'fixture' (varsayılan, örnek veri) | 'live' (Supabase). Canlıya geçiş Cem kararıyla.
export type DataSource = 'fixture' | 'live';

export function getDataSource(): DataSource {
  return process.env.EXPO_PUBLIC_DATA_SOURCE === 'live' ? 'live' : 'fixture';
}

export function isFixtureSource(): boolean {
  return getDataSource() === 'fixture';
}
