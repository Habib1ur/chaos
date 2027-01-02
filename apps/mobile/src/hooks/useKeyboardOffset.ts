import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  TextInput,
  type KeyboardEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface UseKeyboardOffsetOptions {
  /** Always apply keyboard height offset when containerRef is not yet measurable. */
  forceOffset?: boolean;
  /** Extra breathing room in px above the keyboard top edge. */
  extraPadding?: number;
  /** Fallback only: whether parent already reserves insets.bottom when containerRef isn't attached. */
  subtractBottomInset?: boolean;
  /** Optional ScrollView ref to auto-scroll any focused TextInput cleanly above the keyboard. */
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  /** Extra breathing room below a focused TextInput when auto-scrolling a ScrollView. */
  scrollInputGap?: number;
}

interface KbMetricsSnapshot {
  kbH: number;
  kbScreenY: number;
}

/**
 * Pixel-accurate keyboard avoidance hook for Android (including Android 15/16 edge-to-edge
 * where `adjustResize` does not shrink React Native windows and `endCoordinates.height`
 * already excludes `barInsets.bottom`) and iOS.
 *
 * Attach `ref={containerRef}` and `onLayout={onContainerLayout}` to an OUTER unpadded
 * `<View style={{ flex: 1 }}>`, and apply `paddingBottom: offset` to an INNER
 * `<View style={{ flex: 1, paddingBottom: offset }}>`.
 *
 * Because `containerRef` is measured in window coordinates (`measureInWindow`) against
 * the keyboard's actual top edge (`endCoordinates.screenY`), this automatically handles:
 *  - Android 15/16 edge-to-edge vs Android 11–14 native `adjustResize` (zero double-padding)
 *  - Hidden vs revealed system NavigationBar (`expo-navigation-bar`)
 *  - SafeAreaView bottom insets, Stack headers, Tab bars, and Fullscreen Modals
 */
export function useKeyboardOffset(options: UseKeyboardOffsetOptions = {}) {
  const {
    forceOffset = false,
    extraPadding = 10,
    subtractBottomInset = true,
    scrollRef,
    scrollInputGap = 32,
  } = options;

  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [offset, setOffset] = useState(0);

  const containerRef = useRef<ComponentRef<typeof View> | null>(null);
  const lastKbRef = useRef<KbMetricsSnapshot>({ kbH: 0, kbScreenY: 0 });
  const keyboardTopYRef = useRef(0);
  const scrollYRef = useRef(0);
  const insetsTopRef = useRef(insets.top);
  const insetsBottomRef = useRef(insets.bottom);
  insetsTopRef.current = insets.top;
  insetsBottomRef.current = insets.bottom;

  const scrollFocusedInputIntoView = useCallback(() => {
    const scrollNode = scrollRef?.current;
    const kbTopY = keyboardTopYRef.current;
    if (!scrollNode || kbTopY <= 0) return;

    const focused = TextInput.State?.currentlyFocusedInput?.() as
      | {
          measureInWindow?: (
            cb: (x: number, y: number, width: number, height: number) => void
          ) => void;
        }
      | null
      | undefined;

    if (!focused || typeof focused.measureInWindow !== 'function') return;

    const winH = Dimensions.get('window').height;
    const screenH = Dimensions.get('screen').height;
    const isEdgeToEdge = Platform.OS === 'android' && Math.abs(screenH - winH) <= 2;
    const topBarAdjust =
      Platform.OS === 'android' && !isEdgeToEdge ? insetsTopRef.current : 0;

    focused.measureInWindow((_x, inputY, _w, inputH) => {
      if (inputH <= 0 || keyboardTopYRef.current <= 0) return;
      const inputBottomScreenY = inputY + inputH + topBarAdjust;
      const safeCeilingY = keyboardTopYRef.current - scrollInputGap;
      if (inputBottomScreenY > safeCeilingY) {
        const delta = inputBottomScreenY - safeCeilingY;
        scrollNode.scrollTo({
          y: Math.max(0, scrollYRef.current + delta),
          animated: true,
        });
      }
    });
  }, [scrollRef, scrollInputGap]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const recompute = useCallback(
    (kbH: number, kbScreenY: number) => {
      if (kbH <= 0) {
        keyboardTopYRef.current = 0;
        setKeyboardHeight(0);
        setOffset(0);
        return;
      }

      const winH = Dimensions.get('window').height;
      const screenH = Dimensions.get('screen').height;
      const isEdgeToEdge = Platform.OS === 'android' && Math.abs(screenH - winH) <= 2;

      // On Android (ReactRootView.java), `endCoordinates.height` = `imeInsets.bottom - barInsets.bottom`
      // (already missing the 24–48dp navigation bar strip!), whereas `endCoordinates.screenY`
      // is `mVisibleViewArea.bottom` (= exact top Y of the keyboard in screen coordinates).
      const gapFromScreenBottom = kbScreenY > 0 ? screenH - kbScreenY : 0;
      const hasValidScreenY =
        kbScreenY > 40 &&
        gapFromScreenBottom >= Math.max(60, kbH * 0.75) &&
        gapFromScreenBottom <= screenH * 0.85;

      const navBarFallback =
        Platform.OS === 'android'
          ? insetsBottomRef.current > 0
            ? insetsBottomRef.current
            : 36
          : 0;

      const effectiveKbTopY = hasValidScreenY
        ? kbScreenY
        : Math.max(0, screenH - kbH - navBarFallback);

      const trueKbHeight = Math.max(kbH, Math.round(screenH - effectiveKbTopY));
      keyboardTopYRef.current = effectiveKbTopY;
      setKeyboardHeight(trueKbHeight);

      const applyFallback = () => {
        const bottomInset = subtractBottomInset ? insetsBottomRef.current : 0;
        const base = Math.max(kbH, trueKbHeight - bottomInset);
        const nextOffset = base > 0 ? Math.round(base + extraPadding) : 0;
        setOffset((prev) => (Math.abs(prev - nextOffset) <= 1 ? prev : nextOffset));
      };

      const node = containerRef.current;
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((_x, y, _w, h) => {
          if (lastKbRef.current.kbH <= 0) return;
          if (h <= 0) {
            if (forceOffset || Platform.OS === 'ios') {
              applyFallback();
            }
            return;
          }

          // On non-edge-to-edge Android, ReactSurfaceView subtracts statusBar height from
          // measureInWindow Y, whereas mVisibleViewArea.bottom starts at y=0 (top of screen).
          const topBarAdjust =
            Platform.OS === 'android' && !isEdgeToEdge ? insetsTopRef.current : 0;
          const containerBottomScreenY = Math.round(y + h + topBarAdjust);
          const rawOverlap = containerBottomScreenY - effectiveKbTopY;

          let nextOffset = rawOverlap > 2 ? Math.round(rawOverlap + extraPadding) : 0;
          if (forceOffset && nextOffset === 0 && rawOverlap > -20) {
            // Inside a Modal whose window wasn't natively shrunk, ensure we never under-pad.
            const minModalBase = Math.max(
              0,
              trueKbHeight - (subtractBottomInset ? insetsBottomRef.current : 0)
            );
            if (h >= screenH - 120 && minModalBase > 0) {
              nextOffset = Math.round(minModalBase + extraPadding);
            }
          }

          setOffset((prev) => (Math.abs(prev - nextOffset) <= 1 ? prev : nextOffset));
        });
      } else {
        applyFallback();
      }
    },
    [extraPadding, forceOffset, subtractBottomInset]
  );

  const onContainerLayout = useCallback(
    (_e: LayoutChangeEvent) => {
      const { kbH, kbScreenY } = lastKbRef.current;
      if (kbH > 0) {
        recompute(kbH, kbScreenY);
      }
    },
    [recompute]
  );

  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const clearTimers = () => {
      while (timers.length > 0) {
        const t = timers.pop();
        if (t) clearTimeout(t);
      }
    };

    const scheduleMeasures = (kbH: number, kbScreenY: number) => {
      clearTimers();
      recompute(kbH, kbScreenY);

      // Re-measure as IME animation & SafeAreaView insets settle (e.g. nav bar reveal)
      for (const delay of [60, 180, 340]) {
        timers.push(
          setTimeout(() => {
            if (lastKbRef.current.kbH > 0) {
              recompute(lastKbRef.current.kbH, lastKbRef.current.kbScreenY);
              if (delay >= 180) {
                scrollFocusedInputIntoView();
              }
            }
          }, delay)
        );
      }
    };

    const handleMetrics = (coords?: { height?: number; screenY?: number } | null) => {
      const kbH = Math.round(coords?.height ?? 0);
      const kbScreenY = Math.round(coords?.screenY ?? 0);
      if (kbH <= 0) return;
      lastKbRef.current = { kbH, kbScreenY };
      scheduleMeasures(kbH, kbScreenY);
    };

    const onShow = (e: KeyboardEvent) => {
      handleMetrics(e.endCoordinates);
    };

    const onHide = () => {
      clearTimers();
      lastKbRef.current = { kbH: 0, kbScreenY: 0 };
      keyboardTopYRef.current = 0;
      setKeyboardHeight(0);
      setOffset(0);
    };

    // Hydrate immediately if component mounts while the keyboard is already open
    if (Keyboard.isVisible?.()) {
      const existing = Keyboard.metrics?.();
      if (existing && existing.height > 0) {
        handleMetrics(existing);
      }
    }

    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subs = [
      Keyboard.addListener(showEv, onShow),
      Keyboard.addListener(hideEv, onHide),
    ];
    if (Platform.OS === 'ios') {
      subs.push(Keyboard.addListener('keyboardWillChangeFrame', onShow));
    } else {
      subs.push(Keyboard.addListener('keyboardDidChangeFrame', onShow));
    }

    return () => {
      clearTimers();
      for (const s of subs) s.remove();
    };
  }, [recompute, scrollFocusedInputIntoView]);

  return {
    containerRef,
    keyboardHeight,
    keyboardVisible: keyboardHeight > 0,
    offset,
    onContainerLayout,
    onScroll,
    scrollFocusedInputIntoView,
  };
}