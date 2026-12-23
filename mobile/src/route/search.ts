// Türkçe duyarlı, aksan ve büyük/küçük harf farkı gözetmeyen arama ("muhendis" -> "Mühendisliği").
export function normalizeSearch(s: string): string {
  return s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export interface MatchParts {
  before: string;
  match: string;
  after: string;
}

// Eşleşen kısmı üçe böler (kalın göstermek için). Eşleşme yoksa ya da normalleştirme uzunluğu
// değiştirdiyse (indeksler kayar) null: satır yine eşleşmiş sayılabilir ama vurgu yapılmaz.
export function splitMatch(text: string, query: string): MatchParts | null {
  const q = normalizeSearch(query.trim());
  if (!q) return null;
  const n = normalizeSearch(text);
  if (n.length !== text.length) return null;
  const i = n.indexOf(q);
  if (i < 0) return null;
  return {
    before: text.slice(0, i),
    match: text.slice(i, i + q.length),
    after: text.slice(i + q.length),
  };
}

export function matchesQuery(text: string, query: string): boolean {
  const q = normalizeSearch(query.trim());
  return !q || normalizeSearch(text).includes(q);
}
