import React, { useRef, useContext, useEffect } from 'react';
import {
  Animated,
  AppState,
  Platform,
  View,
  TextInput,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { swipeStep } from './swipeStep';
const Locks = React.createContext<(() => () => void) | null>(null);
export function useKeepDraft(editing: boolean) {
  const lock = useContext(Locks);
  useEffect(() => {
    if (!editing || !lock) return;
    return lock();
  }, [editing, lock]);
}
// Native horizontal lists and editors keep their own responder.
export function ownGesture(e: { stopPropagation: () => void }) {
  e.stopPropagation();
}
type Point = { id: number; last: number; time: number; speed: number; x: number; y: number; t: number };
export function SwipeTabs({
  children,
  current,
  count,
  renderPage,
  step,
}: {
  children: React.ReactNode;
  current: number;
  count: number;
  renderPage: (index: number) => React.ReactNode;
  step: (direction: number) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const [measured, measure] = React.useState(0);
  const width = measured || windowWidth;
  const generation = useRef<{ serial: number; timer?: ReturnType<typeof setTimeout> }>({ serial: 0 }),
    preview = useRef<number | null>(null);
  const reduced = useReducedMotion();
  const [offset] = React.useState(() => new Animated.Value(0));
  const [neighbor, show] = React.useState<number | null>(null);
  const start = useRef<Point | null>(null),
    lock = useRef(0),
    dragging = useRef(false),
    busy = useRef(false);
  const reserve = React.useCallback(() => {
    lock.current++;
    return () => {
      lock.current--;
    };
  }, []);
  React.useLayoutEffect(() => {
    const clock = generation.current;
    const reset = () => {
      clock.serial++;
      clearTimeout(clock.timer);
      start.current = null;
      preview.current = null;
      busy.current = false;
      dragging.current = false;
      offset.stopAnimation();
      offset.setValue(0);
      show(null);
    };
    reset();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') reset();
    });
    return () => {
      sub.remove();
      clock.serial++;
      clearTimeout(clock.timer);
      offset.stopAnimation();
    };
  }, [current, width, offset]);
  const snap = (n: number, velocity = 0) => {
    busy.current = true;
    const serial = ++generation.current.serial;
    const settle = (finished: boolean) => {
      if (serial !== generation.current.serial) return;
      generation.current.serial++;
      clearTimeout(generation.current.timer);
      busy.current = false;
      preview.current = null;
      if (finished && n) step(n);
      else offset.setValue(0);
      show(null);
    };
    if (reduced) {
      settle(true);
      return;
    }
    // Recover even if a native animation loses its completion during interruption.
    generation.current.timer = setTimeout(() => {
      if (serial === generation.current.serial) {
        settle(true);
        offset.stopAnimation();
        offset.setValue(0);
      }
    }, 950);
    Animated.spring(offset, {
      velocity: Math.min(1500, Math.max(-1500, velocity * 1000)),
      toValue: -n * width,
      stiffness: 380,
      damping: 37,
      mass: 0.85,
      overshootClamping: true,
      restDisplacementThreshold: 1,
      restSpeedThreshold: 7,
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => settle(finished));
  };
  const cancel = () => {
    start.current = null;
    if (dragging.current) {
      dragging.current = false;
      snap(0);
    }
  };
  const track = (e: GestureResponderEvent) => {
    const a = start.current,
      touches = e.nativeEvent.touches;
    if (!a) return false;
    if (lock.current || touches.length !== 1 || touches[0].identifier !== a.id) {
      cancel();
      return false;
    }
    const dx = touches[0].pageX - a.x,
      dy = touches[0].pageY - a.y;
    if (!dragging.current) {
      if (Math.abs(dy) > 12 && Math.abs(dx) < Math.abs(dy) * 1.7) {
        cancel();
        return false;
      }
      if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.8) return false;
      dragging.current = true;
    }
    const now = Date.now();
    if (now > a.time && dx !== a.last) {
      a.speed = (dx - a.last) / (now - a.time);
      a.time = now;
      a.last = dx;
    }
    const target = current - Math.sign(dx);
    const valid = target >= 0 && target < count && target !== current;
    const next = valid ? target : null;
    if (preview.current !== next) {
      preview.current = next;
      show(next);
    }
    offset.setValue(valid ? Math.max(-width, Math.min(width, dx)) : 0);
    return true;
  };
  const finish = (e: GestureResponderEvent) => {
    const a = start.current;
    start.current = null;
    if (!a || !dragging.current) return;
    dragging.current = false;
    const p = e.nativeEvent.changedTouches?.[0] ?? e.nativeEvent;
    const dx = p.pageX - a.x,
      dy = p.pageY - a.y;
    const velocity = Date.now() - a.time < 95 ? a.speed : 0;
    const n = swipeStep(dx, dy, Date.now() - a.t, width, velocity);
    snap(!lock.current && current + n >= 0 && current + n < count ? n : 0, velocity);
  };
  return (
    <Locks.Provider value={reserve}>
      <View
        style={{ flex: 1, overflow: 'hidden' }}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0) measure(w);
        }}
        collapsable={false}
        onTouchStart={(e) => {
          if (busy.current || dragging.current || start.current) {
            clearTimeout(generation.current.timer);
            dragging.current = false;
            start.current = null;
            generation.current.serial++;
            busy.current = false;
            offset.stopAnimation();
            offset.setValue(0);
            preview.current = null;
            show(null);
          }
          const { touches } = e.nativeEvent;
          if (touches.length !== 1) {
            cancel();
            return;
          }
          const { pageX: x, pageY: y } = touches[0];
          start.current =
            x > 24 && x < width - 24 && !lock.current && !TextInput.State.currentlyFocusedInput()
              ? { x, y, t: Date.now(), id: touches[0].identifier, last: 0, speed: 0, time: Date.now() }
              : null;
        }}
        onMoveShouldSetResponderCapture={track}
        onResponderTerminationRequest={() => !dragging.current}
        onTouchMove={(e) => {
          if (dragging.current) track(e);
        }}
        onTouchEnd={finish}
        onResponderRelease={finish}
        onTouchCancel={cancel}
        onResponderTerminate={cancel}
      >
        <Animated.View style={{ flex: 1, transform: [{ translateX: offset }] }}>
          {[current, ...(neighbor !== null && neighbor !== current ? [neighbor] : [])].map((i) => (
            <View
              key={i}
              style={{ position: 'absolute', left: (i - current) * width, width, top: 0, bottom: 0 }}
              pointerEvents={i === current ? 'auto' : 'none'}
              accessibilityElementsHidden={i !== current}
              importantForAccessibility={i === current ? 'auto' : 'no-hide-descendants'}
            >
              {i === current ? children : renderPage(i)}
            </View>
          ))}
        </Animated.View>
      </View>
    </Locks.Provider>
  );
}
