import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppTheme } from '../lib/theme';

export interface TopicCarpetOption {
  key: string;
  label: string;
  count: number;
}

/** Açılan listenin en fazla yüksekliği; daha uzunsa liste içinde kaydırılır. */
export const CARPET_MAX_HEIGHT = 320;
const DURATION = 340;

/**
 * Hap bilgi konu seçici: başlığa dokununca konular yukarıdan aşağı “halı gibi”
 * açılır (yükseklik büyür, satırlar sırayla belirir). Seçim yapınca halı
 * kendiliğinden toplanır.
 */
export const TipTopicCarpet: React.FC<{
  options: TopicCarpetOption[];
  value: string;
  onChange: (key: string) => void;
  testID?: string;
}> = ({ options, value, onChange, testID = 'tip-topic-carpet' }) => {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [contentH, setContentH] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? DURATION : DURATION * 0.7,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      // Yükseklik canlandırılıyor → yerel sürücü kullanılamaz.
      useNativeDriver: false,
    }).start();
  }, [open, progress]);

  const selected = options.find(o => o.key === value) ?? options[0];
  const height = progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.min(contentH, CARPET_MAX_HEIGHT)] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const n = Math.max(options.length, 1);

  return (
    <View style={styles.wrap} testID={testID}>
      <Pressable
        testID={`${testID}-toggle`}
        onPress={() => setOpen(o => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Konu seç: ${selected?.label ?? ''}`}
        style={[
          styles.head,
          {
            backgroundColor: colors.surface,
            borderColor: open ? colors.primary : colors.border,
            borderBottomLeftRadius: open ? 4 : 14,
            borderBottomRightRadius: open ? 4 : 14,
          },
        ]}
      >
        <Ionicons name="layers-outline" size={16} color={colors.primary} />
        <Text style={[styles.headLabel, { color: colors.textMuted }]}>Konu</Text>
        <Text style={[styles.headValue, { color: colors.text }]} numberOfLines={1}>
          {selected?.label ?? 'Tüm konular'}
        </Text>
        <Text style={[styles.headCount, { color: colors.primary }]}>{selected?.count ?? 0}</Text>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
        </Animated.View>
      </Pressable>

      {/* Halı: kapalıyken 0 yükseklik; içerik ölçülür, yükseklik ona doğru açılır. */}
      <Animated.View
        style={[
          styles.carpet,
          {
            height,
            borderColor: colors.primary,
            backgroundColor: colors.surface,
            borderWidth: open ? 1 : 0,
          },
        ]}
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        testID={`${testID}-panel`}
      >
        <View
          style={styles.measure}
          onLayout={e => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h && h !== contentH) setContentH(h);
          }}
        >
          <ScrollView
            style={{ maxHeight: CARPET_MAX_HEIGHT }}
            nestedScrollEnabled
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
          >
            {options.map((o, i) => {
              const active = o.key === value;
              // Satırlar sırayla belirir: halının ucu aşağı indikçe açılır.
              const start = (i / n) * 0.6;
              const rowOpacity = progress.interpolate({
                inputRange: [start, Math.min(start + 0.4, 1)],
                outputRange: [0, 1],
                extrapolate: 'clamp',
              });
              const rowShift = progress.interpolate({
                inputRange: [start, Math.min(start + 0.4, 1)],
                outputRange: [-10, 0],
                extrapolate: 'clamp',
              });
              return (
                <Animated.View key={o.key} style={{ opacity: rowOpacity, transform: [{ translateY: rowShift }] }}>
                  <Pressable
                    testID={`${testID}-option-${o.key}`}
                    onPress={() => {
                      onChange(o.key);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        backgroundColor: active ? colors.primarySoft : pressed ? colors.background : 'transparent',
                        borderBottomColor: colors.border,
                        borderBottomWidth: i === options.length - 1 ? 0 : StyleSheet.hairlineWidth,
                      },
                    ]}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={16}
                      color={active ? colors.primary : colors.textMuted}
                    />
                    <Text
                      style={[styles.rowLabel, { color: active ? colors.primary : colors.text }]}
                      numberOfLines={2}
                    >
                      {o.label}
                    </Text>
                    <View style={[styles.rowBadge, { backgroundColor: active ? colors.primary : colors.background }]}>
                      <Text style={[styles.rowBadgeText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>
                        {o.count}
                      </Text>
                    </View>
                  </Pressable>
                </Animated.View>
              );
            })}
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 14,
  },
  headLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  headValue: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '700',
  },
  headCount: {
    fontSize: 13,
    fontWeight: '800',
  },
  carpet: {
    overflow: 'hidden',
    borderTopWidth: 0,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    marginTop: -1,
  },
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  rowLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '600',
  },
  rowBadge: {
    minWidth: 28,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    alignItems: 'center',
  },
  rowBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
