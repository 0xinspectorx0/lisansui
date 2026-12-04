import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import type { ThemeColors } from '../lib/theme';
import { parseTipCard } from '../lib/tipCard';
import { tipText } from '../lib/tipCourse';

interface Props {
  tip: string;
  indexLabel: string;
  /** Kartın dersi (karışık destede her kartta gösterilir). */
  courseLabel?: string;
  /** Kartın konusu (her kartın üstünde yazılır). */
  topicLabel?: string | null;
  saved: boolean;
  learned: boolean;
  colors: ThemeColors;
  onToggleSaved: () => void;
  onToggleLearned: () => void;
}

const HALF_FLIP_MS = 150;

/**
 * Hap bilgi soru kartı: ön yüzde soru (“:” yerine “?”), dokununca kart döner ve
 * cevap açılır; cevabın altında “Öğrendim” düğmesi. Tekrar dokunmak soruya döner.
 * “:” içermeyen eski maddeler düz bilgi kartı olarak (dönmeden) gösterilir.
 */
export const TipFlashcard: React.FC<Props> = ({
  tip,
  indexLabel,
  courseLabel,
  topicLabel,
  saved,
  learned,
  colors,
  onToggleSaved,
  onToggleLearned,
}) => {
  const card = useMemo(() => parseTipCard(tip), [tip]);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const flip = useRef(new Animated.Value(0)).current;
  const busy = useRef(false);

  // Yeni kart her zaman soru yüzüyle açılır.
  useEffect(() => {
    flip.stopAnimation();
    flip.setValue(0);
    busy.current = false;
    setSide('front');
  }, [tip, flip]);

  const turn = () => {
    if (!card || busy.current) return;
    busy.current = true;
    const native = Platform.OS !== 'web';
    Animated.timing(flip, {
      toValue: 1,
      duration: HALF_FLIP_MS,
      easing: Easing.in(Easing.quad),
      useNativeDriver: native,
    }).start(({ finished }) => {
      if (!finished) {
        busy.current = false;
        return;
      }
      // Kart kenardan göründüğü anda (90°) yüz değişir, sonra diğer yönden açılır.
      setSide(s => (s === 'front' ? 'back' : 'front'));
      flip.setValue(-1);
      Animated.timing(flip, {
        toValue: 0,
        duration: HALF_FLIP_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: native,
      }).start(() => {
        busy.current = false;
      });
    });
  };

  const rotateY = flip.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-90deg', '0deg', '90deg'],
  });

  const learnedButton = (
    <Pressable
      onPress={onToggleLearned}
      testID="tip-learned-button"
      accessibilityRole="button"
      style={[
        styles.learnedBtn,
        {
          backgroundColor: learned ? colors.successSoft : colors.success,
          borderColor: colors.success,
        },
      ]}
    >
      <Ionicons
        name={learned ? 'checkmark-circle' : 'checkmark-done'}
        size={18}
        color={learned ? colors.success : '#FFFFFF'}
      />
      <Text style={[styles.learnedBtnText, { color: learned ? colors.success : '#FFFFFF' }]}>
        {learned ? 'Öğrenildi' : 'Öğrendim'}
      </Text>
    </Pressable>
  );

  const body = (
    <>
      <View style={styles.top}>
        <View style={styles.pills}>
          <View style={[styles.indexPill, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.indexPillText, { color: colors.primary }]}>{indexLabel}</Text>
          </View>
          {!!courseLabel && (
            <View
              testID="tip-course-pill"
              style={[styles.sidePill, { backgroundColor: colors.surfaceSecondary }]}
            >
              <Text style={[styles.sidePillText, { color: colors.textSecondary }]}>
                {courseLabel.toLocaleUpperCase('tr-TR')}
              </Text>
            </View>
          )}
          {card && (
            <View
              style={[
                styles.sidePill,
                { backgroundColor: side === 'front' ? colors.warningSoft : colors.successSoft },
              ]}
            >
              <Text
                style={[
                  styles.sidePillText,
                  { color: side === 'front' ? colors.warning : colors.success },
                ]}
              >
                {side === 'front' ? 'SORU' : 'CEVAP'}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={onToggleSaved}
          hitSlop={10}
          accessibilityLabel={saved ? 'Kaydı kaldır' : 'Kaydet'}
          style={[
            styles.bookmarkCircle,
            { backgroundColor: saved ? colors.warningSoft : colors.surfaceSecondary },
          ]}
        >
          <Ionicons
            name={saved ? 'bookmark' : 'bookmark-outline'}
            size={18}
            color={saved ? colors.warning : colors.textSecondary}
          />
        </Pressable>
      </View>

      {!!topicLabel && (
        <View style={styles.topicRow} testID="tip-topic">
          <Ionicons name="pricetag-outline" size={13} color={colors.primary} />
          <Text style={[styles.topicText, { color: colors.primary }]} numberOfLines={2}>
            {topicLabel}
          </Text>
        </View>
      )}

      {!card ? (
        <View style={styles.center}>
          <Text style={[styles.mainText, { color: colors.text }]} testID="tip-plain-text">
            {tipText(tip)}
          </Text>
          <View style={styles.learnedWrap}>{learnedButton}</View>
        </View>
      ) : side === 'front' ? (
        <View style={styles.center}>
          <Text style={[styles.mainText, { color: colors.text }]} testID="tip-question">
            {card.question}
          </Text>
        </View>
      ) : (
        <View style={styles.center}>
          <Text style={[styles.questionSmall, { color: colors.textSecondary }]} numberOfLines={3}>
            {card.question}
          </Text>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Text style={[styles.mainText, { color: colors.text }]} testID="tip-answer">
            {card.answer}
          </Text>
          {/* Öğrendim: doğrudan cevabın altında */}
          <View style={styles.learnedWrap}>{learnedButton}</View>
        </View>
      )}

      <View style={styles.bottom}>
        {card && (
          <View style={styles.hintRow}>
            <Ionicons name="sync-outline" size={13} color={colors.textMuted} />
            <Text style={[styles.hintText, { color: colors.textMuted }]}>
              {side === 'front' ? 'Cevabı görmek için karta dokun' : 'Soruya dönmek için karta dokun'}
            </Text>
          </View>
        )}
      </View>
    </>
  );

  const cardStyle = [
    styles.card,
    { backgroundColor: colors.surface, borderColor: side === 'back' ? colors.success : colors.border },
  ];

  return (
    <Animated.View style={[styles.flipWrap, { transform: [{ perspective: 1000 }, { rotateY }] }]}>
      {card ? (
        <Pressable
          onPress={turn}
          testID="tip-card"
          // İçinde Öğrendim/Kaydet düğmeleri var: webde <button> içinde <button> olmaması için rol verilmez.
          accessibilityHint="Kartı çevirir"
          accessibilityLabel={side === 'front' ? 'Kartı çevir, cevabı göster' : 'Kartı çevir, soruyu göster'}
          style={({ pressed }) => [...cardStyle, { opacity: pressed ? 0.97 : 1 }]}
        >
          {body}
        </Pressable>
      ) : (
        <View style={cardStyle} testID="tip-card">
          {body}
        </View>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  flipWrap: {
    flexGrow: 1,
    flexShrink: 0,
    marginTop: 6,
  },
  card: {
    flexGrow: 1,
    minHeight: 260,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    justifyContent: 'space-between',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pills: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
  },
  indexPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  indexPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  sidePill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sidePillText: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  topicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  topicText: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  bookmarkCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 16,
  },
  mainText: {
    fontSize: 20,
    lineHeight: 30,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  questionSmall: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'center',
  },
  divider: {
    height: 1,
    alignSelf: 'center',
    width: 48,
    marginVertical: 14,
  },
  bottom: {
    alignItems: 'center',
    gap: 10,
  },
  learnedWrap: {
    marginTop: 22,
    width: '100%',
  },
  learnedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  learnedBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  hintText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
