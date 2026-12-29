// Giriş ve nokta açıklaması ayrıştırıcısı. Güvenlik bilgisidir: hiçbir parça atılmaz.
// İki veya daha çok dolu satır "Etiket: değer" biçimindedir; tek satır bölünmeden gösterilir.

export type DescriptionLine =
  | { type: 'row'; label: string; value: string }
  | { type: 'warning'; text: string }
  | { type: 'text'; text: string };

export type ParsedDescription =
  | { kind: 'empty' }
  | { kind: 'paragraph'; text: string }
  | { kind: 'lines'; lines: DescriptionLine[] };

// İki noktadan sonra boşluk şart: "08:00" gibi değerler etiket sayılmaz.
const ROW = /^([^:]+):\s+(.+)$/;
// Veri biçimindeki etiket (ekran metni değil): bu etiketli satır uyarı olarak gösterilir.
const WARNING = /^uyarı\s*:/;

function parseLine(line: string): DescriptionLine {
  if (WARNING.test(line.toLocaleLowerCase('tr-TR'))) return { type: 'warning', text: line };
  const match = ROW.exec(line);
  return match
    ? { type: 'row', label: match[1].trim(), value: match[2] }
    : { type: 'text', text: line };
}

export function parseDescription(description: string | null | undefined): ParsedDescription {
  const lines = (description ?? '')
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { kind: 'empty' };
  if (lines.length === 1) return { kind: 'paragraph', text: lines[0] };
  return { kind: 'lines', lines: lines.map(parseLine) };
}
