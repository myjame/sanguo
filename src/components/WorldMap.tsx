import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent } from 'react';
import { CITIES, CITY_LANDMARKS, FACTIONS, SCENARIOS, type CityDefinition } from '../data/content';
import { getGeneral, MAX_SIEGE_PRESSURE } from '../engine/engine';
import { CITY_SPECIALTIES, SEASONS, type CityState, type GameState } from '../engine/types';
import campaignMap from '../assets/strategic-map.svg';
import { isMapFocusVisible, MAP_HEIGHT, MAP_WIDTH, MAX_MAP_ZOOM, MIN_MAP_ZOOM, projectCity, useMapCamera, type MapFocusPlacement } from './map-camera';
import { MapCityMenu, type MapCityAction, type MapCityMenuAnchor, type MapCityOrder, type MapCityOrders, type MapSecondaryOrders } from './MapCityMenu';

interface WorldMapProps {
  state: GameState;
  onSelect: (cityId: string) => void;
  cityOrders?: MapCityOrders;
  secondaryOrders?: MapSecondaryOrders;
  onCityAction?: (action: MapCityAction, cityId: string) => void;
}
interface MapCityHover { cityId: string; clientX: number; clientY: number }

const CITY_DEFINITIONS_BY_ID = new Map(CITIES.map((city) => [city.id, city]));
const CITY_NEIGHBOR_SETS = new Map(CITIES.map((city) => [city.id, new Set(city.neighbors)]));
const EMPTY_CITY_ORDERS: MapCityOrders = new Map();
const EMPTY_SECONDARY_ORDERS: MapSecondaryOrders = new Map();
const FACTIONS_BY_ID = new Map(FACTIONS.map((faction) => [faction.id, faction]));
const SCENARIO_OBJECTIVE_CITY_IDS = new Map(SCENARIOS.map((scenario) => [scenario.id, new Set(scenario.requiredVictoryCities)]));
const NO_OBJECTIVE_CITY_IDS = new Set<string>();
const MAP_ZOOM_STEP = 0.15;
const MAP_TAP_RADIUS = 24;
const MAP_TROOP_LABEL_ZOOM = 1.3;
const MAP_CITY_TOOLTIP_INSET = 8;
const MAP_CITY_TOOLTIP_GAP = 12;
const TERRAIN_LABELS: Record<(typeof CITIES)[number]['terrain'], string> = {
  plain: '平原',
  mountain: '山地',
  river: '江河',
  coast: '沿海',
  pass: '关隘',
};
const MAP_OVERLAY_TIERS = [
  { tier: 'low', name: '低档', radius: 1.15 },
  { tier: 'medium', name: '中档', radius: 1.45 },
  { tier: 'high', name: '高档', radius: 1.75 },
] as const;
const MAP_OVERLAY_NUMBER_FORMAT = new Intl.NumberFormat('zh-CN');

function defineMapDataLayer(label: string, unit: string, mediumMin: number, highMin: number) {
  const { format } = MAP_OVERLAY_NUMBER_FORMAT;
  const range = (start: number, end: number) => `${format(start)} 至 ${format(end)}${unit}`;
  const highRange = `${format(highMin)}${unit}${unit ? '' : ' '}及以上`;
  const ranges = [range(0, mediumMin - 1), range(mediumMin, highMin - 1), highRange];
  const legend = MAP_OVERLAY_TIERS.map(({ tier, name }, index) => ({ tier, name, range: ranges[index] }));
  const description = `${label}图层。颜色和标记大小表示档位，标记越大，数值越高。${legend.map((entry) => `${entry.name} ${entry.range}`).join('，')}。`;
  return { label, mediumMin, highMin, legend, description };
}

const MAP_DATA_LAYERS = {
  troops: defineMapDataLayer('兵力', ' 人', 3_000, 10_000),
  order: defineMapDataLayer('民心', '', 40, 70),
  fort: defineMapDataLayer('城防', ' 级', 2, 5),
  prosperity: defineMapDataLayer('繁荣', '%', 55, 80),
};
type MapOverlayMode = 'faction' | keyof typeof MAP_DATA_LAYERS;
const FACTION_OVERLAY_DESCRIPTION = '势力图层按归属着色，点选我方、其他势力或中立城池的图例可突出其领地，再点取消。';

function getHoldings(state: GameState) {
  const counts = new Map<CityState['owner'], number>();
  for (const { id } of CITIES) {
    const { owner } = state.cities[id];
    counts.set(owner, (counts.get(owner) ?? 0) + 1);
  }
  return [...counts].map(([owner, count]) => {
    const faction = owner ? FACTIONS_BY_ID.get(owner) : undefined;
    return { owner, count, name: faction?.name ?? '中立', color: faction?.color ?? '#7b7569' };
  }).sort((a, b) => Number(b.owner === state.playerFaction) - Number(a.owner === state.playerFaction) || b.count - a.count);
}
const CITY_LABEL_OFFSETS_X = new Map([
  ['wuling', 1.5],
  ['yongan', -1.5],
  ['lujiang', 2.2],
  ['chaishang', -2.2],
  ['wan', 1.5],
  ['shangyong', -1.5],
  ['hanzhong', -2],
]);
const MAP_ROADS = CITIES.flatMap((city) => city.neighbors
  .filter((neighbor) => city.id < neighbor)
  .map((neighbor) => ({ key: `${city.id}-${neighbor}`, a: city, b: CITY_DEFINITIONS_BY_ID.get(neighbor)! })));
const MAP_DIRECTIONS = [
  { key: 'ArrowUp', dx: 0, dy: -1 },
  { key: 'ArrowRight', dx: 1, dy: 0 },
  { key: 'ArrowDown', dx: 0, dy: 1 },
  { key: 'ArrowLeft', dx: -1, dy: 0 },
] as const;
type MapDirectionKey = (typeof MAP_DIRECTIONS)[number]['key'];

function getVisibleFocusCityId(focusedCityId: string, view: { x: number; y: number; width: number; height: number }) {
  const focusedCity = CITY_DEFINITIONS_BY_ID.get(focusedCityId);
  if (focusedCity && isMapFocusVisible(projectCity(focusedCity), view)) return focusedCityId;

  const centerX = view.x + view.width / 2;
  const centerY = view.y + view.height / 2;
  let nearestCityId: string | undefined;
  let nearestDistanceSquared = Infinity;
  for (const city of CITIES) {
    const point = projectCity(city);
    if (!isMapFocusVisible(point, view)) continue;

    const offsetX = point.x - centerX;
    const offsetY = point.y - centerY;
    const distanceSquared = offsetX * offsetX + offsetY * offsetY;
    if (distanceSquared < nearestDistanceSquared) {
      nearestCityId = city.id;
      nearestDistanceSquared = distanceSquared;
    }
  }
  return nearestCityId ?? focusedCityId;
}

function getTooltipOffset(anchor: number, mapSize: number, cardSize: number) {
  const start = MAP_CITY_TOOLTIP_INSET;
  const end = Math.max(start, mapSize - cardSize - start);
  const after = anchor + MAP_CITY_TOOLTIP_GAP;
  const before = anchor - cardSize - MAP_CITY_TOOLTIP_GAP;
  if (after <= end) return Math.max(start, after);
  if (before >= start) return Math.min(end, before);
  return anchor < mapSize / 2 ? end : start;
}

function getCityOverlayStyle(mode: MapOverlayMode, city: Pick<CityState, keyof typeof MAP_DATA_LAYERS>, selected: boolean) {
  if (mode === 'faction') return { className: '', markerRadius: selected ? 1.75 : 1.35, tierName: '' };

  const { mediumMin, highMin } = MAP_DATA_LAYERS[mode];
  // Match the rounded values shown on the map, including fractional public order.
  const value = Math.round(city[mode]);
  const [low, medium, high] = MAP_OVERLAY_TIERS;
  const { tier, name, radius } = value < mediumMin ? low : value < highMin ? medium : high;
  return { className: `map-overlay-${mode}-${tier}`, markerRadius: radius + (selected ? 0.15 : 0), tierName: name };
}

function areMapOrdersEqual<T extends string>(previous: ReadonlyMap<string, T>, next: ReadonlyMap<string, T>) {
  if (previous === next) return true;
  if (previous.size !== next.size) return false;
  for (const [cityId, order] of previous) {
    if (next.get(cityId) !== order) return false;
  }
  return true;
}

function CityMapTooltip({ state, hover, onDismiss }: {
  state: GameState;
  hover: MapCityHover;
  onDismiss: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const definition = CITY_DEFINITIONS_BY_ID.get(hover.cityId);
  const city = state.cities[hover.cityId];

  useLayoutEffect(() => {
    const card = cardRef.current;
    const canvas = card?.parentElement;
    if (!card || !canvas) return;

    const positionCard = () => {
      const bounds = canvas.getBoundingClientRect();
      const left = getTooltipOffset(hover.clientX - bounds.left, bounds.width, card.offsetWidth);
      const top = getTooltipOffset(hover.clientY - bounds.top, bounds.height, card.offsetHeight);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    };
    positionCard();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(positionCard);
    observer.observe(card);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [hover]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  if (!definition || !city) return null;
  const faction = city.owner ? FACTIONS_BY_ID.get(city.owner) : undefined;
  const governorName = city.governorId ? getGeneral(city.governorId)?.name ?? '暂无' : '暂无';
  const landmark = CITY_LANDMARKS[hover.cityId];

  return <div ref={cardRef} className="map-city-tooltip" aria-hidden="true">
    <div className="map-city-tooltip-heading"><b>{definition.name}</b><small>{landmark?.seal ?? definition.region}</small></div>
    <p>{faction?.name ?? '中立'} · {TERRAIN_LABELS[definition.terrain]}</p>
    {landmark && <p className="map-city-tooltip-verse">{landmark.verse}</p>}
    <dl>
      <div><dt>驻军</dt><dd>{Math.round(city.troops).toLocaleString()} 人</dd></div>
      <div><dt>士气</dt><dd>{Math.round(city.morale)}</dd></div>
      <div><dt>民心</dt><dd>{Math.round(city.order)}</dd></div>
      <div><dt>城防</dt><dd>{city.fort} 级</dd></div>
      <div><dt>繁荣</dt><dd>{Math.round(city.prosperity)}%</dd></div>
      <div><dt>太守</dt><dd>{governorName}</dd></div>
      {city.specialty && <div><dt>督府</dt><dd>{CITY_SPECIALTIES[city.specialty].name}</dd></div>}
      {city.siege > 0 && <div className="map-city-tooltip-siege"><dt>围城压力</dt><dd>{city.siege}/{MAX_SIEGE_PRESSURE}</dd></div>}
    </dl>
  </div>;
}

function findNearestCityInDirection(origin: (typeof CITIES)[number], dx: number, dy: number) {
  let nearestCityId: string | undefined;
  let nearestScore = Infinity;
  const originPoint = projectCity(origin);
  for (const candidate of CITIES) {
    const candidatePoint = projectCity(candidate);
    const offsetX = candidatePoint.x - originPoint.x;
    const offsetY = candidatePoint.y - originPoint.y;
    const forward = offsetX * dx + offsetY * dy;
    if (forward <= 0) continue;

    const sideways = Math.abs(offsetX * dy - offsetY * dx);
    const score = forward + sideways * 1.7;
    if (score < nearestScore) {
      nearestCityId = candidate.id;
      nearestScore = score;
    }
  }
  return nearestCityId;
}

const MAP_DIRECTIONAL_NEIGHBORS = new Map<string, Partial<Record<MapDirectionKey, string>>>(
  CITIES.map((origin) => [origin.id, Object.fromEntries(
    MAP_DIRECTIONS.map(({ key, dx, dy }) => [key, findNearestCityInDirection(origin, dx, dy)]),
  ) as Partial<Record<MapDirectionKey, string>>]),
);

function areWorldMapPropsEqual(previous: WorldMapProps, next: WorldMapProps) {
  if (previous.onSelect !== next.onSelect || previous.onCityAction !== next.onCityAction
    || !areMapOrdersEqual(previous.cityOrders ?? EMPTY_CITY_ORDERS, next.cityOrders ?? EMPTY_CITY_ORDERS)
    || !areMapOrdersEqual(previous.secondaryOrders ?? EMPTY_SECONDARY_ORDERS, next.secondaryOrders ?? EMPTY_SECONDARY_ORDERS)) return false;

  const previousState = previous.state;
  const nextState = next.state;
  if (previousState === nextState) return true;
  if (previousState.turn !== nextState.turn
    || previousState.season !== nextState.season
    || previousState.phase !== nextState.phase
    || previousState.selectedCityId !== nextState.selectedCityId
    || previousState.playerFaction !== nextState.playerFaction
    || previousState.scenarioId !== nextState.scenarioId) return false;

  // Battle commands only update battle state. Resolution changes the phase,
  // so the map compares city data again when the battle ends.
  if (previousState.phase === 'battle') return true;

  return CITIES.every(({ id }) => {
    const previousCity = previousState.cities[id];
    const nextCity = nextState.cities[id];
    return previousCity.owner === nextCity.owner
      && previousCity.troops === nextCity.troops
      && previousCity.order === nextCity.order
      && previousCity.fort === nextCity.fort
      && previousCity.siege === nextCity.siege
      && previousCity.prosperity === nextCity.prosperity
      && previousCity.specialty === nextCity.specialty;
  });
}

const MapCityOption = memo(function MapCityOption({
  cityId,
  cityName,
  factionName,
  troops,
  siege,
  selected,
  isNeighborCity,
}: {
  cityId: string;
  cityName: string;
  factionName: string;
  troops: number;
  siege: number;
  selected: boolean;
  isNeighborCity: boolean;
}) {
  const selectedDescription = selected ? '（当前选中）' : '';
  const siegeDescription = siege > 0 ? `，围城压力 ${siege}/${MAX_SIEGE_PRESSURE}` : '';
  const adjacencyDescription = isNeighborCity ? ' · 相邻城池' : '';
  return <option value={cityId}>
    {`${cityName}${selectedDescription} · ${factionName} · 驻军 ${Math.round(troops).toLocaleString()}${siegeDescription}${adjacencyDescription}`}
  </option>;
});

const MapCityPicker = memo(function MapCityPicker({
  state,
  onSelectCity,
}: {
  state: GameState;
  onSelectCity: (cityId: string) => void;
}) {
  const neighboringCityIds = CITY_NEIGHBOR_SETS.get(state.selectedCityId) ?? NO_OBJECTIVE_CITY_IDS;

  return (
    <select
      className="map-city-picker"
      aria-label="快速选择城池"
      value={state.selectedCityId}
      onChange={(event) => onSelectCity(event.target.value)}
    >
      {CITIES.map((definition) => {
        const city = state.cities[definition.id];
        const faction = city.owner ? FACTIONS_BY_ID.get(city.owner) : undefined;
        return <MapCityOption
          key={city.id}
          cityId={city.id}
          cityName={definition.name}
          factionName={faction?.name ?? '中立'}
          troops={city.troops}
          siege={city.siege}
          selected={state.selectedCityId === city.id}
          isNeighborCity={neighboringCityIds.has(city.id)}
        />;
      })}
    </select>
  );
});

const MapRoadLayer = memo(function MapRoadLayer({ selectedCityId, cityOrders }: { selectedCityId: string; cityOrders: MapCityOrders }) {
  return (
    <g aria-hidden="true" transform="scale(1.36 1)">
      {MAP_ROADS.map(({ key, a, b }) => {
        const connectsToSelection = a.id === selectedCityId || b.id === selectedCityId;
        let className = 'map-road';
        if (connectsToSelection) {
          const otherId = a.id === selectedCityId ? b.id : a.id;
          const order = cityOrders.get(otherId);
          className = order === 'attack'
            ? 'map-road map-road-attack'
            : order === 'move'
              ? 'map-road map-road-supply'
              : 'map-road map-road-selected';
        }
        return <line
          key={key}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          className={className}
        />;
      })}
    </g>
  );
}, (previous, next) => previous.selectedCityId === next.selectedCityId && areMapOrdersEqual(previous.cityOrders, next.cityOrders));

type MapCityMarkerProps = Pick<CityState, 'owner' | 'troops' | 'order' | 'fort' | 'siege' | 'prosperity' | 'specialty'> & {
  definition: CityDefinition;
  selected: boolean;
  isFocused: boolean;
  isNeighborCity: boolean;
  isOwned: boolean;
  highlighted: boolean;
  isObjective: boolean;
  overlayMode: MapOverlayMode;
  showTroopLabels: boolean;
  cityOrder: MapCityOrder | undefined;
  cityMenuId: string;
  cityMenuOpen: boolean;
  onSelectCity: (cityId: string) => void;
  onCityHover: (hover: MapCityHover | null) => void;
  onCityMenu: (marker: SVGGElement, cityId: string, clientX: number, clientY: number) => void;
  onCityDetails?: (cityId: string) => void;
};

const MapCityMarker = memo(function MapCityMarker({
  definition,
  owner,
  troops,
  order,
  fort,
  siege,
  prosperity,
  specialty,
  selected,
  isFocused,
  isNeighborCity,
  isOwned,
  highlighted,
  isObjective,
  overlayMode,
  showTroopLabels,
  cityOrder,
  cityMenuId,
  cityMenuOpen,
  onSelectCity,
  onCityHover,
  onCityMenu,
  onCityDetails,
}: MapCityMarkerProps) {
  const { id, name, terrain } = definition;
  const point = projectCity(definition);
  const faction = owner ? FACTIONS_BY_ID.get(owner) : undefined;
  const troopCount = Math.round(troops).toLocaleString();
  const siegeDescription = siege > 0 ? `，围城压力 ${siege}/${MAX_SIEGE_PRESSURE}` : '';
  const overlayStyle = getCityOverlayStyle(overlayMode, { troops, order, fort, prosperity }, selected);
  const tierSuffix = overlayStyle.tierName ? `（${overlayStyle.tierName}）` : '';
  const cityIntelligence = [
    `驻军 ${troopCount} 人${overlayMode === 'troops' ? tierSuffix : ''}`,
    `民心 ${Math.round(order)}${overlayMode === 'order' ? tierSuffix : ''}`,
    `城防 ${fort} 级${overlayMode === 'fort' ? tierSuffix : ''}`,
    ...(overlayMode === 'prosperity' ? [`繁荣 ${Math.round(prosperity)}%${tierSuffix}`] : []),
    ...(specialty ? [`督府 ${CITY_SPECIALTIES[specialty].name}`] : []),
  ].join('，');
  const selectCity = () => onSelectCity(id);
  const moveFocus = (event: ReactKeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectCity();
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      onSelectCity(event.key === 'Home' ? CITIES[0].id : CITIES[CITIES.length - 1].id);
      return;
    }
    const direction = MAP_DIRECTIONS.find(({ key }) => key === event.key);
    if (!direction) return;
    event.preventDefault();
    const nextCityId = MAP_DIRECTIONAL_NEIGHBORS.get(id)?.[direction.key];
    if (nextCityId) onSelectCity(nextCityId);
  };

  return (
    <g
      id={`map-city-${id}`}
      role="button"
      aria-pressed={selected}
      aria-haspopup="menu"
      aria-expanded={cityMenuOpen}
      aria-controls={cityMenuOpen ? cityMenuId : undefined}
      aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft Home End Enter Space ContextMenu Shift+F10"
      tabIndex={isFocused ? 0 : -1}
      aria-label={`${name}，${faction?.name ?? '中立'}，${TERRAIN_LABELS[terrain]}，${cityIntelligence}${siegeDescription}${cityOrder === 'attack' ? '，相邻可出征' : cityOrder === 'move' ? '，可调兵至此城' : ''}${isNeighborCity ? '，与当前城池相邻' : ''}${isObjective ? '，剧本关键城池' : ''}`}
      onClick={selectCity}
      onDoubleClick={() => onCityDetails?.(id)}
      onKeyDown={(event) => {
        if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
          event.preventDefault();
          const bounds = event.currentTarget.getBoundingClientRect();
          onCityMenu(event.currentTarget, id, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
          return;
        }
        moveFocus(event);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onCityMenu(event.currentTarget, id, event.clientX, event.clientY);
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === 'touch' || event.buttons !== 0) return;
        onCityHover({ cityId: id, clientX: event.clientX, clientY: event.clientY });
      }}
      onPointerLeave={() => onCityHover(null)}
      className={['map-city', selected && 'selected', isNeighborCity && 'neighbor-city', isOwned && 'owned',
        highlighted && 'holding-highlight', isObjective && 'objective-city', overlayStyle.className].filter(Boolean).join(' ')}
      transform={`translate(${point.x} ${point.y})`}
    >
      <circle className="city-halo" r={selected ? 3.6 : 2.8} fill={faction?.color ?? '#8a8376'} opacity={selected ? '.28' : '.15'} />
      {isNeighborCity && <circle className="neighbor-ring" r="2.2" fill="none" stroke="#a35b27" strokeWidth=".45" strokeDasharray=".45 .4" />}
      {isObjective && <circle className="objective-ring" r="2.55" fill="none" stroke="#a35b27" strokeWidth=".38" strokeDasharray=".55 .38" />}
      {specialty && <circle className="specialty-ring" r={overlayStyle.markerRadius + 0.62} fill="none" stroke="#c89e4b" strokeWidth=".34" strokeDasharray=".72 .25" />}
      {fort >= 4 && <circle className="fort-ring" r={overlayStyle.markerRadius + 0.45} fill="none" stroke="#4a4233" strokeWidth=".26" strokeDasharray=".42 .28" />}
      {siege > 0 && <circle className="siege-ring" r={overlayStyle.markerRadius + 0.72} fill="none" stroke="#a83b28" strokeWidth=".36" />}
      {isOwned && order < 60 && <circle className="low-order-ring" r={overlayStyle.markerRadius + 0.45} fill="none" stroke="#c8852b" strokeWidth=".3" strokeDasharray=".35 .28" />}
      <circle className="city-shadow" r={overlayStyle.markerRadius} cy=".42" fill="#201e19" opacity=".32" />
      <circle className="city-dot" r={overlayStyle.markerRadius} fill={faction?.color ?? '#7b7569'} stroke={isOwned ? '#fff5d7' : '#3e3930'} strokeWidth={selected ? '.65' : '.45'} />
      {prosperity >= 85 && <circle className="metropolis-ring" r={overlayStyle.markerRadius * 0.62} fill="none" stroke="#2f2518" strokeWidth=".18" opacity=".55" />}
      {owner && <circle r=".42" cy="-.05" fill="#fff6df" opacity=".88" />}
      {selected && <g transform={`translate(${CITY_LABEL_OFFSETS_X.get(id) ?? 0} -2.25)`} aria-hidden="true" className="city-name-seal">
        <rect x={`${-name.length / 2 - .2}em`} y="-1em" width={`${name.length + .4}em`} height="1.2em" rx=".2" />
      </g>}
      <text className={`map-city-name ${selected ? 'name-selected' : ''}`} x={CITY_LABEL_OFFSETS_X.get(id) ?? 0} y="-2.25" textAnchor="middle">{name}</text>
      {showTroopLabels && <text className="map-city-troops" y="3.65" textAnchor="middle">{troops >= 10000 ? `${(troops / 10000).toFixed(1)}万` : troopCount}</text>}
      {selected && <circle r="3.1" fill="none" stroke="#a53f2a" strokeWidth=".48" strokeDasharray="1 1" className="selection-ring" />}
    </g>
  );
});

const MapScene = memo(function MapScene({
  state,
  highlightedOwner,
  showTroopLabels,
  overlayMode,
  focusedCityId,
  cityOrders,
  cityMenuId,
  cityMenuCityId,
  onSelectCity,
  onCityHover,
  onCityMenu,
  onCityDetails,
}: {
  state: GameState;
  highlightedOwner: CityState['owner'] | undefined;
  showTroopLabels: boolean;
  overlayMode: MapOverlayMode;
  focusedCityId: string;
  cityOrders: MapCityOrders;
  cityMenuId: string;
  cityMenuCityId: string | null;
  onSelectCity: (cityId: string) => void;
  onCityHover: (hover: MapCityHover | null) => void;
  onCityMenu: (marker: SVGGElement, cityId: string, clientX: number, clientY: number) => void;
  onCityDetails?: (cityId: string) => void;
}) {
  const { cities, scenarioId, selectedCityId, playerFaction } = state;
  const objectiveCityIds = SCENARIO_OBJECTIVE_CITY_IDS.get(scenarioId) ?? NO_OBJECTIVE_CITY_IDS;
  const neighboringCityIds = CITY_NEIGHBOR_SETS.get(selectedCityId) ?? NO_OBJECTIVE_CITY_IDS;

  return (
    <>
      <image aria-hidden="true" href={campaignMap} x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} preserveAspectRatio="none" />
      <MapRoadLayer selectedCityId={selectedCityId} cityOrders={cityOrders} />
      {CITIES.map((definition) => {
        const id = definition.id;
        const { owner, troops, order, fort, siege, prosperity, specialty } = cities[id];
        return <MapCityMarker
          key={id}
          definition={definition}
          owner={owner}
          troops={troops}
          order={order}
          fort={fort}
          siege={siege}
          prosperity={prosperity}
          specialty={specialty}
          selected={id === selectedCityId}
          isFocused={id === focusedCityId}
          isNeighborCity={neighboringCityIds.has(id)}
          isOwned={owner === playerFaction}
          highlighted={owner === highlightedOwner}
          isObjective={objectiveCityIds.has(id)}
          overlayMode={overlayMode}
          showTroopLabels={showTroopLabels}
          cityOrder={cityOrders.get(id)}
          cityMenuId={cityMenuId}
          cityMenuOpen={cityMenuCityId === id}
          onSelectCity={onSelectCity}
          onCityHover={onCityHover}
          onCityMenu={onCityMenu}
          onCityDetails={onCityDetails}
        />;
      })}
    </>
  );
}, (previous, next) => previous.state === next.state
  && previous.highlightedOwner === next.highlightedOwner
  && previous.focusedCityId === next.focusedCityId
  && previous.overlayMode === next.overlayMode
  && previous.showTroopLabels === next.showTroopLabels
  && areMapOrdersEqual(previous.cityOrders, next.cityOrders)
  && previous.cityMenuId === next.cityMenuId
  && previous.cityMenuCityId === next.cityMenuCityId
  && previous.onSelectCity === next.onSelectCity
  && previous.onCityHover === next.onCityHover
  && previous.onCityMenu === next.onCityMenu
  && previous.onCityDetails === next.onCityDetails);

export const WorldMap = memo(function WorldMap({
  state, onSelect, cityOrders = EMPTY_CITY_ORDERS, secondaryOrders = EMPTY_SECONDARY_ORDERS, onCityAction,
}: WorldMapProps) {
  const [zoom, setZoom] = useState(1);
  const [overlayMode, setOverlayMode] = useState<MapOverlayMode>('faction');
  const [highlight, setHighlight] = useState<CityState['owner']>();
  const holdings = useMemo(() => getHoldings(state), [state]);
  const activeHolding = holdings.find(({ owner }) => owner === highlight);
  const mapId = useId();
  const mapTipId = `${mapId}-tip`;
  const overlayDescriptionId = `${mapId}-overlay-description`;
  const dataLayer = overlayMode === 'faction' ? null : MAP_DATA_LAYERS[overlayMode];
  const [focusedCityId, setFocusedCityId] = useState(state.selectedCityId ?? CITIES[0].id);
  const [hoveredCity, setHoveredCity] = useState<MapCityHover | null>(null);
  const [cityMenu, setCityMenu] = useState<MapCityMenuAnchor | null>(null);
  const previousSelection = useRef(state.selectedCityId);
  const mapRef = useRef<SVGSVGElement>(null);
  const focusedDefinition = CITY_DEFINITIONS_BY_ID.get(focusedCityId) ?? CITIES[0];
  const selectedCityName = CITY_DEFINITIONS_BY_ID.get(state.selectedCityId)?.name ?? '所选城池';
  const cityMenuDefinition = cityMenu ? CITY_DEFINITIONS_BY_ID.get(cityMenu.cityId) : undefined;
  const mapCamera = useMapCamera(mapRef, zoom, projectCity(focusedDefinition), setZoom);
  const locateBlockedReason = zoom <= 1 ? '，放大地图后可定位所选城池' : '';
  const dismissCityHover = useCallback(() => setHoveredCity(null), []);
  const closeCityMenu = useCallback(() => setCityMenu(null), []);
  const focusOnCity = useCallback((cityId: string, placement: MapFocusPlacement = 'if-needed') => {
    const definition = CITY_DEFINITIONS_BY_ID.get(cityId);
    if (!definition) return;
    dismissCityHover();
    mapCamera.revealPoint(projectCity(definition), placement);
    setFocusedCityId(cityId);
  }, [dismissCityHover, mapCamera.revealPoint]);
  useLayoutEffect(() => {
    if (previousSelection.current === state.selectedCityId) return;
    previousSelection.current = state.selectedCityId;
    focusOnCity(state.selectedCityId);
  }, [focusOnCity, state.selectedCityId]);
  const selectCity = useCallback((cityId: string) => {
    closeCityMenu();
    focusOnCity(cityId);
    onSelect(cityId);
  }, [closeCityMenu, focusOnCity, onSelect]);
  const openCityMenu = useCallback((marker: SVGGElement, cityId: string, clientX: number, clientY: number) => {
    dismissCityHover();
    setCityMenu({ marker, cityId, clientX, clientY });
  }, [dismissCityHover]);
  const finishPan = (event: PointerEvent<SVGSVGElement>) => {
    const view = mapCamera.endPan(event);
    if (!view) return;

    const nextFocusedCityId = getVisibleFocusCityId(focusedCityId, view);
    if (nextFocusedCityId === focusedCityId) return;

    const activeElement = document.activeElement;
    const focusWasOnMapCity = activeElement instanceof Element && activeElement.matches('.map-city');
    setFocusedCityId(nextFocusedCityId);
    if (focusWasOnMapCity) {
      document.getElementById(`map-city-${nextFocusedCityId}`)?.focus({ preventScroll: true });
    }
  };
  const focusCity = useCallback((cityId: string) => {
    selectCity(cityId);
    document.getElementById(`map-city-${cityId}`)?.focus({ preventScroll: true });
  }, [selectCity]);
  const openCityDetails = useCallback((cityId: string) => {
    onCityAction?.('details', cityId);
  }, [onCityAction]);
  return (
    <section className="map-frame" aria-label="三国战略地图">
      <div className="map-heading">
        <div><span className="eyebrow">天下大势 · 第 {state.turn} 回合</span><h2>中原舆图</h2></div>
        <div className="map-controls">
          <MapCityPicker state={state} onSelectCity={selectCity} />
          <button
            type="button"
            className="map-locate"
            disabled={zoom <= 1}
            aria-label={`定位${selectedCityName}${locateBlockedReason}`}
            title={zoom > 1 ? `定位${selectedCityName}，保留缩放` : '放大地图后可定位所选城池'}
            onClick={() => focusOnCity(state.selectedCityId, 'center')}
          >定位</button>
          <button aria-label="缩小地图" disabled={zoom <= MIN_MAP_ZOOM} onClick={() => setZoom((value) => {
            const nextZoom = Math.max(MIN_MAP_ZOOM, +(value - MAP_ZOOM_STEP).toFixed(2));
            if (nextZoom <= 1) mapCamera.resetPan();
            return nextZoom;
          })}>−</button>
          <button className="map-zoom-reset" aria-label={`显示全图，当前缩放 ${Math.round(zoom * 100)}%`} title="显示全图，重置为 100%" onClick={() => { setZoom(1); mapCamera.resetPan(); }}>{Math.round(zoom * 100)}%</button>
          <button aria-label="放大地图" disabled={zoom >= MAX_MAP_ZOOM} onClick={() => setZoom((value) => Math.min(MAX_MAP_ZOOM, +(value + MAP_ZOOM_STEP).toFixed(2)))}>＋</button>
        </div>
      </div>
      <div className={`map-canvas-wrap map-season-${state.season}`}>
        <svg
          ref={mapRef}
          className={`world-map ${zoom > 1 ? 'map-pannable' : ''}`}
          data-highlight={activeHolding?.name}
          viewBox={`${mapCamera.view.x} ${mapCamera.view.y} ${mapCamera.view.width} ${mapCamera.view.height}`}
          role="group"
          aria-label="可交互城池地图"
          aria-describedby={`${mapTipId} ${overlayDescriptionId}`}
          onPointerDown={(event) => {
            dismissCityHover();
            closeCityMenu();
            mapCamera.startPan(event);
          }}
          onPointerMove={mapCamera.movePan}
          onPointerUp={finishPan}
          onPointerCancel={finishPan}
          onLostPointerCapture={finishPan}
          onPointerLeave={(event) => {
            mapCamera.leaveMap(event);
            dismissCityHover();
          }}
          onWheel={() => { dismissCityHover(); closeCityMenu(); }}
          onClick={(event) => {
            if (event.target instanceof SVGElement && event.target.closest('.map-city')) return;

            const bounds = event.currentTarget.getBoundingClientRect();
            if (bounds.width <= 0 || bounds.height <= 0) return;

            const scale = Math.min(
              bounds.width / mapCamera.view.width,
              bounds.height / mapCamera.view.height,
            );
            const offsetX = (bounds.width - mapCamera.view.width * scale) / 2;
            const offsetY = (bounds.height - mapCamera.view.height * scale) / 2;
            const pointerX = (event.clientX - bounds.left - offsetX) / scale + mapCamera.view.x;
            const pointerY = (event.clientY - bounds.top - offsetY) / scale + mapCamera.view.y;
            const view = mapCamera.view;
            if (pointerX < view.x || pointerX > view.x + view.width
              || pointerY < view.y || pointerY > view.y + view.height) return;

            let nearestCityId: string | undefined;
            let nearestDistanceSquared = Infinity;

            for (const city of CITIES) {
              const point = projectCity(city);
              if (point.x < view.x || point.x > view.x + view.width
                || point.y < view.y || point.y > view.y + view.height) continue;

              const distanceX = (point.x - pointerX) * scale;
              const distanceY = (point.y - pointerY) * scale;
              const distanceSquared = distanceX * distanceX + distanceY * distanceY;
              if (distanceSquared < nearestDistanceSquared) {
                nearestCityId = city.id;
                nearestDistanceSquared = distanceSquared;
              }
            }

            if (nearestCityId && nearestDistanceSquared <= MAP_TAP_RADIUS ** 2) focusCity(nearestCityId);
          }}
          onClickCapture={(event) => {
            if (!mapCamera.suppressClick.current) return;
            mapCamera.suppressClick.current = false;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <MapScene state={state} highlightedOwner={activeHolding?.owner} showTroopLabels={zoom >= MAP_TROOP_LABEL_ZOOM} overlayMode={overlayMode} focusedCityId={focusedCityId} cityOrders={cityOrders} cityMenuId={`${mapId}-city-menu`} cityMenuCityId={cityMenu?.cityId ?? null} onSelectCity={focusCity} onCityHover={setHoveredCity} onCityMenu={openCityMenu} onCityDetails={openCityDetails} />
        </svg>
        <div className="map-season-seal" aria-hidden="true">{SEASONS[state.season]}</div>
        <div className="map-compass" aria-hidden="true"><span>北</span><i>✦</i></div>
        {hoveredCity && <CityMapTooltip state={state} hover={hoveredCity} onDismiss={dismissCityHover} />}
        {cityMenu && cityMenuDefinition && <MapCityMenu
          id={`${mapId}-city-menu`}
          anchor={cityMenu}
          cityName={cityMenuDefinition.name}
          sourceName={CITY_DEFINITIONS_BY_ID.get(state.selectedCityId)?.name ?? '所选城池'}
          order={cityOrders.get(cityMenu.cityId)}
          secondaryOrder={secondaryOrders.get(cityMenu.cityId)}
          onAction={(action, cityId) => onCityAction?.(action, cityId)}
          onClose={closeCityMenu}
        />}
      </div>
      <div className="map-legend">
        <label className="map-overlay-control">
          <span>图层</span>
          <select
            aria-label="地图信息图层"
            aria-describedby={overlayDescriptionId}
            value={overlayMode}
            onChange={(event) => {
              setHighlight(undefined);
              setOverlayMode(event.target.value as MapOverlayMode);
            }}
          >
            <option value="faction">势力</option>
            {Object.entries(MAP_DATA_LAYERS).map(([mode, { label }]) => <option key={mode} value={mode}>{label}</option>)}
          </select>
        </label>
        {dataLayer
          ? dataLayer.legend.map(({ tier, range }) => <span key={tier}><i className={`legend-dot overlay-${overlayMode}-${tier}`}/>{range}</span>)
          : <div className="holding-key" role="group" aria-label="突出势力领地">
            <span className="visually-hidden">我方与其他势力的控城数，点选突出领地，再点取消。</span>
            {holdings.map(({ owner, name, color, count }) => <button type="button" key={owner ?? 'neutral'}
              aria-pressed={highlight === owner} aria-label={`${owner === state.playerFaction ? '我方' : ''}${name}，${count} 城`}
              title={`${name} · ${count} 城，${highlight === owner ? '取消突出显示' : '突出显示领地'}`}
              onClick={() => setHighlight(highlight === owner ? undefined : owner)}>
              <i style={{ backgroundColor: color }} />{name} <b>{count}</b>
            </button>)}
          </div>}
        <span><i className="legend-dot objective"/>剧本目标</span>
        <span className="map-tip" id={mapTipId}>悬停看城 · 点击选城 · 右键军令（Shift+F10） · 滚轮缩放 · 拖动地图 · 方向键换城</span>
      </div>
      <div id={overlayDescriptionId} className="visually-hidden" role="status" aria-atomic="true">
        {dataLayer?.description ?? FACTION_OVERLAY_DESCRIPTION}{activeHolding && ` 当前突出${activeHolding.name} ${activeHolding.count} 城。`}
      </div>
    </section>
  );
}, areWorldMapPropsEqual);
