import type { CampaignEffect } from '../engine/types';

export type HistoricalEventChoiceId = 'relief' | 'mobilize' | 'diplomacy';
export type HistoricalEventProfileId =
  | 'standard'
  | 'yellow-turban-uprising'
  | 'prefect-recruitment'
  | 'lords-coalition'
  | 'move-to-changan'
  | 'alliance-fracture'
  | 'guandu'
  | 'ucha-granary'
  | 'jingzhou-settlement'
  | 'cao-southward'
  | 'sun-liu-alliance'
  | 'red-cliffs'
  | 'hanzhong-campaign'
  | 'jingzhou-turmoil'
  | 'nanman-revolt'
  | 'edict-against-wu'
  | 'yiling-campaign'
  | 'yongan-retreat';

export interface HistoricalEventChoiceContent {
  id: HistoricalEventChoiceId;
  label: string;
  description: string;
}

export interface HistoricalEventProfile {
  id: HistoricalEventProfileId;
  description: string;
  choices: HistoricalEventChoiceContent[];
  effects: {
    relief: { food: number; order: number; renown: number };
    mobilize: { troops: number; morale: number; fort: number };
    diplomacy: { relation: number; renown: number };
  };
  aftermath?: Partial<Record<HistoricalEventChoiceId, Omit<CampaignEffect, 'id' | 'sourceEventId' | 'factionId' | 'remainingSeasons' | 'cityIds'> & {
    durationSeasons: number;
    target: 'faction' | 'selected-city' | 'owned-river-cities' | 'all-owned-cities';
  }>>;
}

const DEFAULT_CHOICES: HistoricalEventChoiceContent[] = [
  { id: 'relief', label: '赈济屯粮', description: '花费 180 金，增加 300 粮草，并提升各城民心。' },
  { id: 'mobilize', label: '整军备战', description: '花费 260 粮草，为指定己方城池增兵 450 人。' },
  { id: 'diplomacy', label: '修好诸侯', description: '花费 240 金，与所有仍在局势中的势力改善关系。' },
];

export const DEFAULT_HISTORICAL_EVENT_PROFILE: HistoricalEventProfile = {
  id: 'standard',
  description: '',
  choices: DEFAULT_CHOICES,
  effects: {
    relief: { food: 300, order: 3, renown: 1 },
    mobilize: { troops: 450, morale: 6, fort: 0 },
    diplomacy: { relation: 6, renown: 3 },
  },
};

const profile = (
  id: HistoricalEventProfileId,
  description: string,
  choices: [string, string, string],
  details: [string, string, string],
  effects: HistoricalEventProfile['effects'],
  aftermath?: HistoricalEventProfile['aftermath'],
): HistoricalEventProfile => ({
  id,
  description,
  choices: choices.map((label, index) => ({
    id: (['relief', 'mobilize', 'diplomacy'] as const)[index],
    label,
    description: details[index],
  })),
  effects,
  ...(aftermath ? { aftermath } : {}),
});

export const HISTORICAL_EVENT_PROFILES_BY_TITLE: Record<string, HistoricalEventProfile> = {
  '黄巾起义': profile('yellow-turban-uprising', '黄巾军揭竿而起，州郡流民与城防同时承压。朝廷如何安民、用兵和招抚，将影响各方响应。',
    ['赈济流民', '平乱募兵', '招抚渠帅'],
    ['花费 180 金筹粮赈济，各城秩序额外提升。', '花费 260 粮草，为指定城池增兵 600 人。', '花费 240 金改善诸侯关系，争取地方响应。'],
    { relief: { food: 300, order: 5, renown: 1 }, mobilize: { troops: 600, morale: 6, fort: 0 }, diplomacy: { relation: 12, renown: 3 } }),
  '州郡募兵': profile('prefect-recruitment', '州郡各自招募义勇，地方军力迅速增长。调度钱粮、扩充守备或联络邻镇，都会改变势力的后续准备。',
    ['筹集军粮', '州郡扩军', '联络邻镇'],
    ['花费 180 金筹粮，额外储备 500 粮草。', '花费 260 粮草，为指定城池增兵 650 人。', '花费 240 金改善诸侯关系，协调边境防务。'],
    { relief: { food: 500, order: 3, renown: 1 }, mobilize: { troops: 650, morale: 6, fort: 0 }, diplomacy: { relation: 14, renown: 3 } }),
  '诸侯会盟': profile('lords-coalition', '讨董诸侯会于酸枣，盟誓声势浩大，各家却各有打算。犒赏军队、集中兵力或经营盟约，皆可争取主动。',
    ['犒赏盟军', '整军会师', '缔结盟书'],
    ['花费 180 金筹粮犒军，并稳定各城秩序。', '花费 260 粮草，为指定城池增兵 550 人。', '花费 240 金改善诸侯关系，巩固会盟声势。'],
    { relief: { food: 300, order: 4, renown: 2 }, mobilize: { troops: 550, morale: 8, fort: 0 }, diplomacy: { relation: 16, renown: 5 } }),
  '迁都长安': profile('move-to-changan', '天子西迁长安，关中成为朝廷新屏障。安置百姓、加固据点或劝和关东诸侯，都将影响新都周边局势。',
    ['安置百姓', '加固关中', '劝和关东'],
    ['花费 180 金赈济，各城秩序额外提升。', '花费 260 粮草，为指定城池增兵 450 人并加固一级城防。', '花费 240 金改善诸侯关系，缓和关东战事。'],
    { relief: { food: 300, order: 5, renown: 1 }, mobilize: { troops: 450, morale: 6, fort: 1 }, diplomacy: { relation: 14, renown: 3 } }),
  '联盟离散': profile('alliance-fracture', '讨董联盟渐生嫌隙，盟友各自盘算进退。收拢军需、重整阵势或争取新的盟友，会影响接下来的战线。',
    ['收拢粮秣', '重整军阵', '争取盟友'],
    ['花费 180 金筹粮，额外储备 500 粮草。', '花费 260 粮草，为指定城池增兵 550 人。', '花费 240 金改善诸侯关系，额外争取声援。'],
    { relief: { food: 500, order: 3, renown: 1 }, mobilize: { troops: 550, morale: 7, fort: 0 }, diplomacy: { relation: 18, renown: 5 } }),
  '官渡之战': profile('guandu', '曹操与袁绍隔官渡相持，粮道、渡口与援军关系战局。你可以积粮固守、加派守军或遣使求援。',
    ['坚壁积粮', '坚守渡口', '遣使求援'],
    ['花费 180 金筹粮，额外储备 550 粮草。', '花费 260 粮草，为指定城池增兵 600 人。', '花费 240 金改善诸侯关系，寻求外援。'],
    { relief: { food: 550, order: 3, renown: 1 }, mobilize: { troops: 600, morale: 8, fort: 0 }, diplomacy: { relation: 14, renown: 4 } }),
  '乌巢粮仓': profile('ucha-granary', '官渡战线相持不下，乌巢粮仓牵动两军命脉。稳住储粮、护送粮车或联络诸侯，都会影响本季的战略部署。',
    ['稳住军粮', '护送粮车', '联络诸侯'],
    ['花费 180 金筹措额外 650 粮草，并安抚各城民心。此后 3 季，每季再获得 120 粮草。', '花费 260 粮草，为指定城池增兵 650 人并鼓舞军心，该城 3 季内更善于守城。', '花费 240 金改善各方关系，争取更多外援。'],
    { relief: { food: 650, order: 3, renown: 1 }, mobilize: { troops: 650, morale: 8, fort: 0 }, diplomacy: { relation: 12, renown: 4 } },
    {
      relief: { title: '乌巢转运粮道', description: '粮车与仓储调度仍在发挥作用，每季补入 120 粮草。', kind: 'food-income', amount: 120, durationSeasons: 3, target: 'faction' },
      mobilize: { title: '粮仓护卫部署', description: '指定城池的守军熟悉了护粮与拒袭部署，守城战力提高 14%。', kind: 'defense-power', amount: 0.14, durationSeasons: 3, target: 'selected-city' },
    }),
  '荆州归属': profile('jingzhou-settlement', '荆州牧守与士族去向未定，江汉诸城成为各方争取的要地。安抚地方、派军驻防或说合诸侯，可能左右荆州归属。',
    ['安抚荆襄', '派军驻防', '说合荆州'],
    ['花费 180 金赈济，各城秩序额外提升。', '花费 260 粮草，为指定城池增兵 600 人。', '花费 240 金改善诸侯关系，扩大政治支持。'],
    { relief: { food: 300, order: 4, renown: 1 }, mobilize: { troops: 600, morale: 7, fort: 0 }, diplomacy: { relation: 16, renown: 4 } }),
  '曹军南下': profile('cao-southward', '曹军大举南下，长江防线与舟师粮道受到考验。征集舟粮、加固江防或联络江东，将决定如何应对南征。',
    ['征集舟粮', '巩固江防', '联络江东'],
    ['花费 180 金筹粮，额外储备 500 粮草。', '花费 260 粮草，为指定城池增兵 650 人。', '花费 240 金改善诸侯关系，寻求江上协作。'],
    { relief: { food: 500, order: 3, renown: 1 }, mobilize: { troops: 650, morale: 8, fort: 0 }, diplomacy: { relation: 14, renown: 4 } }),
  '孙刘联盟': profile('sun-liu-alliance', '孙刘两家共议抗曹，联盟能否持久取决于粮秣、协同与互信。你可以互济军需、操练军队或巩固盟约。',
    ['军需互济', '协同操练', '巩固盟约'],
    ['花费 180 金筹粮，额外储备 500 粮草。', '花费 260 粮草，为指定城池增兵 550 人。', '花费 240 金改善诸侯关系，强化联盟声望。'],
    { relief: { food: 500, order: 3, renown: 1 }, mobilize: { troops: 550, morale: 8, fort: 0 }, diplomacy: { relation: 18, renown: 5 } }),
  '赤壁之战': profile('red-cliffs', '北军压境，长江风势与水战部署将决定赤壁胜负。筹办舟师粮秣、训练江防或联络诸侯，都能强化你的应战准备。',
    ['筹办水军粮秣', '训练江防', '联络诸侯'],
    ['花费 180 金筹粮，额外储备 600 粮草；水军补给线随后 2 季每季再补 90 粮草。', '花费 260 粮草，为指定城池增兵 700 人并鼓舞军心；3 季内己方江河城池守城战力提高 18%，若尚未控制江河城池则改为加固部署城池。', '花费 240 金改善诸侯关系，争取共抗强敌。'],
    { relief: { food: 600, order: 3, renown: 2 }, mobilize: { troops: 700, morale: 8, fort: 0 }, diplomacy: { relation: 16, renown: 5 } },
    {
      relief: { title: '赤壁舟师补给线', description: '水军粮船持续沿江转运，每季补入 90 粮草。', kind: 'food-income', amount: 90, durationSeasons: 2, target: 'faction' },
      mobilize: { title: '长江水寨操练', description: '江河城池的守军熟悉舟师协同，守城战力提高 18%；若尚未控制江河城池，则加固部署城池的守军。', kind: 'defense-power', amount: 0.18, durationSeasons: 3, target: 'owned-river-cities' },
    }),
  '汉中争夺': profile('hanzhong-campaign', '汉中山道与关隘成为魏蜀争夺焦点。安抚山民、增援前线或修好关陇诸侯，将影响粮道和要塞防守。',
    ['安抚山民', '增援汉中', '修好关陇'],
    ['花费 180 金赈济，各城秩序额外提升。', '花费 260 粮草，为指定城池增兵 600 人。', '花费 240 金改善诸侯关系，稳定西线。'],
    { relief: { food: 300, order: 5, renown: 1 }, mobilize: { troops: 600, morale: 8, fort: 0 }, diplomacy: { relation: 14, renown: 4 } }),
  '荆州风云': profile('jingzhou-turmoil', '荆州易手与联盟变化牵动江汉三方。安置流民、增援荆襄或调停争端，都将影响前线秩序。',
    ['安置流民', '增援荆襄', '调停三方'],
    ['花费 180 金赈济，各城秩序额外提升。', '花费 260 粮草，为指定城池增兵 600 人。', '花费 240 金改善诸侯关系，降低孤立风险。'],
    { relief: { food: 300, order: 4, renown: 1 }, mobilize: { troops: 600, morale: 8, fort: 0 }, diplomacy: { relation: 16, renown: 4 } }),
  '南中动乱': profile('nanman-revolt', '南中部族因征调与边地纷争而动荡。赈济、出兵或抚纳部族，将决定山地诸城能否安定。',
    ['赈济部族', '讨伐叛军', '抚纳夷众'],
    ['花费 180 金赈济，各城秩序额外提升。', '花费 260 粮草，为指定城池增兵 550 人并鼓舞军心。', '花费 240 金改善诸侯关系，争取边地支持。'],
    { relief: { food: 300, order: 6, renown: 2 }, mobilize: { troops: 550, morale: 8, fort: 0 }, diplomacy: { relation: 14, renown: 5 } }),
  '伐吴诏令': profile('edict-against-wu', '伐吴诏令下达，军需筹备与魏军态度影响东征胜算。你可以整备粮草、编练军队或遣使联络魏廷。',
    ['整备粮草', '编练伐吴军', '联络魏军'],
    ['花费 180 金筹粮，额外储备 500 粮草。', '花费 260 粮草，为指定城池增兵 650 人。', '花费 240 金改善诸侯关系，争取盟军协助。'],
    { relief: { food: 500, order: 3, renown: 1 }, mobilize: { troops: 650, morale: 8, fort: 0 }, diplomacy: { relation: 14, renown: 4 } }),
  '夷陵决战': profile('yiling-campaign', '夷陵战火延烧，东征军疲惫，江陵与永安的归属牵动后方。抚恤、再整军或求援荆州，都要承担不同代价。',
    ['抚恤败军', '再整东征军', '求援荆州'],
    ['花费 180 金赈济，各城秩序额外提升；此后 3 季，己方各城每季额外恢复 2 点秩序。', '花费 260 粮草，为指定城池增兵 700 人并鼓舞军心，该城 3 季内守城战力提高 16%。', '花费 240 金改善诸侯关系，争取外援。'],
    { relief: { food: 300, order: 4, renown: 2 }, mobilize: { troops: 700, morale: 9, fort: 0 }, diplomacy: { relation: 14, renown: 4 } },
    {
      relief: { title: '夷陵战后抚恤', description: '抚恤与安置仍在稳定民心，己方各城每季额外恢复 2 点秩序。', kind: 'order-recovery', amount: 2, durationSeasons: 3, target: 'all-owned-cities' },
      mobilize: { title: '夷陵前线工事', description: '指定城池的防线与营垒已加固，守城战力提高 16%。', kind: 'defense-power', amount: 0.16, durationSeasons: 3, target: 'selected-city' },
    }),
  '永安撤军': profile('yongan-retreat', '永安撤军后，峡江防线与退军安置成为急务。赈济退军、增援永安或议定停兵，都可能改变下一阶段的边境稳定。',
    ['安置退军', '增援永安', '议定停兵'],
    ['花费 180 金筹粮，额外储备 500 粮草。', '花费 260 粮草，为指定城池增兵 550 人并鼓舞军心。', '花费 240 金改善诸侯关系，争取停战空间。'],
    { relief: { food: 500, order: 3, renown: 1 }, mobilize: { troops: 550, morale: 8, fort: 0 }, diplomacy: { relation: 16, renown: 4 } }),
};

export const HISTORICAL_EVENT_PROFILES_BY_ID = Object.fromEntries(
  [DEFAULT_HISTORICAL_EVENT_PROFILE, ...Object.values(HISTORICAL_EVENT_PROFILES_BY_TITLE)].map((item) => [item.id, item]),
) as Record<HistoricalEventProfileId, HistoricalEventProfile>;

export function isHistoricalEventProfileId(value: unknown): value is HistoricalEventProfileId {
  return typeof value === 'string' && Object.hasOwn(HISTORICAL_EVENT_PROFILES_BY_ID, value);
}
