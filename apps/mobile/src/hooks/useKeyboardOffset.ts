import { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  type KeyboardEvent,
  type ScaledSize,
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
 * Computes the exact bottom padding needed to keep a chat composer or input bar
 * cleanly above the soft keyboard on ALL Android (<=14 adjustResize AND 15/16 edge-to-edge)
 * and iOS devices without ever double-padding or letting the keyboard cover the input.
 */
export function useKeyboardOffset(options: UseKeyboardOffsetOptions = {}) {
  const { forceOffset = false, extraPadding = 6, subtractBottomInset = true } = options;
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [offset, setOffset] = useState(0);

  const baselineWinHRef = useRef(Dimensions.get('window').height);
  const lastKbHRef = useRef(0);
  const insetsBottomRef = useRef(insets.bottom);
  insetsBottomRef.current = insets.bottom;

  useEffect(() => {
    let recheckTimer: ReturnType<typeof setTimeout> | null = null;

    const computeOffset = (kbH: number) => {
      if (kbH <= 0) {
        setKeyboardHeight(0);
        setOffset(0);
        return;
      }

      setKeyboardHeight(kbH);
      const currentWinH = Dimensions.get('window').height;
      const winShrink = baselineWinHRef.current - currentWinH;

      // On Android <= 14 where softwareKeyboardLayoutMode="resize" actually shrank the window,
      // the OS already lifted the layout above the keyboard — add 0 so we don't double-pad.
      if (!forceOffset && Platform.OS === 'android' && winShrink >= kbH * 0.45) {
        setOffset(0);
        return;
      }

      const bottomInset = subtractBottomInset ? insetsBottomRef.current : 0;
      setOffset(Math.max(0, kbH - bottomInset) + extraPadding);
    };

    const onShow = (e: KeyboardEvent) => {
      const kbH = Math.round(e.endCoordinates?.height ?? 0);
      lastKbHRef.current = kbH;
      computeOffset(kbH);

      // Re-check shortly after in case Android adjustResize completes after keyboardDidShow
      if (recheckTimer) clearTimeout(recheckTimer);
      recheckTimer = setTimeout(() => {
        if (lastKbHRef.current > 0) {
          computeOffset(lastKbHRef.current);
        }
      }, 120);
    };

    const onHide = () => {
      if (recheckTimer) {
        clearTimeout(recheckTimer);
        recheckTimer = null;
      }
      lastKbHRef.current = 0;
      setKeyboardHeight(0);
      setOffset(0);
      // Refresh unshrunk baseline height once keyboard is gone
      setTimeout(() => {
        if (lastKbHRef.current === 0) {
          baselineWinHRef.current = Dimensions.get('window').height;
        }
      }, 80);
    };

    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEv, onShow);
    const subHide = Keyboard.addListener(hideEv, onHide);
    const subDim = Dimensions.addEventListener('change', ({ window }: { window: ScaledSize }) => {
      if (lastKbHRef.current === 0) {
        baselineWinHRef.current = window.height;
      } else {
        computeOffset(lastKbHRef.current);
      }
    });

    return () => {
      if (recheckTimer) clearTimeout(recheckTimer);
      subShow.remove();
      subHide.remove();
      subDim.remove();
    };
  }, [forceOffset, extraPadding, subtractBottomInset]);

  return { keyboardHeight, offset };
}
