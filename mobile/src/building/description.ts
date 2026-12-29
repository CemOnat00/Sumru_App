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
// Harf sınıfı açık yazılır (ı/I/i): cihaz diline göre büyük-küçük harf çevirisine dayanılmaz.
const WARNING = /^uyar[ıiI]\s*:/i;

// Saha açıklamasındaki ifade (veri, ekran metni değil). Kuş uçuşu mesafe duvar ve kat yüzünden
// yanıltır. Harf sınıfları açık: cihaz dili kullanılmaz. "… giriş değil / : Hayır" ve "girişten"
// gibi devamlar eşleşmez.
const NEAREST_TO_ELEVATOR =
  /[Aa][Ss][Aa][Nn][Ss][öÖ][Rr][Ee]\s+[Ee][Nn]\s+[Yy][Aa][Kk][ıI][Nn]\s+[Gg][İi][Rr][İi][Şş](?![A-Za-zÇĞİÖŞÜçğıöşü])(?![^\S\r\n]*[:,]?[^\S\r\n]*(?:[Dd][Ee][ĞğGg][İi][Ll]|[Hh][Aa][Yy][ıI][Rr]))/;

export function isNearestToElevator(description: string | null | undefined): boolean {
  return NEAREST_TO_ELEVATOR.test(description ?? '');
}

function parseLine(line: string): DescriptionLine {
  if (WARNING.test(line)) return { type: 'warning', text: line };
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
  // Tek satır bölünmez; "Uyarı:" ile başlıyorsa bütün olarak uyarı görünümü alır.
  if (lines.length === 1 && !WARNING.test(lines[0])) return { kind: 'paragraph', text: lines[0] };
  return { kind: 'lines', lines: lines.map(parseLine) };
}
