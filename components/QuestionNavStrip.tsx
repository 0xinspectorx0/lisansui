import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { navMetrics, navScrollX } from '../lib/quizNav';

export interface QuestionNavColors {
  surfaceSecondary: string;
  textSecondary: string;
  border: string;
  primary: string;
  primarySoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
}

interface Props {
  questions: { id: string | number; answer: number }[];
  answers: Record<number, number>;
  currentIndex: number;
  onSelect: (index: number) => void;
  colors: QuestionNavColors;
}

/**
 * Test ekranının üstündeki soru numarası şeridi.
 *
 *  - En fazla 20 numara ekrana TAM sığar (lib/quizNav.ts → navMetrics).
 *  - 20'den fazla soruda şerit yatay kaydırılır:
 *      • Web/masaüstü: fare şeridin ÜZERİNDEYKEN (tıklamadan) tekerlek ileri/geri
 *        kaydırır — dikey tekerlek hareketi yatay kaydırmaya çevrilir.
 *      • Mobil (native ve mobil tarayıcı): parmakla basılı tutup sürükleyerek.
 *  - Geçerli soru şeritte görünür kalır (ortalanır).
 */
export const QuestionNavStrip: React.FC<Props> = ({ questions, answers, currentIndex, onSelect, colors }) => {
  const total = questions.length;
  const [width, setWidth] = useState(0);
  const nav = navMetrics(width, total);
  const scrollRef = useRef<ScrollView | null>(null);

  // Web: tekerlek dinleyicisi, kaydırılabilir DOM düğümü oluştuğu anda bağlanır.
  const wheelCleanup = useRef<(() => void) | null>(null);
  const setScrollRef = useCallback((instance: ScrollView | null) => {
    scrollRef.current = instance;
    wheelCleanup.current?.();
    wheelCleanup.current = null;
    if (Platform.OS !== 'web' || !instance) return;
    const node: any = (instance as any).getScrollableNode?.() ?? instance;
    if (!node?.addEventListener) return;
    const onWheel = (e: WheelEvent) => {
      if (node.scrollWidth <= node.clientWidth + 1) return; // kaydırılacak yer yok
      const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!raw) return;
      const step = e.deltaMode === 1 ? raw * 16 : e.deltaMode === 2 ? raw * node.clientWidth : raw;
      const before = node.scrollLeft;
      node.scrollLeft = before + step;
      // Yalnız şerit gerçekten kaydıysa sayfanın kaymasını engelle; uçlarda sayfa kayabilir.
      if (node.scrollLeft !== before) e.preventDefault();
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    wheelCleanup.current = () => node.removeEventListener('wheel', onWheel);
  }, []);
  useEffect(() => () => wheelCleanup.current?.(), []);

  // Geçerli soru görünür kalsın.
  useEffect(() => {
    if (!nav.scrolls || !width) return;
    scrollRef.current?.scrollTo({ x: navScrollX(currentIndex, navMetrics(width, total), width), animated: true });
  }, [currentIndex, nav.scrolls, width, total]);

  return (
    <View style={styles.wrap} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={setScrollRef}
        horizontal
        scrollEnabled={nav.scrolls}
        showsHorizontalScrollIndicator={Platform.OS === 'web' && nav.scrolls}
        // Mobil: parmak bir numaranın üzerinden başlasa da sürükleme kaydırır.
        directionalLockEnabled
        decelerationRate="fast"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingHorizontal: nav.pad, gap: nav.gap }]}
        testID="question-nav-strip"
      >
        {questions.map((q, idx) => {
          const ans = answers[idx];
          const isCurrent = idx === currentIndex;
          const hasAns = ans !== undefined;
          const right = hasAns && ans === q.answer;

          let bg = colors.surfaceSecondary;
          let txt = colors.textSecondary;
          let border = colors.border;
          if (isCurrent) {
            border = colors.primary;
            txt = colors.primary;
            bg = colors.primarySoft;
          } else if (hasAns) {
            bg = right ? colors.successSoft : colors.dangerSoft;
            border = right ? colors.success : colors.danger;
            txt = right ? colors.success : colors.danger;
          }

          return (
            <Pressable
              key={`${q.id}_${idx}`}
              onPress={() => onSelect(idx)}
              hitSlop={{ top: 6, bottom: 6 }}
              style={[styles.dot, { width: nav.dot, backgroundColor: bg, borderColor: border }]}
            >
              <Text numberOfLines={1} style={[styles.dotText, { color: txt, fontSize: nav.font }]}>
                {idx + 1}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    paddingVertical: 8,
  },
  content: {
    flexDirection: 'row',
  },
  dot: {
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: {
    fontWeight: '700',
  },
});
