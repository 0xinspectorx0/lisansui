import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppTheme } from '../lib/theme';

export interface TopicCarpetOption {
  key: string;
  label: string;
  count: number;
  /** Uyarı tonu (ör. “konu seçilmemiş”). */
  warning?: boolean;
}

/** Açılan listenin en fazla yüksekliği; daha uzunsa liste içinde kaydırılır. */
export const CARPET_MAX_HEIGHT = 320;
/** Halının açılma hızı: piksel başına milisaniye (sabit hız → “serilme” hissi). */
export const CARPET_MS_PER_PX = 3.2;
export const CARPET_MIN_MS = 450;
export const CARPET_MAX_MS = 1200;
/** Toplanma açılmadan bu oranda daha hızlı. */
const CLOSE_FACTOR = 0.6;
/** Yaklaşık satır yüksekliği (ölçüm gelene kadar). */
const ROW_GUESS = 46;

/** Açılma süresi: görünür yüksekliğe göre, alt/üst sınırlı. */
export function carpetDuration(visibleHeight: number): number {
  return Math.round(Math.min(CARPET_MAX_MS, Math.max(CARPET_MIN_MS, visibleHeight * CARPET_MS_PER_PX)));
}

/**
 * Bir satırın görünme aralığı (0–1 ilerleme cinsinden): halının ucu satırın
 * üst kenarına gelince belirmeye başlar, alt kenarını geçince tam görünür.
 */
export function rowRevealRange(top: number, height: number, visibleHeight: number): [number, number] {
  if (visibleHeight <= 0) return [0, 1];
  const a = Math.min(Math.max(top / visibleHeight, 0), 0.999);
  const b = Math.min(Math.max((top + height) / visibleHeight, a + 0.001), 1);
  return [a, b];
}

/**
 * Hap bilgi konu seçici: başlığa dokununca konular yukarıdan aşağı “halı gibi”
 * serilir — halının rulosu sabit hızla aşağı iner, konular ucun geçtiği sırayla
 * TEK TEK belirir. Seçim yapınca halı yukarı sarılarak toplanır.
 */
export const TipTopicCarpet: React.FC<{
  options: TopicCarpetOption[];
  value: string;
  onChange: (key: string) => void;
  testID?: string;
  /** Başlıktaki küçük etiket (varsayılan “Konu”). */
  label?: string;
  /** Seçim yokken (value seçeneklerde değilse) başlıkta yazan metin. */
  placeholder?: string;
  /** Kapsayıcı stili (varsayılan: ekran kenarından 18 px boşluk). */
  style?: StyleProp<ViewStyle>;
  /** Seçim yokken başlık uyarı renginde çerçevelenir (zorunlu alan). */
  required?: boolean;
}> = ({ options, value, onChange, testID = 'tip-topic-carpet', label = 'Konu', placeholder, style, required }) => {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [contentH, setContentH] = useState(0);
  const [rowTops, setRowTops] = useState<Record<string, { y: number; h: number }>>({});
  const progress = useRef(new Animated.Value(0)).current;
  const visibleH = Math.min(contentH || options.length * ROW_GUESS, CARPET_MAX_HEIGHT);

  const valueRef = useRef(0);
  useEffect(() => {
    const id = progress.addListener(({ value: v }) => {
      valueRef.current = v;
    });
    return () => progress.removeListener(id);
  }, [progress]);

  useEffect(() => {
    const full = carpetDuration(visibleH);
    // Kalan yol kadar süre: yarıda tersine dönünce hız sabit kalır.
    const current = valueRef.current;
    const remaining = open ? 1 - current : current;
    if (remaining <= 0) return;
    const anim = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: Math.max(120, (open ? full : full * CLOSE_FACTOR) * remaining),
      // Sabit hız: halı serilir gibi; yalnız en sonda hafif yavaşlar.
      easing: open ? Easing.bezier(0.25, 0.1, 0.4, 1) : Easing.in(Easing.quad),
      // Yükseklik canlandırılıyor → yerel sürücü kullanılamaz.
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [open, progress, visibleH]);

  const found = options.find(o => o.key === value);
  // Yer tutucu verilmişse seçim yokken ilk seçenek seçilmiş gibi gösterilmez.
  const selected = found ?? (placeholder ? undefined : options[0]);
  const missing = !!required && !found;
  const height = progress.interpolate({ inputRange: [0, 1], outputRange: [0, visibleH] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  // Rulo: halının ucunda kalın bir çubuk; tam açılınca kaybolur.
  const rollOpacity = progress.interpolate({ inputRange: [0, 0.02, 0.9, 1], outputRange: [0, 1, 1, 0] });

  return (
    <View style={style ?? styles.wrap} testID={testID}>
      <Pressable
        testID={`${testID}-toggle`}
        onPress={() => setOpen(o => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label} seç: ${selected?.label ?? placeholder ?? ''}`}
        style={[
          styles.head,
          {
            backgroundColor: colors.surface,
            borderColor: open ? colors.primary : missing ? colors.warning : colors.border,
            borderBottomLeftRadius: open ? 4 : 14,
            borderBottomRightRadius: open ? 4 : 14,
          },
        ]}
      >
        <Ionicons name="layers-outline" size={16} color={colors.primary} />
        <Text style={[styles.headLabel, { color: colors.textMuted }]}>{label}</Text>
        <Text
          style={[styles.headValue, { color: selected ? colors.text : missing ? colors.warning : colors.textMuted }]}
          numberOfLines={1}
          testID={`${testID}-value`}
        >
          {selected?.label ?? placeholder ?? 'Tüm konular'}
        </Text>
        {selected ? <Text style={[styles.headCount, { color: colors.primary }]}>{selected.count}</Text> : null}
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
        </Animated.View>
      </Pressable>

      {/* Halı: kapalıyken 0 yükseklik; içerik ölçülür, yükseklik ona doğru serilir. */}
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
              const pos = rowTops[o.key] ?? { y: i * ROW_GUESS, h: ROW_GUESS };
              const [a, b] = rowRevealRange(pos.y, pos.h, visibleH);
              const rowOpacity = progress.interpolate({ inputRange: [a, b], outputRange: [0, 1], extrapolate: 'clamp' });
              const rowShift = progress.interpolate({ inputRange: [a, b], outputRange: [-14, 0], extrapolate: 'clamp' });
              return (
                <Animated.View
                  key={o.key}
                  testID={`${testID}-row-${o.key}`}
                  onLayout={e => {
                    const { y, height: h } = e.nativeEvent.layout;
                    const prev = rowTops[o.key];
                    if (!prev || prev.y !== y || prev.h !== h) setRowTops(r => ({ ...r, [o.key]: { y, h } }));
                  }}
                  style={{ opacity: rowOpacity, transform: [{ translateY: rowShift }] }}
                >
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
                      color={active ? colors.primary : o.warning ? colors.warning : colors.textMuted}
                    />
                    <Text
                      style={[styles.rowLabel, { color: active ? colors.primary : o.warning ? colors.warning : colors.text }]}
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

        {/* Rulo: halının ucundaki sarılı kısım — serilirken aşağı iner. */}
        <Animated.View
          pointerEvents="none"
          testID={`${testID}-roll`}
          style={[
            styles.roll,
            { opacity: rollOpacity, backgroundColor: colors.primarySoft, borderColor: colors.primary },
          ]}
        >
          <View style={[styles.rollCore, { backgroundColor: colors.primary }]} />
        </Animated.View>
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
  roll: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 14,
    borderTopWidth: 1,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: -2 },
    elevation: 3,
  },
  rollCore: {
    width: '92%',
    height: 3,
    borderRadius: 2,
    opacity: 0.35,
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
