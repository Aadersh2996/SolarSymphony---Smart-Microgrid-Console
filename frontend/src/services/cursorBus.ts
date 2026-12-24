export type CursorContextMode =
  | 'default'
  | 'pointer'
  | 'button'
  | 'input'
  | 'disabled'
  | 'drag'
  | 'orbit'
  | 'inspect-pv'
  | 'inspect-battery'
  | 'inspect-load'
  | 'inspect-grid'
  | 'inspect-bus'
  | 'loading';

type Listener = (override: CursorContextMode | null) => void;

let currentOverride: CursorContextMode | null = null;
let dragging = false;
let loadingFlag = false;
const listeners = new Set<Listener>();

function emit() {
  const effective: CursorContextMode | null = dragging
    ? 'drag'
    : currentOverride
    ? currentOverride
    : loadingFlag
    ? 'loading'
    : null;
  listeners.forEach((fn) => fn(effective));
}

export const cursorBus = {
  setInspect(node: 'pv' | 'battery' | 'load' | 'grid' | 'bus' | null) {
    currentOverride = node ? (`inspect-${node}` as CursorContextMode) : null;
    emit();
  },
  setDragging(active: boolean) {
    dragging = active;
    emit();
  },
  setLoading(active: boolean) {
    loadingFlag = active;
    emit();
  },
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  get() {
    if (dragging) return 'drag';
    if (currentOverride) return currentOverride;
    if (loadingFlag) return 'loading';
    return null;
  },
};
