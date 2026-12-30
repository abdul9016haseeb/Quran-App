/**
 * Offline preset city list for Tamil Nadu and major nearby hubs so prayer
 * times work accurately out of the box even when GPS is denied or offline.
 */
export interface CityPreset {
  id: string;
  nameTamil: string;
  nameLatin: string;
  districtTamil: string;
  latitude: number;
  longitude: number;
}

export const TAMIL_NADU_CITIES: readonly CityPreset[] = [
  {
    id: 'colachel',
    nameTamil: 'கொலச்சல்',
    nameLatin: 'Colachel',
    districtTamil: 'குமரி மாவட்டம், தமிழ்நாடு',
    latitude: 8.1744,
    longitude: 77.2564,
  },
  {
    id: 'nagercoil',
    nameTamil: 'நாகர்கோவில்',
    nameLatin: 'Nagercoil',
    districtTamil: 'குமரி மாவட்டம், தமிழ்நாடு',
    latitude: 8.1833,
    longitude: 77.4119,
  },
  {
    id: 'chennai',
    nameTamil: 'சென்னை',
    nameLatin: 'Chennai',
    districtTamil: 'சென்னை, தமிழ்நாடு',
    latitude: 13.0827,
    longitude: 80.2707,
  },
  {
    id: 'madurai',
    nameTamil: 'மதுரை',
    nameLatin: 'Madurai',
    districtTamil: 'மதுரை, தமிழ்நாடு',
    latitude: 9.9252,
    longitude: 78.1198,
  },
  {
    id: 'coimbatore',
    nameTamil: 'கோயம்புத்தூர்',
    nameLatin: 'Coimbatore',
    districtTamil: 'கோயம்புத்தூர், தமிழ்நாடு',
    latitude: 11.0168,
    longitude: 76.9558,
  },
  {
    id: 'trichy',
    nameTamil: 'திருச்சிராப்பள்ளி',
    nameLatin: 'Tiruchirappalli',
    districtTamil: 'திருச்சி, தமிழ்நாடு',
    latitude: 10.7905,
    longitude: 78.7047,
  },
  {
    id: 'tirunelveli',
    nameTamil: 'திருநெல்வேலி',
    nameLatin: 'Tirunelveli',
    districtTamil: 'திருநெல்வேலி, தமிழ்நாடு',
    latitude: 8.7139,
    longitude: 77.7567,
  },
  {
    id: 'thoothukudi',
    nameTamil: 'தூத்துக்குடி',
    nameLatin: 'Thoothukudi',
    districtTamil: 'தூத்துக்குடி, தமிழ்நாடு',
    latitude: 8.7642,
    longitude: 78.1348,
  },
  {
    id: 'kayalpattinam',
    nameTamil: 'காயல்பட்டினம்',
    nameLatin: 'Kayalpattinam',
    districtTamil: 'தூத்துக்குடி, தமிழ்நாடு',
    latitude: 8.5673,
    longitude: 78.1208,
  },
  {
    id: 'kilakarai',
    nameTamil: 'கீழக்கரை',
    nameLatin: 'Kilakarai',
    districtTamil: 'இராமநாதபுரம், தமிழ்நாடு',
    latitude: 9.2317,
    longitude: 78.7852,
  },
  {
    id: 'nagapattinam',
    nameTamil: 'நாகப்பட்டினம்',
    nameLatin: 'Nagapattinam',
    districtTamil: 'நாகப்பட்டினம், தமிழ்நாடு',
    latitude: 10.7672,
    longitude: 79.8449,
  },
  {
    id: 'vellore',
    nameTamil: 'வேலூர்',
    nameLatin: 'Vellore',
    districtTamil: 'வேலூர், தமிழ்நாடு',
    latitude: 12.9165,
    longitude: 79.1325,
  },
  {
    id: 'salem',
    nameTamil: 'சேலம்',
    nameLatin: 'Salem',
    districtTamil: 'சேலம், தமிழ்நாடு',
    latitude: 11.6643,
    longitude: 78.146,
  },
  {
    id: 'thanjavur',
    nameTamil: 'தஞ்சாவூர்',
    nameLatin: 'Thanjavur',
    districtTamil: 'தஞ்சாவூர், தமிழ்நாடு',
    latitude: 10.787,
    longitude: 79.1378,
  },
  {
    id: 'erode',
    nameTamil: 'ஈரோடு',
    nameLatin: 'Erode',
    districtTamil: 'ஈரோடு, தமிழ்நாடு',
    latitude: 11.341,
    longitude: 77.7172,
  },
  {
    id: 'cuddalore',
    nameTamil: 'கடலூர்',
    nameLatin: 'Cuddalore',
    districtTamil: 'கடலூர், தமிழ்நாடு',
    latitude: 11.748,
    longitude: 79.7714,
  },
  {
    id: 'ramanathapuram',
    nameTamil: 'இராமநாதபுரம்',
    nameLatin: 'Ramanathapuram',
    districtTamil: 'இராமநாதபுரம், தமிழ்நாடு',
    latitude: 9.3639,
    longitude: 78.8395,
  },
  {
    id: 'bengaluru',
    nameTamil: 'பெங்களூரு',
    nameLatin: 'Bengaluru',
    districtTamil: 'கர்நாடகா',
    latitude: 12.9716,
    longitude: 77.5946,
  },
];

export const DEFAULT_CITY_PRESET: CityPreset = {
  id: 'colachel',
  nameTamil: 'கொலச்சல்',
  nameLatin: 'Colachel',
  districtTamil: 'குமரி மாவட்டம், தமிழ்நாடு',
  latitude: 8.1744,
  longitude: 77.2564,
};

export function findCityPreset(id: string): CityPreset | undefined {
  return TAMIL_NADU_CITIES.find((city) => city.id === id);
}
