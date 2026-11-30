// Existing topic identities remain stable when editorial labels change.
const renames = {
  business: {
    'UMKM & Startup': 'UMKM',
    Keuangan: 'Keuangan & Perbankan',
    'Properti/Infrastruktur': 'Properti & Infrastruktur',
    'Kripto/Blockchain': 'Kripto & Blockchain',
  },
  lifestyle: { Keluarga: 'Keluarga & Parenting', Interior: 'Interior & Dekorasi' },
  entertainment: { 'Film & Serial': 'Film', Kreator: 'Kreator Digital' },
  law: { 'Hukum Bisnis': 'Bisnis' },
  health: { Penyakit: 'Penyakit & Pengobatan', Nutrisi: 'Gizi & Nutrisi', 'Nutrisi & Gizi': 'Gizi & Nutrisi' },
  politics: { Pemilu: 'Pemilu & Pilkada', Diplomasi: 'Diplomasi & Hubungan Internasional', Pertahanan: 'Pertahanan & Keamanan' },
  technology: { Robotik: 'Robotika', Aplikasi: 'Aplikasi & Software' },
};

// Retain the previous catalog outside navigation, including topics used by demo articles.
const historical = {
  business: [
    ['Pasar', 'Markets', 'Bozorlar'],
    ['Energi', 'Energy', 'Energetika'],
    ['Pasar Modal', 'Capital Markets', 'Kapital bozorlari'],
    ['Perusahaan', 'Companies', 'Kompaniyalar'],
    ['Perdagangan', 'Trade', 'Savdo'],
    ['Investasi', 'Investment', 'Investitsiyalar'],
    ['Kripto & Blockchain', 'Crypto & Blockchain', 'Kripto va blokcheyn'],
  ],
  lifestyle: [
    ['Kuliner', 'Food', 'Taomlar'],
    ['Interior & Dekorasi', 'Interiors & Decor', 'Interyer va bezak'],
    ['Self-Development', 'Self-Development', 'Shaxsiy rivojlanish'],
    ['Relationship', 'Relationships', 'Munosabatlar'],
  ],
  entertainment: [
    ['Budaya Pop', 'Pop Culture', 'Ommaviy madaniyat'],
    ['Selebritas', 'Celebrities', 'Mashhurlar'],
    ['Kreator Digital', 'Digital Creators', 'Raqamli ijodkorlar'],
    ['Event', 'Events', 'Tadbirlar'],
  ],
  law: [
    ['Pidana', 'Criminal Law', 'Jinoyat huquqi'],
    ['Perdata', 'Civil Law', 'Fuqarolik huquqi'],
    ['HAM', 'Human Rights', 'Inson huquqlari'],
    ['Konsumen', 'Consumer Rights', 'Iste’molchi huquqlari'],
    ['Hukum Ketenagakerjaan', 'Employment Law', 'Mehnat huquqi'],
  ],
  health: [
    ['Rumah Sakit', 'Hospitals', 'Shifoxonalar'],
    ['Penyakit & Pengobatan', 'Diseases & Treatment', 'Kasalliklar va davolash'],
    ['Kebugaran', 'Fitness', 'Jismoniy faollik'],
    ['Gaya Hidup Sehat', 'Healthy Living', 'Sog‘lom turmush tarzi'],
  ],
  politics: [
    ['Pemilu & Pilkada', 'National & Local Elections', 'Umumiy va mahalliy saylovlar'],
    ['Politik Daerah', 'Local Politics', 'Mahalliy siyosat'],
  ],
  technology: [
    ['Robotika', 'Robotics', 'Robototexnika'],
    ['Aplikasi & Software', 'Apps & Software', 'Ilovalar va dasturiy ta’minot'],
    ['Telekomunikasi', 'Telecommunications', 'Telekommunikatsiya'],
    ['Gaming', 'Gaming', 'Videoo‘yinlar'],
    ['Sains & Inovasi', 'Science & Innovation', 'Ilm-fan va innovatsiyalar'],
  ],
};

const currentName = (media, name) => renames[media]?.[name] || name;
function topicSeedKey(media, name) {
  if (name === 'UMKM' || name === 'Film' || (media === 'business' && name === 'Properti & Infrastruktur')) return name;
  return Object.keys(renames[media] || {}).find(previous => currentName(media, previous) === name) || name;
}
const revisionDate = '20261117';
module.exports = { revision: `media-topics-${revisionDate}-v2`, revisionDate, historical, currentName, topicSeedKey };
