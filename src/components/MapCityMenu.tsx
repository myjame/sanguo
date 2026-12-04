import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CITY_BY_ID } from '../data/content';
import { getAdjacentAttackTargets, isTreatyProtected } from '../engine/engine';
import { PATROL_COST, STRATAGEM_COSTS, type CityState, type GameState } from '../engine/types';

export type MapCityOrder = 'attack' | 'move';
export type MapSecondaryOrder = 'patrol' | 'stratagem';
export type MapCityAction = MapCityOrder | MapSecondaryOrder | 'details';
export type MapCityOrders = ReadonlyMap<string, MapCityOrder>;
export type MapSecondaryOrders = ReadonlyMap<string, MapSecondaryOrder>;

export interface MapCityMenuAnchor {
  marker: SVGGElement;
  cityId: string;
  clientX: number;
  clientY: number;
}

const POPUP_INSET = 8;
const POPUP_GAP = 12;

export function getMapPopupOffset(anchor: number, areaSize: number, popupSize: number) {
  const start = POPUP_INSET;
  const end = Math.max(start, areaSize - popupSize - start);
  const after = anchor + POPUP_GAP;
  const before = anchor - popupSize - POPUP_GAP;
  if (after <= end) return Math.max(start, after);
  if (before >= start) return Math.min(end, before);
  return anchor < areaSize / 2 ? end : start;
}

export function getMapCityOrders(
  state: GameState,
  sourceId = state.selectedCityId,
  availableAttackTargets?: readonly CityState[],
): MapCityOrders {
  const source = state.cities[sourceId];
  const faction = state.factions[state.playerFaction];
  if (state.phase !== 'planning' || faction.actionPoints < 1 || source?.owner !== state.playerFaction) return new Map();

  const targets = availableAttackTargets ?? getAdjacentAttackTargets(state, sourceId).targets;
  const attackTargets = new Set(targets.map((city) => city.id));
  const orders = new Map<string, MapCityOrder>();
  for (const targetId of CITY_BY_ID[sourceId]?.neighbors ?? []) {
    const target = state.cities[targetId];
    if (!target) continue;
    if (source.troops >= 500 && attackTargets.has(targetId)) {
      orders.set(targetId, 'attack');
    } else if (target.owner === state.playerFaction
      && source.troops >= 200
      && Number.MAX_SAFE_INTEGER - target.troops >= 100) {
      orders.set(targetId, 'move');
    }
  }
  return orders;
}

export function getMapSecondaryOrders(
  state: GameState,
  sourceId = state.selectedCityId,
): MapSecondaryOrders {
  const faction = state.factions[state.playerFaction];
  if (state.phase !== 'planning' || !faction || faction.actionPoints < 1) return new Map();

  const orders = new Map<string, MapSecondaryOrder>();
  if (faction.gold >= PATROL_COST.gold) {
    for (const city of Object.values(state.cities)) {
      if (city.owner === state.playerFaction && (city.order < 100 || city.morale < 100)) {
        orders.set(city.id, 'patrol');
      }
    }
  }
  const source = state.cities[sourceId];
  const hasAvailableCommander = faction.roster.some((id) => {
    const officer = state.generals[id];
    return officer?.alive && officer.faction === state.playerFaction && !officer.capturedBy;
  });
  if (source?.owner === state.playerFaction
    && faction.gold >= STRATAGEM_COSTS.rumor.gold
    && hasAvailableCommander) {
    for (const targetId of CITY_BY_ID[sourceId]?.neighbors ?? []) {
      const target = state.cities[targetId];
      if (!target || !target.owner || target.owner === state.playerFaction) continue;
      if (isTreatyProtected(state, state.playerFaction, target.owner)) continue;
      orders.set(targetId, 'stratagem');
    }
  }
  return orders;
}

interface MapCityMenuProps {
  id: string;
  anchor: MapCityMenuAnchor;
  cityName: string;
  sourceName: string;
  order: MapCityOrder | undefined;
  secondaryOrder?: MapSecondaryOrder;
  onAction: (action: MapCityAction, cityId: string) => void;
  onClose: () => void;
}

export function MapCityMenu({ id, anchor, cityName, sourceName, order, secondaryOrder, onAction, onClose }: MapCityMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const routeId = useId();

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;

    const positionMenu = () => {
      const width = document.documentElement.clientWidth || window.innerWidth;
      const height = document.documentElement.clientHeight || window.innerHeight;
      menu.style.left = `${getMapPopupOffset(anchor.clientX, width, menu.offsetWidth)}px`;
      menu.style.top = `${getMapPopupOffset(anchor.clientY, height, menu.offsetHeight)}px`;
    };
    positionMenu();
    menu.querySelector('button')?.focus({ preventScroll: true });

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(positionMenu);
    observer.observe(menu);
    return () => observer.disconnect();
  }, [anchor, order]);

  useEffect(() => {
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener('pointerdown', closeOnOutsidePress, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose);
    };
  }, [onClose]);

  function closeToCity() {
    anchor.marker.focus({ preventScroll: true });
    onClose();
  }

  function activate(action: MapCityAction) {
    closeToCity();
    onAction(action, anchor.cityId);
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeToCity();
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      const stops = [...document.querySelectorAll(
        'button:not(:disabled), select:not(:disabled), input:not(:disabled):not([type="hidden"]), a[href], [tabindex="0"]',
      )].filter((element) => !menuRef.current?.contains(element)
        && !element.hasAttribute('hidden') && element.getClientRects().length > 0);
      if (!stops.includes(anchor.marker)) {
        const nextStop = stops.findIndex((element) => Boolean(
          anchor.marker.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
        ));
        stops.splice(nextStop < 0 ? stops.length : nextStop, 0, anchor.marker);
      }
      const current = stops.indexOf(anchor.marker);
      const next = stops[current + (event.shiftKey ? -1 : 1)];
      onClose();
      if (next instanceof HTMLElement) next.focus({ preventScroll: true });
      else if (next instanceof SVGElement) next.focus();
      return;
    }

    const { key, currentTarget } = event;
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return;
    event.preventDefault();
    const items = [...currentTarget.querySelectorAll('button')];
    const current = items.findIndex((item) => item === document.activeElement);
    const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
      : (current + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  return createPortal(
    <div
      ref={menuRef}
      id={id}
      className="map-city-menu"
      role="menu"
      aria-labelledby={headingId}
      onKeyDown={navigate}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="map-city-menu-heading" role="presentation"><b id={headingId}>{cityName}军令</b></div>
      {order && <button type="button" role="menuitem" tabIndex={-1} aria-describedby={routeId} onClick={() => activate(order)}>
        <span className={`map-city-menu-icon ${order === 'attack' ? 'menu-order-attack' : ''}`} aria-hidden="true">{order === 'attack' ? '攻' : '调'}</span>
        <span>{order === 'attack' ? '出征' : '调兵转运'}<small id={routeId}>从{sourceName}出发</small></span>
        <span className="map-city-menu-arrow" aria-hidden="true">›</span>
      </button>}
      {secondaryOrder === 'patrol' && <button type="button" role="menuitem" tabIndex={-1} onClick={() => activate('patrol')}>
        <span className="map-city-menu-icon" aria-hidden="true">巡</span>
        <span>巡查安民<small>{PATROL_COST.gold} 金 · 提升民心士气</small></span>
        <span className="map-city-menu-arrow" aria-hidden="true">›</span>
      </button>}
      {secondaryOrder === 'stratagem' && <button type="button" role="menuitem" tabIndex={-1} onClick={() => activate('stratagem')}>
        <span className="map-city-menu-icon menu-order-attack" aria-hidden="true">计</span>
        <span>计略谋攻<small>自{sourceName}施计</small></span>
        <span className="map-city-menu-arrow" aria-hidden="true">›</span>
      </button>}
      <button type="button" role="menuitem" tabIndex={-1} onClick={() => activate('details')}>
        <span className="map-city-menu-icon" aria-hidden="true">城</span>
        <span>城池详情</span>
        <span className="map-city-menu-arrow" aria-hidden="true">›</span>
      </button>
    </div>, document.body,
  );
}
