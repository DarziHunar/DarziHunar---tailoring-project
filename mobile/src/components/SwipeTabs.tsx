import React, { useRef, useContext, useEffect } from 'react';
import {
  Animated,
  Easing,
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
type Point = { x: number; y: number; t: number };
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
  const { width } = useWindowDimensions();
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
    start.current = null;
    dragging.current = false;
    busy.current = false;
    offset.setValue(0);
    return () => offset.stopAnimation();
  }, [current, width, offset]);
  const snap = (n: number) => {
    busy.current = true;
    Animated.timing(offset, {
      toValue: -n * width,
      duration: reduced ? 0 : 185,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      if (!finished) return;
      busy.current = false;
      if (n) step(n);
      show(null);
    });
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
    if (lock.current || touches.length !== 1) {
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
    const target = current - Math.sign(dx);
    const valid = target >= 0 && target < count && target !== current;
    show(valid ? target : null);
    offset.setValue(valid ? Math.max(-width, Math.min(width, dx)) : 0);
    return true;
  };
  const finish = (e: GestureResponderEvent) => {
    const a = start.current;
    start.current = null;
    if (!a || !dragging.current) return;
    dragging.current = false;
    const p = e.nativeEvent.changedTouches?.[0] ?? e.nativeEvent;
    const n = swipeStep(p.pageX - a.x, p.pageY - a.y, Date.now() - a.t, width);
    snap(!lock.current && current + n >= 0 && current + n < count ? n : 0);
  };
  return (
    <Locks.Provider value={reserve}>
      <View
        style={{ flex: 1, overflow: 'hidden' }}
        collapsable={false}
        onTouchStart={(e) => {
          if (busy.current) return;
          const { touches } = e.nativeEvent;
          if (touches.length !== 1) {
            cancel();
            return;
          }
          const { pageX: x, pageY: y } = touches[0];
          start.current =
            x > 24 && x < width - 24 && !lock.current && !TextInput.State.currentlyFocusedInput()
              ? { x, y, t: Date.now() }
              : null;
        }}
        onMoveShouldSetResponderCapture={track}
        onResponderMove={track}
        onTouchMove={track}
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
