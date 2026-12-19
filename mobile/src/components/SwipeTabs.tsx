import React, { useRef, useContext, useEffect } from 'react';
import { View, TextInput, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, ReduceMotion } from 'react-native-reanimated';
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
export function SwipeTabs({
  children,
  step,
  enabled,
  direction,
}: {
  children: React.ReactNode;
  step: (n: number) => void;
  enabled: boolean;
  direction: number;
}) {
  const lock = useRef(0),
    start = useRef<{ x: number; y: number; t: number } | null>(null);
  const { width } = useWindowDimensions();
  const reserve = React.useCallback(() => {
    lock.current++;
    return () => {
      lock.current--;
    };
  }, []);
  const finish = (e: GestureResponderEvent) => {
    const a = start.current;
    start.current = null;
    if (!a || lock.current) return;
    const point = e.nativeEvent.changedTouches?.[0] ?? e.nativeEvent;
    const n = swipeStep(point.pageX - a.x, point.pageY - a.y, Date.now() - a.t, width);
    if (n) step(n);
  };
  return (
    <Locks.Provider value={reserve}>
      <Animated.View
        style={{ flex: 1 }}
        entering={(direction < 0 ? FadeInLeft : FadeInRight).duration(220).reduceMotion(ReduceMotion.System)}
      >
        <View
          style={{ flex: 1 }}
          collapsable={false}
          onTouchStart={(e) => {
            const { touches } = e.nativeEvent;
            const { pageX: x, pageY: y } = touches[0] ?? e.nativeEvent;
            start.current =
              enabled &&
              touches.length === 1 &&
              x > 25 &&
              x < width - 25 &&
              !lock.current &&
              !TextInput.State.currentlyFocusedInput()
                ? { x, y, t: Date.now() }
                : null;
          }}
          onMoveShouldSetResponderCapture={(e) => {
            const a = start.current;
            if (!a) return false;
            const { touches } = e.nativeEvent;
            const { pageX, pageY } = touches[0] ?? e.nativeEvent;
            if (touches.length !== 1 || Math.abs(pageY - a.y) > 18 || lock.current) {
              start.current = null;
              return false;
            }
            return Math.abs(pageX - a.x) > 28;
          }}
          onTouchMove={(e) => {
            const a = start.current;
            const point = e.nativeEvent.touches[0];
            if (a && (!point || Math.abs(point.pageY - a.y) > 36 || e.nativeEvent.touches.length > 1))
              start.current = null;
          }}
          onTouchEnd={finish}
          onResponderRelease={finish}
          onResponderTerminate={() => {
            start.current = null;
          }}
          onTouchCancel={() => {
            start.current = null;
          }}
        >
          {children}
        </View>
      </Animated.View>
    </Locks.Provider>
  );
}
