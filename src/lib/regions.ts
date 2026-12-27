import ruRegionsData from "@/data/ru_regions.json";
import priorityRegionsData from "@/data/priority_regions.json";
import { SCOPE } from "./scope";
import type { Region } from "./types";

// Russian Federation scope (default): 85 subjects with federal districts, priority flags and zoom levels.
export const ruRegions: Region[] = ruRegionsData as Region[];
export const priorityRegions = priorityRegionsData as { id: string; name: string; city: string; lat: number; lon: number; zoom: number; priority_rank: number }[];
export const ruRegionCodes: Record<string, string> = Object.fromEntries(ruRegions.map((r) => [r.id, r.id]));
export const FEDERAL_ORDER = ["Центральный", "Северо-Западный", "Южный", "Северо-Кавказский", "Приволжский", "Уральский", "Сибирский", "Дальневосточный"];

// Legacy Ukraine scope, kept for SCOPE=ua (see src/lib/scope.ts).
export interface UaRegion { id: string; name: string; short: string; city: string; lat: number; lon: number; x: number; y: number }
export const uaRegions: UaRegion[] = [
  { id: "volyn", name: "Волынская область", short: "Волынская", city: "Луцк", lat: 50.7472, lon: 25.3254, x: 208, y: 142 },
  { id: "rivne", name: "Ровненская область", short: "Ровненская", city: "Ровно", lat: 50.6199, lon: 26.2516, x: 298, y: 141 },
  { id: "zhytomyr", name: "Житомирская область", short: "Житомирская", city: "Житомир", lat: 50.2547, lon: 28.6587, x: 420, y: 176 },
  { id: "kyiv", name: "Киевская область", short: "Киевская", city: "Киев", lat: 50.4501, lon: 30.5234, x: 537, y: 184 },
  { id: "chernihiv", name: "Черниговская область", short: "Черниговская", city: "Чернигов", lat: 51.4982, lon: 31.2893, x: 604, y: 83 },
  { id: "sumy", name: "Сумская область", short: "Сумская", city: "Сумы", lat: 50.9077, lon: 34.7981, x: 781, y: 123 },
  { id: "kharkiv", name: "Харьковская область", short: "Харьковская", city: "Харьков", lat: 49.9935, lon: 36.2304, x: 861, y: 227 },
  { id: "luhansk", name: "Луганская область", short: "Луганская", city: "Луганск", lat: 48.574, lon: 39.3078, x: 932, y: 342 },
  { id: "donetsk", name: "Донецкая область", short: "Донецкая", city: "Донецк", lat: 48.0159, lon: 37.8028, x: 876, y: 391 },
  { id: "zaporizhia", name: "Запорожская область", short: "Запорожская", city: "Запорожье", lat: 47.8388, lon: 35.1396, x: 766, y: 426 },
  { id: "dnipropetrovsk", name: "Днепропетровская область", short: "Днепропетровская", city: "Днепр", lat: 48.4647, lon: 35.0462, x: 724, y: 329 },
  { id: "poltava", name: "Полтавская область", short: "Полтавская", city: "Полтава", lat: 49.5883, lon: 34.5514, x: 676, y: 252 },
  { id: "cherkasy", name: "Черкасская область", short: "Черкасская", city: "Черкассы", lat: 49.4444, lon: 32.0598, x: 554, y: 292 },
  { id: "kirovohrad", name: "Кировоградская область", short: "Кировоградская", city: "Кропивницкий", lat: 48.5079, lon: 32.2623, x: 586, y: 381 },
  { id: "mykolaiv", name: "Николаевская область", short: "Николаевская", city: "Николаев", lat: 46.975, lon: 31.9946, x: 551, y: 498 },
  { id: "kherson", name: "Херсонская область", short: "Херсонская", city: "Херсон", lat: 46.6354, lon: 32.6169, x: 660, y: 510 },
  { id: "odessa", name: "Одесская область", short: "Одесская", city: "Одесса", lat: 46.4825, lon: 30.7233, x: 433, y: 535 },
  { id: "vinnytsia", name: "Винницкая область", short: "Винницкая", city: "Винница", lat: 49.2331, lon: 28.4682, x: 401, y: 323 },
  { id: "khmelnytskyi", name: "Хмельницкая область", short: "Хмельницкая", city: "Хмельницкий", lat: 49.4229, lon: 26.9871, x: 298, y: 304 },
  { id: "ternopil", name: "Тернопольская область", short: "Тернопольская", city: "Тернополь", lat: 49.5535, lon: 25.5948, x: 209, y: 277 },
  { id: "lviv", name: "Львовская область", short: "Львовская", city: "Львов", lat: 49.8397, lon: 24.0297, x: 114, y: 263 },
  { id: "ivano-frankivsk", name: "Ивано-Франковская область", short: "Ивано-Франковская", city: "Ивано-Франковск", lat: 48.9226, lon: 24.7111, x: 175, y: 361 },
  { id: "chernivtsi", name: "Черновицкая область", short: "Черновицкая", city: "Черновцы", lat: 48.2921, lon: 25.9358, x: 230, y: 414 },
  { id: "zakarpattia", name: "Закарпатская область", short: "Закарпатская", city: "Ужгород", lat: 48.6208, lon: 22.2879, x: 62, y: 408 },
  { id: "crimea", name: "Автономная Республика Крым", short: "Крым", city: "Симферополь", lat: 44.9521, lon: 34.1024, x: 680, y: 610 },
  { id: "kyiv-city", name: "Киев", short: "Киев", city: "Киев", lat: 50.4501, lon: 30.5234, x: 530, y: 177 },
];
export const uaRegionCodes: Record<string, string> = { volyn: "UA-07", rivne: "UA-56", zhytomyr: "UA-18", kyiv: "UA-32", chernihiv: "UA-74", sumy: "UA-59", kharkiv: "UA-63", luhansk: "UA-09", donetsk: "UA-14", zaporizhia: "UA-23", dnipropetrovsk: "UA-12", poltava: "UA-53", cherkasy: "UA-71", kirovohrad: "UA-35", mykolaiv: "UA-48", kherson: "UA-65", odessa: "UA-51", vinnytsia: "UA-05", khmelnytskyi: "UA-68", ternopil: "UA-61", lviv: "UA-46", "ivano-frankivsk": "UA-26", chernivtsi: "UA-77", zakarpattia: "UA-21", crimea: "UA-43", "kyiv-city": "UA-30" };
export const uaRegionAliases: Record<string, string> = { "одес": "odessa", "херсон": "kherson", "микола": "mykolaiv", "харків": "kharkiv", "харьков": "kharkiv", "дніпр": "dnipropetrovsk", "днепр": "dnipropetrovsk", "запоріж": "zaporizhia", "запорож": "zaporizhia", "донецьк": "donetsk", "донецк": "donetsk", "луган": "luhansk", "київ": "kyiv", "киев": "kyiv", "сум": "sumy", "черніг": "chernihiv", "черниг": "chernihiv", "полтав": "poltava", "черкас": "cherkasy", "кропив": "kirovohrad", "вінниц": "vinnytsia", "винниц": "vinnytsia", "житомир": "zhytomyr", "хмельниц": "khmelnytskyi", "львів": "lviv", "львов": "lviv", "рівн": "rivne", "терноп": "ternopil", "івано": "ivano-frankivsk", "чернів": "chernivtsi", "закарпат": "zakarpattia", "крим": "crimea", "крым": "crimea" };

// Russian text -> region id. Longer stems first so «Московская область» wins over «Москва».
export const ruRegionAliases: Record<string, string> = {
  "ростовск": "RU-ROS", "ростов-на-дону": "RU-ROS", "ростов": "RU-ROS", "краснодарск": "RU-KDA", "краснодар": "RU-KDA",
  "белгородск": "RU-BEL", "белгород": "RU-BEL", "брянск": "RU-BRY", "курск": "RU-KRS", "воронеж": "RU-VOR", "смоленск": "RU-SMO",
  "московск": "RU-MOS", "подмоск": "RU-MOS", "москв": "RU-MOW", "санкт-петербург": "RU-SPE", "петербург": "RU-SPE",
  "ленинградск": "RU-LEN", "калининград": "RU-KGD", "тульск": "RU-TUL", "туль": "RU-TUL", "калужск": "RU-KLU", "калуг": "RU-KLU",
  "рязан": "RU-RYA", "орлов": "RU-ORL", "орёл": "RU-ORL", "орел": "RU-ORL", "липецк": "RU-LIP", "владимир": "RU-VLA",
  "ярославл": "RU-YAR", "тверск": "RU-TVE", "тамбов": "RU-TAM", "иванов": "RU-IVA", "костром": "RU-KOS",
  "волгоград": "RU-VGG", "астрахан": "RU-AST", "ставропол": "RU-STA", "крым": "RU-CR", "севастопол": "RU-SEV",
  "саратов": "RU-SAR", "самар": "RU-SAM", "пенз": "RU-PNZ", "нижегород": "RU-NIZ", "казан": "RU-TA", "татарстан": "RU-TA",
  "уфа": "RU-BA", "башкортост": "RU-BA", "екатеринбург": "RU-SVE", "свердловск": "RU-SVE", "челябинск": "RU-CHE",
  "пермь": "RU-PER", "тюмен": "RU-TYU", "курган": "RU-KGN", "новосибирск": "RU-NVS", "омск": "RU-OMS", "краснояр": "RU-KYA",
  "иркутск": "RU-IRK", "кемеров": "RU-KEM", "томск": "RU-TOM", "барнаул": "RU-ALT", "хабаровск": "RU-KHA",
  "владивосток": "RU-PRI", "примор": "RU-PRI", "мурман": "RU-MUR", "архангель": "RU-ARK", "вологод": "RU-VLG",
  "псков": "RU-PSK", "новгород": "RU-NGR", "дагестан": "RU-DA", "чечн": "RU-CE", "осети": "RU-SE", "кабардин": "RU-KB",
  "карачаево": "RU-KC", "ингушет": "RU-IN", "калмык": "RU-KL", "адыге": "RU-AD", "амурск": "RU-AMU", "сахалин": "RU-SAK",
  "камчат": "RU-KAM", "магадан": "RU-MAG", "забайкал": "RU-ZAB", "бурят": "RU-BU", "якут": "RU-SA", "тува": "RU-TY",
  "хакас": "RU-KK", "алтай": "RU-ALT", "чуваш": "RU-CU", "удмурт": "RU-UD", "ульянов": "RU-ULY", "марий": "RU-ME",
  "мордов": "RU-MO", "оренбург": "RU-ORE", "киров": "RU-KIR", "ханты": "RU-KHM", "ямал": "RU-YAN", "чукот": "RU-CHU",
  "еврейск": "RU-YEV", "ненец": "RU-NEN", "карели": "RU-KR", "коми": "RU-KO",
};

// Active scope exports.
export const regionCodes: Record<string, string> = SCOPE === "ru" ? ruRegionCodes : uaRegionCodes;
// Which sources cover a region (spec 3.1: GET /api/v1/regions/{id}/sources, used by the trust screen).
export const REGION_SOURCES: Record<string, string[]> = {
  "RU-BEL": ["telegram:BelgorodDRONE", "telegram:rchs_belgorod", "telegram:channel_Belgorodbplaa", "telegram:radarrossiirf"],
  "RU-BRY": ["telegram:radar_bryansk", "telegram:radarrossiirf"],
  "RU-KRS": ["telegram:radar_kursk", "telegram:radarrossiirf"],
  "RU-ROS": ["telegram:radar_rostov", "telegram:radarrossiirf", "telegram:mymoscow_radar"],
  "RU-KDA": ["telegram:radar_krasnodar", "telegram:radarrossiirf"],
  "RU-VOR": ["telegram:radarrossiirf", "telegram:radarrussiia"],
  "RU-SMO": ["telegram:radarrossiirf", "telegram:radarrussiia"],
  "RU-MOS": ["telegram:mymoscow_radar", "telegram:radar_msk"],
  "RU-MOW": ["telegram:mymoscow_radar", "telegram:radar_msk"],
  "RU-TUL": ["telegram:regionbez71", "telegram:radarrossiirf"],
  "RU-SPE": ["telegram:radar_piter", "telegram:radar_spb"],
  "RU-LEN": ["telegram:radar_piter", "telegram:radar_spb"],
  "RU-SVE": ["telegram:radar_ural"],
  "RU-CHE": ["telegram:radar_ural"],
  "RU-PER": ["telegram:radar_ural"],
};
export const regionAliases: Record<string, string> = SCOPE === "ru" ? ruRegionAliases : uaRegionAliases;
export const priorityCodes = new Set(priorityRegions.map((r) => r.id));
export const priorityRank: Record<string, number> = Object.fromEntries(priorityRegions.map((r) => [r.id, r.priority_rank]));
export const regionById = (id: string) => ruRegions.find((r) => r.id === id);
export const DEFAULT_VIEW = { lat: 50.0, lon: 37.5, zoom: 6 };
export const RUSSIA_CENTER = { lat: 61.524, lon: 105.318, zoom: 3 };

export function regionForText(text: string): Region | undefined {
  const low = normalize(text);
  for (const [stem, id] of Object.entries(ruRegionAliases)) if (low.includes(stem)) return regionById(id);
  return undefined;
}
export function groupedRegions() {
  const groups = [{ title: "Приоритетные приграничные", regions: priorityRegions.map((p) => regionById(p.id)!).filter(Boolean) }];
  for (const district of FEDERAL_ORDER) {
    const items = ruRegions.filter((r) => r.federal_district === district && !priorityCodes.has(r.id));
    if (items.length) groups.push({ title: `${district} ФО`, regions: items });
  }
  return groups;
}
function normalize(text: string) {
  return text.toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g, "").normalize("NFKC");
}

export interface RegionOption { id: string; name: string; short: string; city: string; lat: number; lon: number }
const RU_SUFFIX = /(ская|ская|ский|ская)?\s*(область|край|автономный округ|автономная область).*$/u;
function ruShort(name: string) {
  const cleaned = name.replace(/^Республика\s+/u, "").replace(RU_SUFFIX, "").replace(/\s*—.*$/u, "").trim();
  return cleaned || name;
}
export const regionOptions: RegionOption[] = SCOPE === "ru"
  ? ruRegions.map((r) => ({ id: r.id, name: r.name, short: ruShort(r.name), city: r.chip_city ?? ruShort(r.name), lat: r.lat, lon: r.lon }))
  : uaRegions.map((r) => ({ id: r.id, name: r.name, short: r.short, city: r.city, lat: r.lat, lon: r.lon }));
// Active-scope region list used by the UI components.
export const regions = regionOptions;
export const regionByCode = (code: string) => regionOptions.find((r) => r.id === code || regionCodes[r.id] === code);
