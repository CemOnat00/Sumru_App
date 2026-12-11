// Tasarım token'ları (Figma, T-21). Kodda renk/boyut doğrudan yazılmaz, buradan alınır.
// Yazı tipi (Atkinson Hyperlegible Next) bu aşamada yüklenmez; sistem yazı tipi + token boyutu.

export const colors = {
  poi: {
    ramp: '#00695c',
    elevator: '#4527a0',
    wc: '#ad1457',
    parking: '#1f4e8c',
  },
  text: {
    primary: '#121a2b',
    secondary: '#4a5468',
    link: '#0b4fa0',
  },
  icon: {
    primary: '#121a2b',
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
    inverse: '#121a2b',
  },
} as const;

export const stroke = { strong: 2 } as const;

export const radius = { md: 8 } as const;

export const size = {
  mapControl: 48,
  control: 52,
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16 } as const;

export const typography = {
  // Etiket/Küçük 15/20 600
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  // Not 14/18 400
  note: { fontSize: 14, lineHeight: 18, fontWeight: '400' },
} as const;

export const minTarget = 48;
