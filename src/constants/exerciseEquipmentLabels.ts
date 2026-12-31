import type { EXERCISE_EQUIPMENT_TYPES } from '@/constants/exerciseLibrary.constants';

type Equipment = (typeof EXERCISE_EQUIPMENT_TYPES)[number];

/** Types of equipment in the languages of Movesbook. The English term is the value saved. */
const EQUIPMENT_LABELS: Record<string, Record<Equipment, string>> = {
  fr: {
    Barbell: 'Barre avec disques', Dumbbells: 'Haltères', Cables: 'Poulies', 'Multi-gym': 'Station multifonction',
    'Free Body': 'Poids du corps', 'Counterweight Machine': 'Machine à contrepoids', Kettlebells: 'Kettlebells',
    Benches: 'Bancs', TRX: 'TRX', Bands: 'Bandes élastiques', Bar: 'Barre', 'Aerobic Machines': 'Machines cardio',
    'Medicine Ball': 'Médecine-ball', Fitball: 'Ballon de gym', Bosu: 'Bosu', Rope: 'Corde',
    'Power Sled': 'Traîneau de puissance', 'Wall Bars': 'Espalier',
  },
  de: {
    Barbell: 'Langhantel', Dumbbells: 'Kurzhanteln', Cables: 'Kabelzug', 'Multi-gym': 'Kraftstation',
    'Free Body': 'Eigengewicht', 'Counterweight Machine': 'Gegengewichtsgerät', Kettlebells: 'Kettlebells',
    Benches: 'Bänke', TRX: 'TRX', Bands: 'Widerstandsbänder', Bar: 'Stange', 'Aerobic Machines': 'Ausdauergeräte',
    'Medicine Ball': 'Medizinball', Fitball: 'Gymnastikball', Bosu: 'Bosu', Rope: 'Seil',
    'Power Sled': 'Gewichtsschlitten', 'Wall Bars': 'Sprossenwand',
  },
  it: {
    Barbell: 'Bilanciere', Dumbbells: 'Manubri', Cables: 'Cavi', 'Multi-gym': 'Stazione multifunzione',
    'Free Body': 'Corpo libero', 'Counterweight Machine': 'Macchina a contrappeso', Kettlebells: 'Kettlebell',
    Benches: 'Panche', TRX: 'TRX', Bands: 'Elastici', Bar: 'Sbarra', 'Aerobic Machines': 'Macchine aerobiche',
    'Medicine Ball': 'Palla medica', Fitball: 'Fitball', Bosu: 'Bosu', Rope: 'Corda',
    'Power Sled': 'Slitta', 'Wall Bars': 'Spalliera',
  },
  es: {
    Barbell: 'Barra con discos', Dumbbells: 'Mancuernas', Cables: 'Poleas', 'Multi-gym': 'Estación multifunción',
    'Free Body': 'Peso corporal', 'Counterweight Machine': 'Máquina de contrapeso', Kettlebells: 'Pesas rusas',
    Benches: 'Bancos', TRX: 'TRX', Bands: 'Bandas elásticas', Bar: 'Barra', 'Aerobic Machines': 'Máquinas aeróbicas',
    'Medicine Ball': 'Balón medicinal', Fitball: 'Fitball', Bosu: 'Bosu', Rope: 'Cuerda',
    'Power Sled': 'Trineo de potencia', 'Wall Bars': 'Espalderas',
  },
  pt: {
    Barbell: 'Barra com discos', Dumbbells: 'Halteres', Cables: 'Cabos', 'Multi-gym': 'Estação multifunções',
    'Free Body': 'Peso corporal', 'Counterweight Machine': 'Máquina de contrapeso', Kettlebells: 'Kettlebells',
    Benches: 'Bancos', TRX: 'TRX', Bands: 'Bandas elásticas', Bar: 'Barra', 'Aerobic Machines': 'Máquinas aeróbicas',
    'Medicine Ball': 'Bola medicinal', Fitball: 'Fitball', Bosu: 'Bosu', Rope: 'Corda',
    'Power Sled': 'Trenó de força', 'Wall Bars': 'Espaldar',
  },
  ru: {
    Barbell: 'Штанга', Dumbbells: 'Гантели', Cables: 'Тросовый тренажёр', 'Multi-gym': 'Многофункциональный тренажёр',
    'Free Body': 'Вес собственного тела', 'Counterweight Machine': 'Тренажёр с противовесом', Kettlebells: 'Гири',
    Benches: 'Скамьи', TRX: 'TRX', Bands: 'Эспандеры', Bar: 'Перекладина', 'Aerobic Machines': 'Кардиотренажёры',
    'Medicine Ball': 'Медбол', Fitball: 'Фитбол', Bosu: 'Босу', Rope: 'Канат',
    'Power Sled': 'Силовые сани', 'Wall Bars': 'Шведская стенка',
  },
  hi: {
    Barbell: 'बारबेल', Dumbbells: 'डम्बल', Cables: 'केबल', 'Multi-gym': 'मल्टी-जिम',
    'Free Body': 'शारीरिक भार', 'Counterweight Machine': 'काउंटरवेट मशीन', Kettlebells: 'केटलबेल',
    Benches: 'बेंच', TRX: 'TRX', Bands: 'रेजिस्टेंस बैंड', Bar: 'बार', 'Aerobic Machines': 'एरोबिक मशीनें',
    'Medicine Ball': 'मेडिसिन बॉल', Fitball: 'फिटबॉल', Bosu: 'बोसु', Rope: 'रस्सी',
    'Power Sled': 'पावर स्लेड', 'Wall Bars': 'वॉल बार',
  },
  zh: {
    Barbell: '杠铃', Dumbbells: '哑铃', Cables: '拉力器', 'Multi-gym': '综合训练器',
    'Free Body': '自重训练', 'Counterweight Machine': '配重器械', Kettlebells: '壶铃',
    Benches: '训练凳', TRX: 'TRX', Bands: '弹力带', Bar: '单杠', 'Aerobic Machines': '有氧器械',
    'Medicine Ball': '药球', Fitball: '健身球', Bosu: '波速球', Rope: '绳索',
    'Power Sled': '力量雪橇', 'Wall Bars': '肋木架',
  },
  ar: {
    Barbell: 'بار أثقال', Dumbbells: 'دمبلز', Cables: 'كابلات', 'Multi-gym': 'جهاز متعدد التمارين',
    'Free Body': 'وزن الجسم', 'Counterweight Machine': 'جهاز بثقل موازن', Kettlebells: 'كيتل بيل',
    Benches: 'مقاعد', TRX: 'TRX', Bands: 'أشرطة المقاومة', Bar: 'عارضة', 'Aerobic Machines': 'أجهزة هوائية',
    'Medicine Ball': 'كرة طبية', Fitball: 'كرة اللياقة', Bosu: 'بوسو', Rope: 'حبل',
    'Power Sled': 'زلاجة القوة', 'Wall Bars': 'قضبان الحائط',
  },
  ja: {
    Barbell: 'バーベル', Dumbbells: 'ダンベル', Cables: 'ケーブル', 'Multi-gym': 'マルチジム',
    'Free Body': '自重', 'Counterweight Machine': 'カウンターウェイトマシン', Kettlebells: 'ケトルベル',
    Benches: 'ベンチ', TRX: 'TRX', Bands: 'トレーニングバンド', Bar: 'バー', 'Aerobic Machines': '有酸素マシン',
    'Medicine Ball': 'メディシンボール', Fitball: 'フィットボール', Bosu: 'ボス', Rope: 'ロープ',
    'Power Sled': 'パワースレッド', 'Wall Bars': '肋木',
  },
  id: {
    Barbell: 'Barbel', Dumbbells: 'Dumbel', Cables: 'Kabel', 'Multi-gym': 'Multi-gym',
    'Free Body': 'Berat badan sendiri', 'Counterweight Machine': 'Mesin beban penyeimbang', Kettlebells: 'Kettlebell',
    Benches: 'Bangku', TRX: 'TRX', Bands: 'Pita elastis', Bar: 'Palang', 'Aerobic Machines': 'Mesin aerobik',
    'Medicine Ball': 'Bola medis', Fitball: 'Fitball', Bosu: 'Bosu', Rope: 'Tali',
    'Power Sled': 'Kereta luncur beban', 'Wall Bars': 'Palang dinding',
  },
};

/** Type of equipment in the given language (English when there is no translation). */
export function equipmentLabel(equipment: string, language: string): string {
  const labels: Partial<Record<string, string>> | undefined = EQUIPMENT_LABELS[language.slice(0, 2).toLowerCase()];
  return labels?.[equipment] ?? equipment;
}
