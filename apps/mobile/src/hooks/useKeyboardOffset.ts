import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  type KeyboardEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface UseKeyboardOffsetOptions {
  /** Always apply keyboard height offset (e.g. inside RN Modal on Android where adjustResize does not shrink). */
  forceOffset?: boolean;
  /** Extra breathing room in px above the keyboard top edge. */
  extraPadding?: number;
  /** Whether the parent container already reserves insets.bottom (e.g. SafeAreaView edges={['bottom']}). */
  subtractBottomInset?: boolean;
}

/**
 * Measures the ACTUAL rendered container's onLayout height (instead of trusting Dimensions.get('window'),
 * which can report a shrunk height on Android 15/16 edge-to-edge even when react-native-screens did NOT shrink).
 *
 * Attach `onContainerLayout` to an OUTER unpadded `<View style={{ flex: 1 }}>`, and apply `paddingBottom: offset`
 * to an INNER `<View style={{ flex: 1, paddingBottom: offset }}>`.
 */
export function useKeyboardOffset(options: UseKeyboardOffsetOptions = {}) {
  const { forceOffset = false, extraPadding = 10, subtractBottomInset = true } = options;
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [offset, setOffset] = useState(0);

  const baselineLayoutHRef = useRef(0);
  const currentLayoutHRef = useRef(0);
  const lastKbHRef = useRef(0);
  const insetsBottomRef = useRef(insets.bottom);
  insetsBottomRef.current = insets.bottom;

  const recompute = useCallback(
    (kbH: number) => {
      if (kbH <= 0) {
        setKeyboardHeight(0);
        setOffset(0);
        return;
      }

      setKeyboardHeight(kbH);

      const hasBaseline = baselineLayoutHRef.current > 0 && currentLayoutHRef.current > 0;
      const actualViewShrink = hasBaseline
        ? Math.max(0, baselineLayoutHRef.current - currentLayoutHRef.current)
        : 0;

      // Only skip padding when our ACTUAL rendered container view physically shrank for the keyboard.
      if (!forceOffset && Platform.OS === 'android' && actualViewShrink >= kbH * 0.45) {
        setOffset(0);
        return;
      }

      const bottomInset = subtractBottomInset ? insetsBottomRef.current : 0;
      setOffset(Math.max(0, kbH - actualViewShrink - bottomInset) + extraPadding);
    },
    [forceOffset, extraPadding, subtractBottomInset]
  );

  const onContainerLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = Math.round(e.nativeEvent.layout.height);
      if (h <= 0) return;
      currentLayoutHRef.current = h;
      if (lastKbHRef.current === 0) {
        baselineLayoutHRef.current = h;
      } else {
        recompute(lastKbHRef.current);
      }
    },
    [recompute]
  );

  useEffect(() => {
    let recheckTimer: ReturnType<typeof setTimeout> | null = null;

    const onShow = (e: KeyboardEvent) => {
      const kbH = Math.round(e.endCoordinates?.height ?? 0);
      lastKbHRef.current = kbH;
      recompute(kbH);

      // Re-check once after OS animation settles in case adjustResize shrinks onLayout slightly later
      if (recheckTimer) clearTimeout(recheckTimer);
      recheckTimer = setTimeout(() => {
        if (lastKbHRef.current > 0) {
          recompute(lastKbHRef.current);
        }
      }, 140);
    };

    const onHide = () => {
      if (recheckTimer) {
        clearTimeout(recheckTimer);
        recheckTimer = null;
      }
      lastKbHRef.current = 0;
      setKeyboardHeight(0);
      setOffset(0);
      if (currentLayoutHRef.current > 0) {
        baselineLayoutHRef.current = currentLayoutHRef.current;
      }
    };

    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEv, onShow);
    const subHide = Keyboard.addListener(hideEv, onHide);

    return () => {
      if (recheckTimer) clearTimeout(recheckTimer);
      subShow.remove();
      subHide.remove();
    };
  }, [recompute]);

  return { keyboardHeight, offset, onContainerLayout };
}
