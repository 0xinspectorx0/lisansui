import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

const PIXELS_PER_SECOND = 24;
const GAP = 56;

/** A seamless, slow-moving announcement; screen readers receive the text once. */
export function AnnouncementTicker({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const message = text.replace(/\s+/g, ' ').trim();
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  // Until the system preference is known, show readable static text.
  const [reduceMotion, setReduceMotion] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => { if (active) setReduceMotion(false); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const app = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => { active = false; motion?.remove(); app.remove(); };
  }, []);

  useEffect(() => {
    offset.setValue(0);
    if (!message || !viewportWidth || !textWidth || reduceMotion || !focused || !foreground) return;
    const distance = textWidth + GAP;
    const loop = Animated.loop(Animated.timing(offset, {
      toValue: -distance,
      duration: Math.round(distance / PIXELS_PER_SECOND * 1000),
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    }));
    loop.start();
    return () => loop.stop();
  }, [message, viewportWidth, textWidth, reduceMotion, focused, foreground, offset]);

  if (!message) return null;
  const copies = Math.max(2, Math.ceil(viewportWidth / (textWidth + GAP)) + 1);
  return (
    <View
      accessible
      accessibilityLabel={message}
      onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
      style={styles.viewport}
    >
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.measure}>
        <Text numberOfLines={1} onLayout={event => setTextWidth(event.nativeEvent.layout.width)} style={[style, styles.measureText]}>{message}</Text>
      </View>
      {reduceMotion || !textWidth ? (
        <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={style}>{message}</Text>
      ) : (
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.track, { width: (textWidth + GAP) * copies, transform: [{ translateX: offset }] }]}>
          {Array.from({ length: copies }, (_, index) => (
            <Text key={index} numberOfLines={1} style={[style, { width: textWidth, marginRight: GAP }]}>{message}</Text>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minWidth: 0, overflow: 'hidden' },
  measure: { position: 'absolute', left: 0, top: 0, width: 100000, flexDirection: 'row', opacity: 0 },
  measureText: { flexShrink: 0 },
  track: { flexDirection: 'row', alignItems: 'center' },
});
