// Tasarım token'ları (Figma, T-21). Kodda renk/boyut doğrudan yazılmaz, buradan alınır.
// Yazı tipi (Atkinson Hyperlegible Next) bu aşamada yüklenmez; sistem yazı tipi + token boyutu.

export const colors = {
  poi: {
    ramp: '#00695c',
    elevator: '#4527a0',
    wc: '#ad1457',
    parking: '#1f4e8c',
    // Beyaz ikonla 8,9:1; tasarımda yok, giriş işaretiyle eklendi.
    entrance: '#5d4037',
  },
  text: {
    primary: '#121a2b',
    secondary: '#4a5468',
    link: '#0b4fa0',
    onAction: '#ffffff',
  },
  action: {
    primary: '#0b4fa0',
    primaryPressed: '#083b7a',
    disabled: '#5c667a',
  },
  status: {
    errorBg: '#fdf2f2',
    errorBorder: '#b91c1c',
    errorText: '#991b1b',
    successBg: '#eef8f2',
    successBorder: '#1b6e42',
    successText: '#14532d',
    // Uyarı / bilgi şeritleri (ortak StatusBanner). Kontrast: kenar/ikon zemine karşı 5.96:1 ve
    // 7.18:1 (1.4.11 için 3:1 üstü), metin text.primary ile 15:1 üstü.
    warningBg: '#fff8e1',
    warningBorder: '#8a5300',
    warningText: '#6b4100',
    infoBg: '#eef4fb',
    infoBorder: '#0b4fa0',
    infoText: '#0b3d7a',
  },
  icon: {
    primary: '#121a2b',
    secondary: '#4a5468',
    onAction: '#ffffff',
  },
  border: {
    onMap: '#ffffff',
    strong: '#121a2b',
    default: '#7a8499',
    subtle: '#d5d9e0',
  },
  bg: {
    surface: '#ffffff',
    subtle: '#f5f7fa',
    inverse: '#121a2b',
    selected: '#e3ecf9',
    muted: '#f3f4f8',
    // Harita üstünde durum çubuğu (saat/pil) arkası; yarı saydam beyaz.
    statusScrim: 'rgba(255, 255, 255, 0.8)',
  },
} as const;

export const stroke = { default: 1, strong: 2, focus: 3 } as const;

export const radius = { sm: 3, md: 8, lg: 16 } as const;

export const size = {
  mapControl: 48,
  control: 52,
  minAction: 44,
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 48 } as const;

export const typography = {
  // Başlık/XL 28/34 700
  headingXl: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  // Başlık/M 20/26 600
  headingM: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  // Gövde/L 17/24 400
  bodyL: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  // Gövde/L vurgulu 17/24 600
  bodyLStrong: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  // Gövde/M 15/20 400
  bodyM: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  // Etiket/Düğme 17/22 600
  button: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  // Etiket/Küçük 15/20 600
  // Başlık 22/28 700
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  // Gövde 16/22 400
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  // Harita işaretçisi etiketi 12/16 600
  mapLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  // Not 14/18 400
  note: { fontSize: 14, lineHeight: 18, fontWeight: '400' },
} as const;

export const minTarget = 48;
