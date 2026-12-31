// Açılış kuşunun geometrisi (T-112). Kutu ve dönüşüm assets/images/splash-icon.png ile aynıdır:
// JS kuşu sistem açılış ekranındaki görselin tam üstüne oturur. app.config.ts'teki imageWidth ile
// STAGE aynı olmalıdır.
export const STAGE = 200;
export const VIEW_BOX = 1024;
export const BIRD_TRANSFORM = 'translate(512 512) scale(0.80959) translate(-533 -534)';
// Yol assets/images/icon.svg'den (göz dairesi aynı yolun içinde, evenodd ile boşluk).
export const BIRD_PATH =
  'M66 640C250 640 350 560 432 420C488 322 566 206 690 206C780 206 822 270 1000 256C932 306 884 356 858 420C866 460 868 500 868 540C868 696 745 812 590 812H66L186 726ZM648 372A56 56 0 1 0 760 372A56 56 0 1 0 648 372Z';

const SCALE = 0.80959;
const toStageX = (x: number) => ((512 + SCALE * (x - 533)) * STAGE) / VIEW_BOX;
const toStageY = (y: number) => ((512 + SCALE * (y - 534)) * STAGE) / VIEW_BOX;

export const EYE = {
  x: toStageX(704),
  y: toStageY(372),
  // Kenar yumuşatmasından beyaz halka kalmasın diye boşluktan biraz büyük.
  r: (56 * SCALE * STAGE) / VIEW_BOX + 0.75,
};

// Kuşun düz tabanı (stage koordinatı).
const BASE_Y = toStageY(812);
const BASE_MIDDLE_X = (toStageX(66) + toStageX(590)) / 2;

export const ROAD_WIDTH = 6;
// Yolun alt kenarı kuşun tabanıyla aynı hizadadır (taban sağa doğru uzuyormuş gibi).
const ROAD_Y = BASE_Y - ROAD_WIDTH / 2;
const ROAD_START_X = 96;
const RAMP_START_X = 150;
const RAMP_RISE = 110;
const ROAD_OVERSHOOT = 20;
const SAMPLES = 32;

export function birdScene(windowWidth: number) {
  // Ekranın sağ kenarı, ortadaki kutunun koordinatında.
  const screenRight = STAGE / 2 + windowWidth / 2;
  const endX = screenRight + ROAD_OVERSHOOT;
  const span = endX - RAMP_START_X;
  // Düz başlar, giderek yükselen yumuşak rampa; uçtan sonrası son eğimle sürer.
  const roadY = (x: number) => {
    const p = Math.max(0, (x - RAMP_START_X) / span);
    return ROAD_Y - RAMP_RISE * (p <= 1 ? p * p : 2 * p - 1);
  };

  const points = [`M${ROAD_START_X} ${ROAD_Y}`];
  for (let i = 0; i <= SAMPLES; i += 1) {
    const x = RAMP_START_X + (span * i) / SAMPLES;
    points.push(`L${x.toFixed(2)} ${roadY(x).toFixed(2)}`);
  }

  // Kuşun en sol noktası ekranın sağından çıkana kadar.
  const travel = screenRight - toStageX(66) + 8;
  // p: 0..1 zaman oranı; hızlanarak süzülür.
  const flight = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const p = i / SAMPLES;
    const x = travel * p * p;
    return { p, x, y: roadY(BASE_MIDDLE_X + x) - ROAD_Y };
  });

  const left = ROAD_START_X - ROAD_WIDTH;
  const top = roadY(endX) - ROAD_WIDTH;
  return {
    road: {
      d: points.join(''),
      left,
      top,
      width: endX - left + ROAD_WIDTH,
      height: ROAD_Y - top + ROAD_WIDTH,
    },
    flight,
  };
}
