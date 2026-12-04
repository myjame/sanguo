import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

export const MAP_WIDTH = 136;
export const MAP_HEIGHT = 104;
const EDGE_PADDING = 6;
const FOCUS_PADDING = 5;
export const MIN_MAP_ZOOM = 0.85;
export const MAX_MAP_ZOOM = 3;
const WHEEL_ZOOM_SENSITIVITY = 0.0015;

interface Point { x: number; y: number }
interface View extends Point { width: number; height: number }
export type MapFocusPlacement = 'if-needed' | 'center';

export function projectCity({ x, y }: Point): Point {
  return { x: x * MAP_WIDTH / 100, y };
}

export function isMapFocusVisible(point: Point, view: View) {
  return point.x >= view.x + FOCUS_PADDING && point.x <= view.x + view.width - FOCUS_PADDING
    && point.y >= view.y + FOCUS_PADDING && point.y <= view.y + view.height - FOCUS_PADDING;
}

export function getMapView(aspect: number, zoom: number, center: Point): View {
  const width = Math.max(MAP_WIDTH, MAP_HEIGHT * aspect) / zoom;
  const height = Math.max(MAP_HEIGHT, MAP_WIDTH / aspect) / zoom;
  if (zoom <= 1) return { x: (MAP_WIDTH - width) / 2, y: (MAP_HEIGHT - height) / 2, width, height };

  function getOffset(focus: number, span: number, size: number) {
    if (span >= size + 2 * EDGE_PADDING) return (size - span) / 2;
    return Math.max(-EDGE_PADDING, Math.min(size + EDGE_PADDING - span, focus - span / 2));
  }

  return { x: getOffset(center.x, width, MAP_WIDTH), y: getOffset(center.y, height, MAP_HEIGHT), width, height };
}

function getViewCenter(view: View): Point {
  return { x: view.x + view.width / 2, y: view.y + view.height / 2 };
}

function getWheelZoom(zoom: number, delta: number) {
  return Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, zoom * Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY)));
}

interface Drag {
  pointerId: number;
  origin: Point;
  center: Point;
  xUnitsPerPixel: number;
  yUnitsPerPixel: number;
  moved: boolean;
}

export function useMapCamera(
  svgRef: RefObject<SVGSVGElement | null>,
  zoom: number,
  focus: Point,
  onZoomChange: (zoom: number) => void,
) {
  const [aspect, setAspect] = useState(MAP_WIDTH / MAP_HEIGHT);
  const [panCenter, setPanCenter] = useState<Point | null>(null);
  const drag = useRef<Drag | null>(null);
  const queuedCenter = useRef<Point | null>(null);
  const frame = useRef<number | null>(null);
  const wheelFrame = useRef<number | null>(null);
  const wheelInput = useRef<{ delta: number; position: Point } | null>(null);
  const suppressClick = useRef(false);
  const currentZoom = useRef(zoom);
  const view = getMapView(aspect, zoom, panCenter ?? focus);
  const viewRef = useRef(view);
  viewRef.current = view;
  currentZoom.current = zoom;

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      if (width > 0 && height > 0) setAspect(width / height);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [svgRef]);

  const cancelPanFrame = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    queuedCenter.current = null;
  }, []);
  useLayoutEffect(() => cancelPanFrame, [cancelPanFrame]);

  const cancelWheelFrame = useCallback(() => {
    if (wheelFrame.current !== null) cancelAnimationFrame(wheelFrame.current);
    wheelFrame.current = null;
    wheelInput.current = null;
  }, []);

  const resetPan = useCallback(() => {
    cancelPanFrame();
    cancelWheelFrame();
    setPanCenter(null);
  }, [cancelPanFrame, cancelWheelFrame]);

  const applyView = useCallback((nextView: View) => {
    viewRef.current = nextView;
    setPanCenter(getViewCenter(nextView));
  }, []);

  const flushWheelZoom = useCallback(() => {
    const queued = wheelInput.current;
    if (!queued) return;
    cancelWheelFrame();
    const bounds = svgRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;

    const updatedZoom = getWheelZoom(currentZoom.current, queued.delta);
    if (updatedZoom === currentZoom.current) return;
    const currentView = viewRef.current;
    const xRatio = (queued.position.x - bounds.left) / bounds.width;
    const yRatio = (queued.position.y - bounds.top) / bounds.height;
    const focalPoint = {
      x: currentView.x + xRatio * currentView.width,
      y: currentView.y + yRatio * currentView.height,
    };
    const { width, height } = getMapView(aspect, updatedZoom, focalPoint);
    const nextCenter = {
      x: focalPoint.x + (0.5 - xRatio) * width,
      y: focalPoint.y + (0.5 - yRatio) * height,
    };

    currentZoom.current = updatedZoom;
    applyView(getMapView(aspect, updatedZoom, nextCenter));
    onZoomChange(updatedZoom);
  }, [applyView, aspect, cancelWheelFrame, onZoomChange, svgRef]);

  const revealPoint = useCallback((point: Point, placement: MapFocusPlacement) => {
    cancelPanFrame();
    flushWheelZoom();
    if (currentZoom.current <= 1) {
      setPanCenter(null);
      return;
    }

    const currentView = viewRef.current;
    if (placement === 'if-needed' && isMapFocusVisible(point, currentView)) {
      // Keep the current center when selection changes the default focus point.
      setPanCenter((previous) => previous ?? getViewCenter(currentView));
      return;
    }
    applyView(getMapView(aspect, currentZoom.current, point));
  }, [applyView, aspect, cancelPanFrame, flushWheelZoom]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const handleWheel = (event: WheelEvent) => {
      if (drag.current || event.ctrlKey || event.metaKey) return;
      const bounds = svg.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;

      const deltaScale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? bounds.height : 1;
      const previousDelta = wheelInput.current?.delta ?? 0;
      const nextDelta = previousDelta + event.deltaY * deltaScale;
      if (getWheelZoom(currentZoom.current, nextDelta) === currentZoom.current && previousDelta === 0) return;

      event.preventDefault();
      wheelInput.current = { delta: nextDelta, position: { x: event.clientX, y: event.clientY } };
      if (wheelFrame.current !== null) return;

      wheelFrame.current = requestAnimationFrame(() => {
        wheelFrame.current = null;
        flushWheelZoom();
      });
    };

    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      svg.removeEventListener('wheel', handleWheel);
      cancelWheelFrame();
    };
  }, [cancelWheelFrame, flushWheelZoom, svgRef]);

  function startPan(event: PointerEvent<SVGSVGElement>) {
    if (drag.current) return;
    suppressClick.current = false;
    if (currentZoom.current <= 1 || event.button !== 0 || !event.isPrimary) return;
    const { width, height } = event.currentTarget.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    queuedCenter.current = null;
    drag.current = {
      pointerId: event.pointerId,
      origin: { x: event.clientX, y: event.clientY },
      center: getViewCenter(viewRef.current),
      xUnitsPerPixel: viewRef.current.width / width,
      yUnitsPerPixel: viewRef.current.height / height,
      moved: false,
    };
  }

  function movePan(event: PointerEvent<SVGSVGElement>) {
    const currentDrag = drag.current;
    if (!currentDrag || currentDrag.pointerId !== event.pointerId) return;
    const dx = event.clientX - currentDrag.origin.x;
    const dy = event.clientY - currentDrag.origin.y;
    if (!currentDrag.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      currentDrag.moved = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.setAttribute('data-dragging', '');
    }

    // Measure against the starting camera and render at most once per animation frame.
    const center = {
      x: currentDrag.center.x - dx * currentDrag.xUnitsPerPixel,
      y: currentDrag.center.y - dy * currentDrag.yUnitsPerPixel,
    };
    queuedCenter.current = center;
    if (frame.current === null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        const nextCenter = queuedCenter.current;
        if (!nextCenter) return;
        const nextView = getMapView(aspect, currentZoom.current, nextCenter);
        const currentView = viewRef.current;
        if (nextView.x === currentView.x && nextView.y === currentView.y) return;
        applyView(nextView);
      });
    }
  }

  function endPan(event: PointerEvent<SVGSVGElement>) {
    const currentDrag = drag.current;
    if (!currentDrag || currentDrag.pointerId !== event.pointerId) return null;
    drag.current = null;
    event.currentTarget.removeAttribute('data-dragging');
    if (suppressClick.current) {
      window.setTimeout(() => { suppressClick.current = false; }, 0);
    }

    if (!currentDrag.moved) return null;

    const nextCenter = queuedCenter.current;
    cancelPanFrame();

    if (!nextCenter) return view;

    const nextView = getMapView(aspect, currentZoom.current, nextCenter);
    applyView(nextView);
    return nextView;
  }

  function leaveMap(event: PointerEvent<SVGSVGElement>) {
    const currentDrag = drag.current;
    if (currentDrag && !currentDrag.moved) endPan(event);
  }

  return { view, resetPan, revealPoint, startPan, movePan, endPan, leaveMap, suppressClick };
}
