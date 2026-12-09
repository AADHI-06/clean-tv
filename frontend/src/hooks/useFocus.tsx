import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Direction, FocusRect, mapKey, pickNeighbour } from '../services/navigation';

interface Registration {
  id: string;
  layer: string;
  element: HTMLElement;
  group?: string;
  onSelect?: () => void;
  disabled?: boolean;
}

interface FocusContextValue {
  register: (reg: Registration) => () => void;
  focusId: string | null;
  focus: (id: string) => void;
  activeLayer: string;
  pushLayer: (layer: string, initialFocusId?: string) => void;
  popLayer: (layer: string) => void;
  /** Layer-scoped Back handlers, innermost first. */
  registerBack: (layer: string, handler: () => void) => () => void;
}

const FocusContext = createContext<FocusContextValue | null>(null);

export const ROOT_LAYER = 'root';

export function FocusProvider({ children }: { children: React.ReactNode }) {
  const registry = useRef(new Map<string, Registration>());
  const backHandlers = useRef(new Map<string, () => void>());
  const [layers, setLayers] = useState<string[]>([ROOT_LAYER]);
  const [focusId, setFocusId] = useState<string | null>(null);
  /** Focus to restore when each layer closes. */
  const restore = useRef(new Map<string, string | null>());

  const activeLayer = layers[layers.length - 1];
  const activeLayerRef = useRef(activeLayer);
  activeLayerRef.current = activeLayer;
  const focusIdRef = useRef<string | null>(focusId);
  focusIdRef.current = focusId;

  const applyDomFocus = useCallback((id: string | null) => {
    if (!id) return;
    const reg = registry.current.get(id);
    if (reg?.element && document.contains(reg.element)) {
      reg.element.focus({ preventScroll: false });
    }
  }, []);

  const focus = useCallback(
    (id: string) => {
      setFocusId(id);
      // Focus after paint so a freshly mounted dialog button exists.
      requestAnimationFrame(() => applyDomFocus(id));
    },
    [applyDomFocus],
  );

  const register = useCallback((reg: Registration) => {
    registry.current.set(reg.id, reg);
    // Give the layer a focus target as soon as it has one.
    setFocusId((cur) => {
      if (reg.layer !== activeLayerRef.current) return cur;
      if (cur && registry.current.get(cur)?.layer === activeLayerRef.current) return cur;
      // Apply whatever focus the state holds by the next frame, not reg.id:
      // a later focus() in the same commit (restoring focus after the
      // screensaver, say) must win, and moving the DOM to reg.id here would
      // fire its onFocus and steal focus back.
      requestAnimationFrame(() => applyDomFocus(focusIdRef.current));
      return reg.id;
    });
    return () => {
      registry.current.delete(reg.id);
      setFocusId((cur) => (cur === reg.id ? null : cur));
    };
  }, [applyDomFocus]);

  const pushLayer = useCallback((layer: string, initialFocusId?: string) => {
    restore.current.set(layer, focusIdRef.current);
    setLayers((l) => (l.includes(layer) ? l : [...l, layer]));
    if (initialFocusId) {
      setFocusId(initialFocusId);
      requestAnimationFrame(() => applyDomFocus(initialFocusId));
    }
  }, [applyDomFocus]);

  const popLayer = useCallback((layer: string) => {
    setLayers((l) => l.filter((x) => x !== layer));
    const previous = restore.current.get(layer) ?? null;
    restore.current.delete(layer);
    if (previous) {
      setFocusId(previous);
      requestAnimationFrame(() => applyDomFocus(previous));
    }
  }, [applyDomFocus]);

  const registerBack = useCallback((layer: string, handler: () => void) => {
    backHandlers.current.set(layer, handler);
    return () => {
      backHandlers.current.delete(layer);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = mapKey(e);
      if (!action) return;
      const layer = activeLayerRef.current;

      if (action === 'back') {
        e.preventDefault();
        backHandlers.current.get(layer)?.();
        return;
      }

      const current = focusIdRef.current;
      if (action === 'ok') {
        if (!current) return;
        const reg = registry.current.get(current);
        if (reg && !reg.disabled) {
          e.preventDefault();
          reg.onSelect?.();
        }
        return;
      }

      e.preventDefault();
      const rects = collectRects(registry.current, layer);
      if (rects.length === 0) return;
      if (!current || registry.current.get(current)?.layer !== layer) {
        focus(rects[0].id);
        return;
      }
      const nextId = pickNeighbour(rects, current, action as Direction);
      if (nextId) focus(nextId);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focus]);

  const value = useMemo<FocusContextValue>(
    () => ({ register, focusId, focus, activeLayer, pushLayer, popLayer, registerBack }),
    [register, focusId, focus, activeLayer, pushLayer, popLayer, registerBack],
  );

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

function collectRects(reg: Map<string, Registration>, layer: string): FocusRect[] {
  const out: FocusRect[] = [];
  reg.forEach((r) => {
    if (r.layer !== layer || r.disabled) return;
    if (!document.contains(r.element)) return;
    const b = r.element.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) return;
    out.push({ id: r.id, x: b.x, y: b.y, width: b.width, height: b.height, group: r.group });
  });
  return out;
}

export function useFocusContext(): FocusContextValue {
  const ctx = useContext(FocusContext);
  if (!ctx) throw new Error('useFocusContext must be used inside <FocusProvider>');
  return ctx;
}

export interface FocusableOptions {
  id: string;
  layer?: string;
  group?: string;
  onSelect?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

/** Attaches an element to the focus registry and reports whether it is focused. */
export function useFocusable<T extends HTMLElement = HTMLElement>(opts: FocusableOptions) {
  const { id, layer = ROOT_LAYER, group, onSelect, disabled, autoFocus } = opts;
  const ref = useRef<T | null>(null);
  const { register, focusId, focus } = useFocusContext();
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    if (!ref.current) return;
    const unregister = register({
      id,
      layer,
      group,
      element: ref.current,
      disabled,
      onSelect: () => selectRef.current?.(),
    });
    if (autoFocus) focus(id);
    return unregister;
  }, [id, layer, group, disabled, autoFocus, register, focus]);

  const focused = focusId === id;
  return {
    ref,
    focused,
    /** Spread on the element. tabIndex keeps keyboard accessibility intact. */
    props: {
      ref,
      tabIndex: focused ? 0 : -1,
      'data-focused': focused ? 'true' : undefined,
      onClick: () => selectRef.current?.(),
      onFocus: () => {
        if (!focused) focus(id);
      },
    },
  };
}

/** Registers a Back handler for a layer (dialog dismissal, screen exit). */
export function useBackHandler(layer: string, handler: () => void): void {
  const { registerBack } = useFocusContext();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => registerBack(layer, () => ref.current()), [layer, registerBack]);
}
