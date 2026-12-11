import { useEffect, useRef, type RefObject } from 'react';
import { AccessibilityInfo, findNodeHandle, type HostInstance } from 'react-native';

// Ekran geçişi/yeniden çizim bitince odak verilsin diye kısa gecikme.
export const FOCUS_DELAY_MS = 150;

// Ekran okuyucu odağını verilen görünüme taşır (VoiceOver ve TalkBack).
export function focusNode(node: unknown): void {
  if (!node) return;
  const handle = findNodeHandle(node as never);
  if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle);
}

// Bileşen bağlanınca (enabled iken) ref'teki görünüme odak verir; temizliği yapar.
export function useFocusOnMount(enabled = true): RefObject<HostInstance | null> {
  const ref = useRef<HostInstance | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const id = setTimeout(() => focusNode(ref.current), FOCUS_DELAY_MS);
    return () => clearTimeout(id);
  }, [enabled]);
  return ref;
}
