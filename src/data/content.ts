export const FACTION_IDS = [
  'han', 'yellow-turban', 'dong-zhuo', 'yuan-shao', 'yuan-shu', 'cao-wei',
  'shu-han', 'sun-wu', 'liu-biao', 'liu-zhang', 'ma-teng', 'zhang-lu', 'gongsun', 'nanman',
] as const;
export type FactionId = (typeof FACTION_IDS)[number];
export type GeneralAffinity = FactionId | 'unaffiliated';
export type Terrain = 'plain' | 'mountain' | 'river' | 'coast' | 'pass';
export type Archetype = 'warlord' | 'warrior' | 'strategist' | 'governor' | 'cavalry' | 'naval';
export type FactionTemperament = 'ambitious' | 'cautious' | 'diplomatic' | 'unyielding';

export interface FactionDefinition {
  id: FactionId;
  name: string;
  epithet: string;
  color: string;
  leader: string;
  temperament: FactionTemperament;
}

export const FACTION_TEMPERAMENT_LABELS: Record<FactionTemperament, string> = {
  ambitious: '积极扩张',
  cautious: '稳健防守',
  diplomatic: '联纵和议',
  unyielding: '坚韧强攻',
};
export interface CityDefinition {
  id: string;
  name: string;
  region: string;
  x: number;
  y: number;
  terrain: Terrain;
  fortBase: number;
  prosperity: number;
  neighbors: string[];
}
export interface GeneralDefinition {
  id: string;
  name: string;
  affinity: GeneralAffinity;
  born: number;
  died: number;
  archetype: Archetype;
  stats: { warfare: number; strategy: number; governance: number; charisma: number };
  traits: string[];
  skill: string;
  skillDescription: string;
}
export interface ScenarioDefinition {
  id: string;
  name: string;
  year: number;
  era: string;
  description: string;
  activeFactions: FactionId[];
  holdings: Partial<Record<FactionId, string[]>>;
  leaders?: Partial<Record<FactionId, string>>;
  startingGold: number;
  startingFood: number;
  startingTroops: number;
  requiredVictoryCities: string[];
  objective: string;
  historicalEvents: string[];
}

export const FACTIONS: FactionDefinition[] = [
  { id: 'han', name: '大汉朝廷', epithet: '奉天承运', color: '#caa75b', leader: '汉灵帝', temperament: 'cautious' },
  { id: 'yellow-turban', name: '黄巾军', epithet: '苍天已死', color: '#d1bd48', leader: '张角', temperament: 'unyielding' },
  { id: 'dong-zhuo', name: '西凉军', epithet: '挟天子令诸侯', color: '#9a593d', leader: '董卓', temperament: 'ambitious' },
  { id: 'yuan-shao', name: '河北袁氏', epithet: '四世三公', color: '#d7d0bd', leader: '袁绍', temperament: 'ambitious' },
  { id: 'yuan-shu', name: '淮南袁氏', epithet: '仲家称帝', color: '#bb9a58', leader: '袁术', temperament: 'ambitious' },
  { id: 'cao-wei', name: '曹魏', epithet: '治世之能臣', color: '#5a8da8', leader: '曹操', temperament: 'cautious' },
  { id: 'shu-han', name: '蜀汉', epithet: '兴复汉室', color: '#769b68', leader: '刘备', temperament: 'diplomatic' },
  { id: 'sun-wu', name: '东吴', epithet: '江东基业', color: '#4a9c93', leader: '孙权', temperament: 'diplomatic' },
  { id: 'liu-biao', name: '荆州刘表', epithet: '坐镇荆襄', color: '#6b83ae', leader: '刘表', temperament: 'cautious' },
  { id: 'liu-zhang', name: '益州刘璋', epithet: '天府之国', color: '#9b7cab', leader: '刘璋', temperament: 'cautious' },
  { id: 'ma-teng', name: '西凉马氏', epithet: '铁骑纵横', color: '#c17b54', leader: '马腾', temperament: 'unyielding' },
  { id: 'zhang-lu', name: '汉中张鲁', epithet: '五斗米道', color: '#927c59', leader: '张鲁', temperament: 'diplomatic' },
  { id: 'gongsun', name: '幽州公孙', epithet: '白马义从', color: '#e0e0d4', leader: '公孙瓒', temperament: 'unyielding' },
  { id: 'nanman', name: '南中部族', epithet: '山川为屏', color: '#a4854f', leader: '孟获', temperament: 'unyielding' },
];

const CITY_SEEDS: Omit<CityDefinition, 'neighbors'>[] = [
  { id: 'beiping', name: '北平', region: '幽州', x: 25, y: 13, terrain: 'plain', fortBase: 2, prosperity: 58 },
  { id: 'ji', name: '蓟', region: '幽州', x: 17, y: 22, terrain: 'plain', fortBase: 2, prosperity: 64 },
  { id: 'xiangping', name: '襄平', region: '辽东', x: 45, y: 12, terrain: 'coast', fortBase: 1, prosperity: 46 },
  { id: 'nanpi', name: '南皮', region: '冀州', x: 34, y: 27, terrain: 'plain', fortBase: 1, prosperity: 55 },
  { id: 'ye', name: '邺', region: '冀州', x: 40, y: 35, terrain: 'plain', fortBase: 3, prosperity: 79 },
  { id: 'jinyang', name: '晋阳', region: '并州', x: 28, y: 41, terrain: 'mountain', fortBase: 2, prosperity: 53 },
  { id: 'pingyuan', name: '平原', region: '青州', x: 50, y: 30, terrain: 'plain', fortBase: 1, prosperity: 50 },
  { id: 'beihai', name: '北海', region: '青州', x: 63, y: 29, terrain: 'coast', fortBase: 2, prosperity: 68 },
  { id: 'luoyang', name: '洛阳', region: '司隶', x: 47, y: 45, terrain: 'plain', fortBase: 4, prosperity: 90 },
  { id: 'changan', name: '长安', region: '雍州', x: 32, y: 49, terrain: 'plain', fortBase: 4, prosperity: 82 },
  { id: 'hongnong', name: '弘农', region: '司隶', x: 39, y: 47, terrain: 'pass', fortBase: 3, prosperity: 52 },
  { id: 'xuchang', name: '许昌', region: '豫州', x: 56, y: 48, terrain: 'plain', fortBase: 3, prosperity: 85 },
  { id: 'chenliu', name: '陈留', region: '兖州', x: 55, y: 40, terrain: 'plain', fortBase: 2, prosperity: 69 },
  { id: 'puyang', name: '濮阳', region: '兖州', x: 63, y: 37, terrain: 'plain', fortBase: 2, prosperity: 62 },
  { id: 'xuzhou', name: '下邳', region: '徐州', x: 71, y: 43, terrain: 'river', fortBase: 3, prosperity: 75 },
  { id: 'runan', name: '汝南', region: '豫州', x: 60, y: 57, terrain: 'plain', fortBase: 1, prosperity: 56 },
  { id: 'shouchun', name: '寿春', region: '淮南', x: 73, y: 55, terrain: 'river', fortBase: 2, prosperity: 67 },
  { id: 'lujiang', name: '庐江', region: '扬州', x: 78, y: 66, terrain: 'river', fortBase: 2, prosperity: 60 },
  { id: 'wan', name: '宛', region: '南阳', x: 48, y: 58, terrain: 'pass', fortBase: 2, prosperity: 61 },
  { id: 'xiangyang', name: '襄阳', region: '荆州', x: 55, y: 66, terrain: 'river', fortBase: 3, prosperity: 78 },
  { id: 'jiangxia', name: '江夏', region: '荆州', x: 66, y: 69, terrain: 'river', fortBase: 2, prosperity: 64 },
  { id: 'jiangling', name: '江陵', region: '荆州', x: 49, y: 75, terrain: 'river', fortBase: 3, prosperity: 71 },
  { id: 'changsha', name: '长沙', region: '荆南', x: 59, y: 84, terrain: 'plain', fortBase: 2, prosperity: 67 },
  { id: 'wuling', name: '武陵', region: '荆南', x: 44, y: 83, terrain: 'mountain', fortBase: 1, prosperity: 48 },
  { id: 'lingling', name: '零陵', region: '荆南', x: 54, y: 94, terrain: 'mountain', fortBase: 1, prosperity: 43 },
  { id: 'guiyang', name: '桂阳', region: '荆南', x: 68, y: 92, terrain: 'mountain', fortBase: 1, prosperity: 47 },
  { id: 'jianye', name: '建业', region: '扬州', x: 86, y: 53, terrain: 'river', fortBase: 3, prosperity: 86 },
  { id: 'wujun', name: '吴郡', region: '扬州', x: 92, y: 60, terrain: 'coast', fortBase: 2, prosperity: 80 },
  { id: 'kuaiji', name: '会稽', region: '扬州', x: 94, y: 72, terrain: 'coast', fortBase: 1, prosperity: 61 },
  { id: 'chaishang', name: '柴桑', region: '扬州', x: 75, y: 70, terrain: 'river', fortBase: 2, prosperity: 61 },
  { id: 'chengdu', name: '成都', region: '益州', x: 30, y: 77, terrain: 'plain', fortBase: 4, prosperity: 92 },
  { id: 'ziqiong', name: '梓潼', region: '益州', x: 28, y: 67, terrain: 'mountain', fortBase: 2, prosperity: 58 },
  { id: 'hanzhong', name: '汉中', region: '汉中', x: 38, y: 61, terrain: 'pass', fortBase: 3, prosperity: 69 },
  { id: 'yongan', name: '永安', region: '益州', x: 40, y: 82, terrain: 'pass', fortBase: 2, prosperity: 50 },
  { id: 'jiangzhou', name: '江州', region: '益州', x: 35, y: 88, terrain: 'river', fortBase: 2, prosperity: 55 },
  { id: 'jianning', name: '建宁', region: '南中', x: 28, y: 96, terrain: 'mountain', fortBase: 1, prosperity: 42 },
  { id: 'yunnan', name: '云南', region: '南中', x: 18, y: 96, terrain: 'mountain', fortBase: 1, prosperity: 38 },
  { id: 'nanzheng', name: '南郑', region: '汉中', x: 31, y: 56, terrain: 'mountain', fortBase: 2, prosperity: 49 },
  { id: 'shangyong', name: '上庸', region: '荆北', x: 44, y: 62, terrain: 'pass', fortBase: 2, prosperity: 45 },
  { id: 'wuwei', name: '武威', region: '凉州', x: 10, y: 29, terrain: 'mountain', fortBase: 2, prosperity: 46 },
  { id: 'xiliang', name: '西凉', region: '凉州', x: 15, y: 39, terrain: 'plain', fortBase: 2, prosperity: 51 },
  { id: 'tianshui', name: '天水', region: '雍州', x: 24, y: 52, terrain: 'mountain', fortBase: 2, prosperity: 56 },
];
const EDGES: [string, string][] = [
  ['beiping', 'ji'], ['beiping', 'xiangping'], ['ji', 'nanpi'], ['ji', 'jinyang'], ['xiangping', 'nanpi'],
  ['nanpi', 'ye'], ['nanpi', 'pingyuan'], ['ye', 'jinyang'], ['ye', 'pingyuan'], ['ye', 'luoyang'],
  ['pingyuan', 'beihai'], ['pingyuan', 'puyang'], ['beihai', 'xuzhou'], ['jinyang', 'hongnong'],
  ['luoyang', 'hongnong'], ['luoyang', 'chenliu'], ['luoyang', 'changan'], ['hongnong', 'changan'],
  ['changan', 'tianshui'], ['changan', 'wuwei'], ['wuwei', 'xiliang'], ['xiliang', 'tianshui'],
  ['tianshui', 'nanzheng'], ['tianshui', 'hanzhong'], ['chenliu', 'puyang'], ['chenliu', 'xuchang'],
  ['chenliu', 'xuzhou'], ['puyang', 'xuchang'], ['xuchang', 'runan'], ['xuchang', 'wan'],
  ['xuzhou', 'shouchun'], ['xuzhou', 'runan'], ['runan', 'shouchun'], ['runan', 'wan'],
  ['shouchun', 'lujiang'], ['shouchun', 'jianye'], ['lujiang', 'chaishang'], ['lujiang', 'wujun'],
  ['jianye', 'wujun'], ['jianye', 'chaishang'], ['wujun', 'kuaiji'], ['chaishang', 'jiangxia'],
  ['wan', 'xiangyang'], ['wan', 'shangyong'], ['xiangyang', 'shangyong'], ['xiangyang', 'jiangxia'],
  ['xiangyang', 'jiangling'], ['jiangxia', 'jiangling'], ['jiangling', 'changsha'], ['jiangling', 'wuling'],
  ['changsha', 'wuling'], ['changsha', 'lingling'], ['changsha', 'guiyang'], ['wuling', 'yongan'],
  ['wuling', 'lingling'], ['lingling', 'guiyang'], ['chengdu', 'ziqiong'], ['chengdu', 'hanzhong'],
  ['chengdu', 'jiangzhou'], ['ziqiong', 'hanzhong'], ['hanzhong', 'nanzheng'], ['hanzhong', 'shangyong'],
  ['yongan', 'jiangzhou'], ['yongan', 'jiangling'], ['jiangzhou', 'jianning'], ['jianning', 'yunnan'],
  ['jianning', 'wuling'], ['nanzheng', 'shangyong'],
];
export const CITIES: CityDefinition[] = CITY_SEEDS.map((city) => ({
  ...city,
  neighbors: EDGES.flatMap(([a, b]) => a === city.id ? [b] : b === city.id ? [a] : []),
}));
export const CITY_BY_ID = Object.fromEntries(CITIES.map((city) => [city.id, city])) as Record<string, CityDefinition>;

const ROSTERS: Record<GeneralAffinity, string[]> = {
  'cao-wei': ['曹操','夏侯惇','夏侯渊','曹仁','曹洪','荀彧','荀攸','郭嘉','程昱','许褚','典韦','张辽','徐晃','乐进','李典','曹丕','曹彰','曹植','满宠','于禁','钟繇','司马懿','邓艾','曹真'],
  'shu-han': ['刘备','关羽','张飞','诸葛亮','赵云','黄忠','马超','魏延','庞统','法正','姜维','关平','张苞','廖化','王平','马岱','刘禅','关兴','张星彩','严颜','黄月英','赵广','简雍'],
  'sun-wu': ['孙坚','孙策','孙权','周瑜','鲁肃','吕蒙','陆逊','太史慈','甘宁','黄盖','程普','韩当','周泰','凌统','诸葛瑾','张昭','张纮','徐盛','丁奉','陆抗','步骘','大乔','小乔','孙尚香'],
  'yuan-shao': ['袁绍','颜良','文丑','田丰','沮授','审配','逢纪','高览','淳于琼','郭图','许攸','朱灵','荀谌'],
  'yuan-shu': ['袁术','纪灵','阎象','杨弘','雷薄','陈兰','桥蕤','张勋'],
  'dong-zhuo': ['董卓','吕布','李儒','华雄','李傕','郭汜','张济','樊稠','牛辅','徐荣','貂蝉','蔡邕'],
  'liu-biao': ['刘表','蒯良','蒯越','蔡瑁','黄祖','文聘','霍峻','蔡夫人'],
  'liu-zhang': ['刘焉','刘璋','张松','张任','李严','吴懿','吴班','黄权','王累','卓膺'],
  'ma-teng': ['马腾','庞德','马休','马铁','阎行','韩遂','成公英','马岱'],
  'zhang-lu': ['张鲁','杨松','杨任','阎圃','张卫','杨昂'],
  'gongsun': ['公孙瓒','严纲','田楷','单经','公孙续','公孙越','刘虞','赵云'],
  'yellow-turban': ['张角','张宝','张梁','管亥','卜己','波才'],
  'han': ['汉灵帝','何进','皇甫嵩','朱儁','卢植','董承','王允','何太后'],
  'nanman': ['孟获','祝融','孟优','朵思大王','木鹿大王','带来洞主','兀突骨','沙摩柯'],
  unaffiliated: ['陈宫','高顺','左慈','南华老仙','徐庶','司马徽','诸葛诞','孙乾','糜竺','糜芳','鲍信','曹性','祢衡','张绣','张鲁','张既','贾诩','张郃','邓芝','费祎','蒋琬','马良','马谡','向宠','甘夫人','糜夫人','曹休','曹真','王朗','顾雍','朱桓','蒋钦','潘璋','全琮','陈武','董袭','凌操','鲁肃','吴国太','文鸯','羊祜','杜预','张苞','关索','孟达','刘封','曹彰','臧霸','张燕','田丰'],
};
const BIRTHS: Record<string, [number, number]> = {
  '曹操':[155,220], '刘备':[161,223], '孙权':[182,252], '孙坚':[155,191], '孙策':[175,200], '诸葛亮':[181,234],
  '关羽':[160,220], '张飞':[167,221], '周瑜':[175,210], '吕布':[156,199], '袁绍':[154,202], '袁术':[155,199],
  '董卓':[139,192], '刘表':[142,208], '刘璋':[160,220], '马腾':[156,212], '张角':[140,184], '张辽':[169,222],
  '赵云':[168,229], '司马懿':[179,251], '曹丕':[187,226], '曹彰':[189,223], '陆逊':[183,245], '姜维':[202,264],
  '黄忠':[145,220], '黄盖':[145,215], '甘宁':[168,220], '吕蒙':[178,220], '陆抗':[226,274], '邓艾':[197,264],
  '何进':[135,189], '汉灵帝':[156,189], '刘禅':[207,271], '孟获':[175,240], '祝融':[180,240], '贾诩':[147,223],
  '公孙瓒':[153,199], '张鲁':[159,216],
};
const ARCHETYPES: Archetype[] = ['warlord', 'warrior', 'strategist', 'governor', 'cavalry', 'naval'];
const BASE_STATS: Record<Archetype, [number, number, number, number]> = {
  warlord: [78, 78, 76, 88], warrior: [93, 54, 45, 69], strategist: [49, 94, 76, 79],
  governor: [57, 75, 94, 78], cavalry: [89, 68, 58, 72], naval: [82, 79, 66, 76],
};
const SKILLS: Record<Archetype, [string, string]> = {
  warlord: ['号令三军', '恢复己方士气，并在短时间内提升部队战力。'], warrior: ['破阵斩将', '立即重创敌军，并在短时间内提升己方战力。'],
  strategist: ['奇谋', '削弱敌军士气，并在短时间内提升己方战力。'], governor: ['整军抚民', '大幅恢复己方部队士气。'],
  cavalry: ['铁骑突袭', '短时间提升己方攻击力，在平原地形效果更强。'], naval: ['水战号令', '短时间提升己方攻防，在河流与沿海地形效果更强。'],
};
export const GENERAL_TRAIT_DESCRIPTIONS: Record<string, string> = {
  骁勇: '所部战力提高 8%。',
  坚毅: '所部承受的士气损失降低 15%。',
  善战: '所部战力提高 4%。',
  奇谋: '执行侧袭军令时战力提高 10%。',
  审时: '主将技冷却缩短 6 刻。',
  善断: '所部战力提高 4%。',
  勤政: '太守政务能力提高 8%。',
  仁厚: '任职城池每季额外恢复 0.5 民心与 0.5 士气。',
  善治: '任职城池金粮产出提高 5%。',
  统御: '所部战力提高 4%。',
  远见: '任职城池金钱产出提高 5%。',
  凝聚: '任职城池每季额外恢复 0.5 士气。',
  飞将: '所部战力提高 14%，执行侧袭军令战力额外提高 10%。',
  神算: '主将技冷却缩短 10 刻，所部承受的士气损失降低 15%。',
  霸王: '所部战力提高 16%，任职城池每季额外恢复 1 士气。',
  富豪: '任职城池金钱产出提高 18%。',
  米道: '任职城池粮草产出提高 18%。',
  名声: '任职城池每季额外恢复 1.5 民心与 1 士气。',
};
export const PUK_SECRET_TRAITS = [
  { id: '飞将', category: '战法', goldCost: 520, renownRequired: 35, summary: '战力 +14%，侧袭额外 +10%' },
  { id: '神算', category: '智谋', goldCost: 520, renownRequired: 35, summary: '主将技冷却 −10 刻，抗士气衰减 15%' },
  { id: '霸王', category: '统御', goldCost: 520, renownRequired: 35, summary: '战力 +16%，守城每季士气 +1' },
  { id: '富豪', category: '财计', goldCost: 520, renownRequired: 35, summary: '任太守时城池金钱产出 +18%' },
  { id: '米道', category: '农政', goldCost: 520, renownRequired: 35, summary: '任太守时城池粮草产出 +18%' },
  { id: '名声', category: '德望', goldCost: 520, renownRequired: 35, summary: '任太守时每季民心 +1.5、士气 +1' },
] as const;
export interface GeneralTraitEffects {
  battlePowerBonus: number;
  flankPowerBonus: number;
  moraleLossReduction: number;
  skillCooldownReduction: number;
  governanceBonus: number;
  orderRecovery: number;
  cityMoraleRecovery: number;
  goldIncomeBonus: number;
  foodIncomeBonus: number;
}
const GENERAL_TRAIT_EFFECTS: Record<string, Partial<GeneralTraitEffects>> = {
  骁勇: { battlePowerBonus: 0.08 },
  坚毅: { moraleLossReduction: 0.15 },
  善战: { battlePowerBonus: 0.04 },
  奇谋: { flankPowerBonus: 0.1 },
  审时: { skillCooldownReduction: 6 },
  善断: { battlePowerBonus: 0.04 },
  勤政: { governanceBonus: 0.08 },
  仁厚: { orderRecovery: 0.5, cityMoraleRecovery: 0.5 },
  善治: { goldIncomeBonus: 0.05, foodIncomeBonus: 0.05 },
  统御: { battlePowerBonus: 0.04 },
  远见: { goldIncomeBonus: 0.05 },
  凝聚: { cityMoraleRecovery: 0.5 },
  飞将: { battlePowerBonus: 0.14, flankPowerBonus: 0.1 },
  神算: { skillCooldownReduction: 10, moraleLossReduction: 0.15 },
  霸王: { battlePowerBonus: 0.16, cityMoraleRecovery: 1 },
  富豪: { goldIncomeBonus: 0.18 },
  米道: { foodIncomeBonus: 0.18 },
  名声: { orderRecovery: 1.5, cityMoraleRecovery: 1 },
};
export function getGeneralTraitEffects(traits: readonly string[]): GeneralTraitEffects {
  const effects: GeneralTraitEffects = {
    battlePowerBonus: 0,
    flankPowerBonus: 0,
    moraleLossReduction: 0,
    skillCooldownReduction: 0,
    governanceBonus: 0,
    orderRecovery: 0,
    cityMoraleRecovery: 0,
    goldIncomeBonus: 0,
    foodIncomeBonus: 0,
  };
  for (const trait of traits) {
    const traitEffects = GENERAL_TRAIT_EFFECTS[trait];
    if (!traitEffects) continue;
    for (const [key, value] of Object.entries(traitEffects) as [keyof GeneralTraitEffects, number][]) {
      effects[key] += value;
    }
  }
  return effects;
}
const ROLE_OVERRIDE: Record<string, Archetype> = {
  '曹操':'warlord','刘备':'warlord','孙权':'warlord','孙坚':'warrior','孙策':'cavalry','关羽':'warrior','张飞':'warrior','吕布':'warrior','赵云':'cavalry','诸葛亮':'strategist','周瑜':'naval','司马懿':'strategist','陆逊':'strategist','张角':'strategist','袁绍':'warlord','袁术':'warlord','董卓':'warlord','孟获':'warrior','祝融':'warrior','黄忠':'warrior','魏延':'warrior','郭嘉':'strategist','荀彧':'governor','鲁肃':'governor','吕蒙':'strategist','法正':'strategist','刘表':'governor','刘璋':'governor','马腾':'cavalry','张辽':'cavalry','甘宁':'naval','太史慈':'warrior','典韦':'warrior','许褚':'warrior','邓艾':'strategist','姜维':'warlord',
};
const clamp = (n: number) => Math.max(25, Math.min(99, n));
export const GENERALS: GeneralDefinition[] = Object.entries(ROSTERS).flatMap(([affinity, names]) => names.map((name, index) => {
  const archetype = ROLE_OVERRIDE[name] ?? ARCHETYPES[(index + name.charCodeAt(0)) % ARCHETYPES.length];
  const base = BASE_STATS[archetype];
  const drift = ((name.charCodeAt(0) * 7 + index * 11) % 17) - 8;
  const [born, died] = BIRTHS[name] ?? [142 + ((index * 13 + name.charCodeAt(0)) % 65), 210 + ((index * 9) % 59)];
  const [skill, skillDescription] = SKILLS[archetype];
  const traitPool = archetype === 'warrior' || archetype === 'cavalry' ? ['骁勇', '坚毅', '善战'] : archetype === 'strategist' ? ['奇谋', '审时', '善断'] : archetype === 'governor' ? ['勤政', '仁厚', '善治'] : ['统御', '远见', '凝聚'];
  return {
    id: `${affinity}-${String(index + 1).padStart(2, '0')}`,
    name,
    affinity: affinity as GeneralAffinity,
    born,
    died,
    archetype,
    stats: { warfare: clamp(base[0] + drift), strategy: clamp(base[1] - drift), governance: clamp(base[2] + (drift % 5)), charisma: clamp(base[3] - (drift % 7)) },
    traits: [traitPool[index % traitPool.length], traitPool[(index + 1) % traitPool.length]],
    skill,
    skillDescription,
  };
}));
export const GENERAL_BY_ID = Object.fromEntries(GENERALS.map((general) => [general.id, general])) as Record<string, GeneralDefinition>;
export const HISTORICAL_GENERAL_NAMES = new Set(GENERALS.map((general) => general.name));
const CANONICAL_GENERAL_ID_BY_NAME = new Map<string, string>();
for (const general of GENERALS) {
  if (!CANONICAL_GENERAL_ID_BY_NAME.has(general.name)) CANONICAL_GENERAL_ID_BY_NAME.set(general.name, general.id);
}

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: 'yellow-turban-184', name: '黄巾烽火', year: 184, era: '中平元年',
    description: '天下动荡，州郡烽烟四起。朝廷、义军与边地势力各据一方。',
    activeFactions: ['han','yellow-turban','gongsun','ma-teng','liu-biao','liu-zhang'],
    holdings: { han:['luoyang','chenliu','xuchang','runan','jianye','wujun'], 'yellow-turban':['ye','nanpi','pingyuan','beihai','puyang','wan'], gongsun:['beiping','ji','xiangping'], 'ma-teng':['wuwei','xiliang','tianshui','changan'], 'liu-biao':['xiangyang','jiangxia','jiangling','changsha'], 'liu-zhang':['chengdu','ziqiong','hanzhong','jiangzhou','yongan'] },
    startingGold: 1050, startingFood: 1850, startingTroops: 4200,
    requiredVictoryCities: ['luoyang', 'ye', 'xuchang', 'xiangyang'],
    objective: '控制洛阳、邺、许昌与襄阳，或统一全境，重整天下秩序。', historicalEvents: ['黄巾起义','州郡募兵']
  },
  {
    id: 'dong-zhuo-190', name: '讨董联盟', year: 190, era: '初平元年',
    description: '诸侯会盟讨伐董卓，联盟的裂痕也正在悄然扩大。',
    activeFactions: ['dong-zhuo','yuan-shao','yuan-shu','cao-wei','shu-han','sun-wu','liu-biao','ma-teng','gongsun'],
    leaders: { 'sun-wu': '孙策' },
    holdings: { 'dong-zhuo':['changan','luoyang','hongnong','tianshui'], 'yuan-shao':['ye','nanpi','pingyuan','beihai','puyang'], 'yuan-shu':['wan','lujiang'], 'cao-wei':['chenliu','xuchang','runan'], 'shu-han':['xuzhou'], 'sun-wu':['jianye','wujun','kuaiji','chaishang'], 'liu-biao':['xiangyang','jiangxia','jiangling'], 'ma-teng':['wuwei','xiliang'], gongsun:['beiping','ji','xiangping'] },
    startingGold: 1200, startingFood: 2050, startingTroops: 4800,
    requiredVictoryCities: ['luoyang', 'ye', 'xuchang'],
    objective: '控制洛阳、邺与许昌，或统一全境，把握联盟瓦解后的机遇建立霸业。', historicalEvents: ['诸侯会盟','迁都长安','联盟离散']
  },
  {
    id: 'guandu-200', name: '官渡对峙', year: 200, era: '建安五年',
    description: '北方两强隔河相望，粮道、军心与盟友都将决定胜负。',
    activeFactions: ['cao-wei','yuan-shao','shu-han','sun-wu','liu-biao','liu-zhang','ma-teng','zhang-lu'],
    holdings: { 'cao-wei':['chenliu','xuchang','luoyang','hongnong','runan'], 'yuan-shao':['ye','nanpi','pingyuan','beihai','puyang','jinyang','beiping','ji','xiangping'], 'shu-han':['xuzhou'], 'sun-wu':['jianye','wujun','kuaiji','chaishang','lujiang'], 'liu-biao':['xiangyang','jiangxia','jiangling','wan'], 'liu-zhang':['chengdu','ziqiong','jiangzhou','yongan'], 'ma-teng':['wuwei','xiliang','tianshui'], 'zhang-lu':['hanzhong','nanzheng'] },
    startingGold: 1450, startingFood: 2400, startingTroops: 5600,
    requiredVictoryCities: ['ye', 'xuchang', 'luoyang'],
    objective: '控制邺、许昌与洛阳，争夺北方霸权；统一全境同样可取胜。', historicalEvents: ['官渡之战','乌巢粮仓','荆州归属']
  },
  {
    id: 'red-cliffs-208', name: '赤壁风云', year: 208, era: '建安十三年',
    description: '北军南下，长江成为天下格局的分界。联合还是独战，由你抉择。',
    activeFactions: ['cao-wei','shu-han','sun-wu','liu-biao','liu-zhang','ma-teng','zhang-lu'],
    holdings: { 'cao-wei':['luoyang','changan','hongnong','chenliu','xuchang','runan','wan','puyang','ye','nanpi','pingyuan','beihai','jinyang'], 'shu-han':['jiangling'], 'sun-wu':['jianye','wujun','kuaiji','chaishang','lujiang','shouchun'], 'liu-biao':['xiangyang','jiangxia'], 'liu-zhang':['chengdu','ziqiong','jiangzhou','yongan','wuling','changsha','lingling','guiyang'], 'ma-teng':['wuwei','xiliang','tianshui'], 'zhang-lu':['hanzhong','nanzheng','shangyong'] },
    startingGold: 1500, startingFood: 2600, startingTroops: 6200,
    requiredVictoryCities: ['jiangling', 'jiangxia', 'jianye'],
    objective: '控制江陵、江夏与建业，掌握长江防线与荆州要冲；统一全境同样可取胜。', historicalEvents: ['曹军南下','孙刘联盟','赤壁之战']
  },
  {
    id: 'three-kingdoms-214', name: '三分天下', year: 214, era: '建安十九年',
    description: '魏、蜀、吴鼎足而立，汉中与荆州的得失牵动全局。',
    activeFactions: ['cao-wei','shu-han','sun-wu','zhang-lu'],
    holdings: { 'cao-wei':['luoyang','changan','hongnong','chenliu','xuchang','runan','wan','puyang','ye','nanpi','pingyuan','beihai','jinyang','beiping','ji','xiangping','wuwei','xiliang','tianshui','shouchun','xuzhou'], 'shu-han':['chengdu','ziqiong','yongan','jiangzhou','jiangling','xiangyang','wuling','lingling','changsha'], 'sun-wu':['jianye','wujun','kuaiji','chaishang','lujiang','jiangxia','guiyang'], 'zhang-lu':['hanzhong','nanzheng','shangyong','jianning','yunnan'] },
    startingGold: 1650, startingFood: 2750, startingTroops: 6800,
    requiredVictoryCities: ['hanzhong', 'xiangyang', 'jiangling'],
    objective: '控制汉中、襄阳与江陵，掌握魏蜀吴交锋要冲；统一全境同样可取胜。', historicalEvents: ['汉中争夺','荆州风云','南中动乱']
  },
  {
    id: 'yiling-221', name: '夷陵烽烟', year: 221, era: '章武元年',
    description: '刘备兴兵东征，孙权据江陵固守，曹丕正观望荆州战局。',
    activeFactions: ['cao-wei','shu-han','sun-wu'],
    leaders: { 'cao-wei': '曹丕' },
    holdings: {
      'cao-wei': ['beiping','ji','xiangping','nanpi','ye','jinyang','pingyuan','beihai','luoyang','changan','hongnong','xuchang','chenliu','puyang','runan','wan','wuwei','xiliang','tianshui','xuzhou','shouchun','xiangyang'],
      'shu-han': ['chengdu','ziqiong','hanzhong','nanzheng','shangyong','yongan','jiangzhou','jianning','yunnan'],
      'sun-wu': ['jianye','wujun','kuaiji','lujiang','chaishang','jiangxia','jiangling','changsha','wuling','lingling','guiyang'],
    },
    startingGold: 1550, startingFood: 2550, startingTroops: 6000,
    requiredVictoryCities: ['yongan', 'jiangling', 'xiangyang'],
    objective: '控制永安、江陵与襄阳，争夺荆州主动权；统一全境同样可取胜。',
    historicalEvents: ['伐吴诏令','夷陵决战','永安撤军'],
  },
];

export function getScenario(id: string): ScenarioDefinition | undefined {
  return SCENARIOS.find((scenario) => scenario.id === id);
}
export function getScenarioLeader(scenario: ScenarioDefinition, faction: FactionId): GeneralDefinition | undefined {
  const name = scenario.leaders?.[faction] ?? FACTIONS.find((item) => item.id === faction)?.leader;
  return GENERALS.find((general) => general.name === name && general.affinity === faction);
}

export function isCanonicalGeneral(general: GeneralDefinition): boolean {
  if (general.id.startsWith('custom-')) return true;
  return CANONICAL_GENERAL_ID_BY_NAME.get(general.name) === general.id;
}

export function isGeneralAvailable(general: GeneralDefinition, year: number): boolean {
  return isCanonicalGeneral(general) && general.born <= year && general.died >= year;
}

export function getGeneralRoster(faction: FactionId, year: number, scenario?: ScenarioDefinition): GeneralDefinition[] {
  const roster = GENERALS.filter((general) => general.affinity === faction && isGeneralAvailable(general, year));
  const leader = scenario ? getScenarioLeader(scenario, faction) : undefined;
  if (!leader || !isGeneralAvailable(leader, year)) return roster;
  return [leader, ...roster.filter((general) => general.id !== leader.id)];
}

export interface TreasureDefinition {
  id: string;
  name: string;
  glyph: string;
  category: '神兵' | '名马' | '兵书' | '传世重宝';
  stats: Partial<Record<'warfare' | 'strategy' | 'governance' | 'charisma', number>>;
  summary: string;
}

export const TREASURES: readonly TreasureDefinition[] = [
  { id: 'fangtian', name: '方天画戟', glyph: '戟', category: '神兵', stats: { warfare: 8 }, summary: '武力 +8；战场突击战力额外 +10%。' },
  { id: 'qinglong', name: '青龙偃月刀', glyph: '刀', category: '神兵', stats: { warfare: 7 }, summary: '武力 +7；阵前单挑胜算大幅提升。' },
  { id: 'zhangba', name: '丈八蛇矛', glyph: '矛', category: '神兵', stats: { warfare: 6 }, summary: '武力 +6；率精锐枪兵作战时额外破阵。' },
  { id: 'chitu', name: '赤兔马', glyph: '马', category: '名马', stats: { warfare: 5 }, summary: '武力 +5；战败溃散时免于被俘且伤势减半。' },
  { id: 'dilu', name: '的卢马', glyph: '卢', category: '名马', stats: { charisma: 5 }, summary: '魅力 +5；主将溃败时免于被俘。' },
  { id: 'sunzi', name: '孙子兵法', glyph: '法', category: '兵书', stats: { strategy: 8 }, summary: '智力 +8；主将战法冷却缩短 6 刻。' },
  { id: 'mengde', name: '孟德新书', glyph: '书', category: '兵书', stats: { strategy: 7 }, summary: '智力 +7；统率大军更稳健，强化军谋判断。' },
  { id: 'taiping', name: '太平要术', glyph: '术', category: '兵书', stats: { strategy: 6 }, summary: '智力 +6；施展计略成功率 +10%。' },
  { id: 'dunjia', name: '遁甲天书', glyph: '甲', category: '兵书', stats: { strategy: 6 }, summary: '智力 +6；战场奇策杀伤力额外 +15%。' },
  { id: 'qingnang', name: '青囊书', glyph: '医', category: '传世重宝', stats: { governance: 6 }, summary: '政务 +6；每季额外恢复 8 点伤势。' },
  { id: 'shanhai', name: '山海经', glyph: '经', category: '传世重宝', stats: { governance: 7 }, summary: '政务 +7；任太守时每季城池繁荣额外 +1.0。' },
  { id: 'yuxi', name: '传国玉玺', glyph: '玺', category: '传世重宝', stats: { charisma: 10 }, summary: '魅力 +10；每季势力声望 +18，战俘劝降率 +15%。' },
];

export const TREASURE_BY_ID = Object.fromEntries(TREASURES.map((item) => [item.id, item])) as Record<string, TreasureDefinition>;

export const SEASONAL_POETICS = ['春霖润野', '夏炎烁金', '秋熟丰穰', '冬凛凝霜'] as const;

export const CITY_LANDMARKS: Partial<Record<string, { seal: string; verse: string }>> = {
  luoyang: { seal: '帝都胜迹', verse: '伊阙龙门映嵩岳，洛水清波贯神州。' },
  changan: { seal: '关中重镇', verse: '秦岭云横护函谷，八水绕城定雍岐。' },
  xuchang: { seal: '颍川霸基', verse: '许下屯田千顷绿，颍水清风待风云。' },
  ye: { seal: '铜雀霜台', verse: '漳河流水连邺城，高台秋风望九州。' },
  chengdu: { seal: '天府锦官', verse: '锦江春色来天地，玉垒浮云变古今。' },
  jianye: { seal: '虎踞龙盘', verse: '钟山龙盘石城虎踞，江天锁钥控东南。' },
  xiangyang: { seal: '荆襄屏翰', verse: '汉水横流接岘山，铁城扼守九省咽喉。' },
  jiangling: { seal: '南郡江津', verse: '大江东下通吴会，北顾荆襄控上游。' },
  chaishang: { seal: '鄱阳水寨', verse: '庐山烟雨连蠡泽，舳舻千里蔽沧波。' },
  hanzhong: { seal: '天汉咽喉', verse: '米仓蜀道连秦岭，南郑雄关锁益梁。' },
  xuzhou: { seal: '彭城古风', verse: '泗水汴流汇下邳，千古霸王起兵处。' },
  xiliang: { seal: '凉州铁马', verse: '祁连雪照金城道，西风牧马雁门秋。' },
  beiping: { seal: '卢龙古塞', verse: '燕山苍莽接辽海，白马义从护北疆。' },
  yunnan: { seal: '彩云古道', verse: '洱海苍山云雾深，藤甲奇兵隐翠微。' },
  hongnong: { seal: '函谷雄关', verse: '一夫当关万夫莫，桃林险隘扼东都。' },
  shouchun: { seal: '淮南都会', verse: '芍陂千秋润肥水，八公草木皆兵影。' },
};
