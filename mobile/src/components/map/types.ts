import type { ReactNode, Ref } from 'react';

// Harita sarmalayıcısının genel arayüzü. react-native-maps tiplerini dışarı sızdırmaz;
// altlık (ör. MapLibre) değişirse yalnızca SumruMap.tsx değişir.

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface MapRegion extends MapCoordinate {
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface MapEdgePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Nokta türü; değerler API sözleşmesindeki nokta türleriyle aynıdır. */
export type MapMarkerKind =
  'ramp' | 'elevator' | 'accessible_wc' | 'accessible_parking' | 'entrance';

/** Reddedilen noktalar haritaya verilmez. */
export type MapMarkerStatus = 'approved' | 'pending';

export interface MapMarkerData {
  id: string;
  coordinate: MapCoordinate;
  /** Nokta adı (ör. açıklama); ekran okuyucu etiketine girer. */
  title?: string;
  description?: string;
  /** Verilirse işaretçi türe özgü şekil + ikon + tür adı ile çizilir; verilmezse varsayılan iğne. */
  kind?: MapMarkerKind;
  /** `pending` ise kesikli kenarlık ve "Onay bekliyor" yazısı eklenir. Varsayılan: approved. */
  status?: MapMarkerStatus;
  /** Ekran okuyucu etiketi (çeviri dosyasından gelmeli); verilmezse tür+title, o da yoksa title. */
  accessibilityLabel?: string;
}

/** Haritayı kodla yönetmek için (düğmeler); react-native-maps tipleri dışarı sızmaz. */
export interface SumruMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  /**
   * Yakınlaştırmayı koruyarak haritayı koordinata kaydırır. `maxDelta` verilirse daha geniş
   * görünüm bu değere indirilir. Harita hazır olmadan çağrılırsa hedef bekler, hazır olunca uygulanır.
   */
  animateTo: (coordinate: MapCoordinate, options?: { maxDelta?: number }) => void;
  /**
   * Haritayı animasyonsuz olarak koordinatların hepsine sığdırır; görünür alan `minDelta`dan
   * (derece) dar olmaz. Harita hazır olmadan çağrılırsa bekler. Harita boyutu değişince yeni
   * boyutla yeniden uygulanır; araya giren parmak hareketi, animateTo veya yakınlaştırma iptal eder.
   */
  fitTo: (coordinates: readonly MapCoordinate[], options: { minDelta: number }) => void;
}

/** Rota çizgisi: çizgi + başlangıç/bitiş işaretçileri; harita çizgiye otomatik sığar. */
export interface MapRouteLine {
  coordinates: readonly MapCoordinate[];
  /** Başlangıç işaretçisinin ekran okuyucu etiketi (çeviri dosyasından). */
  startLabel: string;
  /** Bitiş işaretçisinin ekran okuyucu etiketi (çeviri dosyasından). */
  endLabel: string;
}

export interface SumruMapProps {
  /**
   * Haritanın açıklaması (çeviri dosyasından gelmeli). Haritadan önce gelen, görünür içeriği
   * olmayan bir `accessible` öğede yalnızca ekran okuyucuya verilir; MapView'a verilmez,
   * işaretçiler erişilebilir kalır.
   */
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** Başlangıç bölgesi; verilmezse src/config/default-region.ts kullanılır. */
  initialRegion?: MapRegion;
  /** Rota çizgisi koordinatları (en az 2 nokta ise çizilir). */
  polyline?: readonly MapCoordinate[];
  /**
   * Rota: kalın çizgi (beyaz kenarlıklı, yalnızca renge dayanmaz), başlangıçta daire, bitişte kare
   * işaretçi. Değişince harita çizgiye sığdırılır.
   */
  routeLine?: MapRouteLine;
  markers?: readonly MapMarkerData[];
  /**
   * Harita denetimlerinin (ör. konum düğmesi) kaplanmaması için kenar dolgusu (pt). Üstte duran
   * kartların yüksekliği buradan verilir; verilmeyen kenar 0 kabul edilir.
   */
  mapPadding?: Partial<MapEdgePadding>;
  /** Yalnızca konum izni verilmişse true yapılmalıdır. */
  showsUserLocation?: boolean;
  /**
   * Harita hazır olunca (gerçek görünür sınırlar) ve kullanıcı haritayı kaydırmayı/yakınlaştırmayı
   * bitirdiğinde çağrılır.
   */
  onRegionChange?: (region: MapRegion) => void;
  /** Kullanıcı haritayı parmakla kaydırdığında/yakınlaştırdığında (hareket bitince). */
  onUserGesture?: () => void;
  /** Kullanıcı parmakla harita hareketine başladığında (hareket sürerken). */
  onUserGestureStart?: () => void;
  /**
   * Harita ekranın alt kenarına değiyor mu; değiyorsa alt denetimler ve atıf güvenli alan payı
   * alır. Varsayılan: true.
   */
  atScreenBottom?: boolean;
  /**
   * Bu id'li işaretçi diğerlerinin üstünde, koyu dış çerçeveyle çizilir; ekran okuyucu
   * etiketine "seçili nokta" eklenir.
   */
  focusedMarkerId?: string;
  /** Bir işaretçiye dokunulduğunda (veya ekran okuyucuyla etkinleştirildiğinde) id ile çağrılır. */
  onMarkerPress?: (id: string) => void;
  /** Haritanın sağ altında, atıfın üstünde dizilen denetimler (ör. MapControls). */
  children?: ReactNode;
  /** Denetimler yan yana diziliyse true: sığdırma sağda düğme sırası kadar, altta yalnızca atıf için yer bırakır. */
  controlsInRow?: boolean;
  ref?: Ref<SumruMapHandle>;
  testID?: string;
}
