# Kat planları

Bina içi yönlendirme 1. dönem prototipinde yok. Buradaki planlar belge olarak durur; veritabanına
yüklenmez, uygulamada gösterilmez. İkinci dönemdeki bina içi taslağı (`indoor_draft`, bkz.
`../er_diagram.png`) için kaynaktır.

## EEM/BM (KTU-EEMBM) zemin kat

![EEM/BM zemin kat planı](eem-bm-zemin-kat.jpg)

Oda ve kapı adları çizimden alındı; binadaki duvar planı (23 Aralık 2026 fotoğrafı) ve Aralık 2026
saha ölçümüyle karşılaştırıldı. Merdiven yönleri ve engelli platformları duvar planına göre düzeltildi. Konumlar görseldeki pikseldir (sol üst köşe 0,0; görsel 1044 x 1600).

### Dış kapılar

| Çizimde | Konum (px) | `entrances.csv` etiketi | Not |
|---|---|---|---|
| Üst uçtaki kapı | 400, 182 | EEM/BM Kuzeybatı Girişi (Zemin Kat) | Engelli WC'nin yanında. Asansöre basamaksız ulaşılıyor |
| Sağdaki kapı, sarı kılavuz yolun başı | 690, 632 | EEM/BM Ana Giriş (Zemin Kat) | Hol ile asansör arasında merdiven var |
| Alt uçta sağdaki "Kapı" | 453, 1541 | EEM/BM Güneydoğu Girişi (D Kapısı Tarafı) | Dışındaki 6 basamak çizimde sağda görünüyor |

Alt uçtaki öteki "Kapı" (391, 1528) camlı bölmeyle koridor arasındaki iç kapıdır.
Yan (-1. kat), batı (1. kat) ve ikincil giriş başka katlarda olduğu için bu planda yok.

Ölçek üç dış kapının koordinatından hesaplandı: 1 piksel yaklaşık 9,4 cm, planın yukarısı pusulada
yaklaşık 328° (kuzeybatı). Üç kapıdaki en büyük sapma 2,2 m; kesin ölçüm yerine kullanılmamalı.

### İç kapılar

| Çizimdeki etiket | Konum (px) | Açıklama |
|---|---|---|
| Erkekwc | 289, 213 | Erkek WC |
| Engelliwc | 308, 213 | Engelli WC, kapı 103,5 cm; ziyarette kilitliydi |
| Kadın | 335, 201 | Kadın WC |
| Derslik4giriş | ~322, 246 | Çizimde nokta yok, konum yaklaşık |
| Derslik3giriş | ~324, 340 | Çizimde nokta yok, konum yaklaşık |
| Derslik2giriş | ~454, 201 ve 454, 391 | İki kapı; üsttekinde nokta yok |
| Derslik1giriş | 455, 423 ve ~463, 616 | İki kapı; alttakinde nokta yok |
| Anfigiriş | 246, 468 ve 248, 579 | Halis Duman Amfisi, iki kapı |
| ? | 277, 571 | Duvar planına göre depo |
| İeee kulübü giriş | 312, 682 | Öğrenci kulübü |
| Depo | 302, 843 | |
| Cec giriş | 299, 896 | Öğrenci kulübü |
| 2giriş | 283, 926 | Duvar planına göre tekniker odası |
| Arşivgiriş | 301, 937 | |
| Depo | 442, 864 | |
| Sec | 458, 902 | Kulüp odası (sekreterlik değil) |
| X | 446, 1002 | **Ne olduğu bilinmiyor.** Duvar planında öğretim üyesi odalarının kapısı |
| Mutfak | 312, 1494 | Bugün mutfak; duvar planında hâlâ depo görünüyor |

Laboratuvar, öğretim üyesi ve bilgi işlem kapıları çizimde işaretli değil; duvar planında var. Üst
uçtaki üç WC kapısı etiketli; alt koridordaki iki WC'nin ayrı kapı etiketi yok. "1" numaralı oda duvar planına göre öğretim üyesi odasıdır. "Bilgi işlem"
odaları duvar planında Yazılım Birimi, Sistem, Yazı İşleri, Daire Başkanı ve Şube Müdürü olarak geçer.

### Erişilebilirlik

- Asansör: 319, 737. Zemin ve 1. kat; kapı 89 cm.
- Kuzeybatı girişinden derslikler, amfi, engelli WC ve asansör aynı düzlükte görünüyor.
- İki engelli platformu var: ana giriş holü ile asansör tarafı arasındaki merdivenin yanında
  (484, 766) ve alt koridora inen merdivenin yanında (440, 769). Yerleri duvar planından alındı;
  çalışıp çalışmadıkları denenmedi.
- Basamak çizgileri yürüyüş yönünü gösterir; çizgi sayısı gerçek basamak sayısı değildir.
