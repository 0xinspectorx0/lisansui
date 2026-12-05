import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';

import { useAppTheme } from '../lib/theme';
import { VipLockedScreen, useVipLocked } from '../components/admin/VipGate';
import { useApp } from '../lib/AppContext';
import { TipFlashcard } from '../components/TipFlashcard';
import { TipTopicCarpet } from '../components/TipTopicCarpet';
import { parseTipCard } from '../lib/tipCard';
import { useMembership } from '../lib/MembershipContext';
import { GUEST_TIP_LIMIT, tipsVisibleTo } from '../lib/tipAccess';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MIXED_DECK,
  buildTipDecks,
  ALL_TOPICS,
  buildTopicOptions,
  filterTipsByTopic,
  orderLike,
  shuffleTips,
  tipDeckOf,
  tipKey,
  tipText,
  tipTopicOf,
} from '../lib/tipCourse';
import { useTipCourses } from '../lib/useTipCourses';

/** Son seçilen deste (ders ya da karışık) cihazda hatırlanır. */
const DECK_STORAGE_KEY = '@kpss_tip_deck_v1';
/** Ders başına son seçilen konu (konu seçici). */
const TOPIC_STORAGE_KEY = '@kpss_tip_topic_v1';

type ViewMode = 'card' | 'list';
type TipFilter = 'all' | 'unlearned' | 'saved';

export const TipsScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const navigation = useNavigation<any>();
  const { signedIn } = useMembership();
  const {
    dailyTips: allTips,
    learnedTips,
    savedTips,
    toggleTipLearned,
    toggleTipSaved,
    refreshTips,
  } = useApp();

  const { courses, knownIds, hiddenIds, titleOf, topicsOf, topicTitleOf } = useTipCourses();

  // Her dersin kartları ayrı destede. Üye olmayanlar her desteden yalnız ilk
  // GUEST_TIP_LIMIT kartı görür.
  const fullDecks = useMemo(
    () => buildTipDecks(allTips, courses, knownIds, hiddenIds),
    [allTips, courses, knownIds, hiddenIds]
  );
  const decks = useMemo(
    () => buildTipDecks(tipsVisibleTo(allTips, signedIn), courses, knownIds, hiddenIds),
    [allTips, signedIn, courses, knownIds, hiddenIds]
  );

  const [deckChoice, setDeckChoice] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(DECK_STORAGE_KEY)
      .then(v => {
        if (v) setDeckChoice(prev => prev ?? v);
      })
      .catch(() => {});
  }, []);
  // Seçim yoksa (ya da seçilen dersin kartı kalmadıysa) ilk ders açılır.
  const activeDeck =
    deckChoice === MIXED_DECK && decks.length > 0
      ? MIXED_DECK
      : decks.some(d => d.key === deckChoice)
      ? (deckChoice as string)
      : decks[0]?.key ?? null;
  const isMixed = activeDeck === MIXED_DECK;

  // Kartlar ekrana HER GİRİŞTE tarafsız karıştırılır (her ders destesi ve
  // karışık deste). Sıra ayrı tutulur; bulut yenilemesi ya da yeniden çizim
  // sırayı bozmaz — yeni sıra yalnız ekrana yeniden girince ya da “Yeniden
  // karıştır” ile gelir.
  const mixPool = useMemo(() => decks.flatMap(d => d.tips), [decks]);
  const [shuffleOrder, setShuffleOrder] = useState<string[]>([]);
  const mixPoolRef = useRef(mixPool);
  mixPoolRef.current = mixPool;
  const reshuffle = useCallback(() => setShuffleOrder(shuffleTips(mixPoolRef.current)), []);
  // Kartlar buluttan ilk kez geldiğinde (sıra boşken) de karıştır.
  useEffect(() => {
    if (shuffleOrder.length === 0 && mixPool.length > 0) reshuffle();
  }, [shuffleOrder.length, mixPool, reshuffle]);
  const deckTips = useMemo(
    () => orderLike(isMixed ? mixPool : decks.find(d => d.key === activeDeck)?.tips ?? [], shuffleOrder),
    [decks, activeDeck, isMixed, shuffleOrder, mixPool]
  );

  // Konu seçici (“halı”): ders destesinde konular açılır, seçilen konunun
  // kartları gösterilir. Seçim ders başına cihazda hatırlanır.
  const [topicChoice, setTopicChoice] = useState<Record<string, string>>({});
  useEffect(() => {
    AsyncStorage.getItem(TOPIC_STORAGE_KEY)
      .then(v => {
        const saved = v ? JSON.parse(v) : null;
        if (saved && typeof saved === 'object') setTopicChoice(prev => ({ ...saved, ...prev }));
      })
      .catch(() => {});
  }, []);
  const deckTopics = useMemo(() => (isMixed || !activeDeck ? [] : topicsOf(activeDeck)), [isMixed, activeDeck, topicsOf]);
  const topicOptions = useMemo(
    () => (isMixed ? [] : buildTopicOptions(deckTips, deckTopics)),
    [isMixed, deckTips, deckTopics]
  );
  const rawTopic = activeDeck ? topicChoice[activeDeck] ?? ALL_TOPICS : ALL_TOPICS;
  const activeTopic = topicOptions.some(o => o.key === rawTopic) ? rawTopic : ALL_TOPICS;
  const selectTopic = (key: string) => {
    if (!activeDeck) return;
    const next = { ...topicChoice, [activeDeck]: key };
    setTopicChoice(next);
    setCardIndex(0);
    AsyncStorage.setItem(TOPIC_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  };
  const dailyTips = useMemo(
    () => (isMixed ? deckTips : filterTipsByTopic(deckTips, activeTopic, deckTopics)),
    [isMixed, deckTips, activeTopic, deckTopics]
  );

  const totalTips = fullDecks.reduce((n, d) => n + d.tips.length, 0);
  const lockedCount = signedIn
    ? 0
    : isMixed
    ? totalTips - decks.reduce((n, d) => n + d.tips.length, 0)
    : (fullDecks.find(d => d.key === activeDeck)?.tips.length ?? 0) - deckTips.length;
  const activeTitle = isMixed ? 'Karışık' : activeDeck ? titleOf(activeDeck) : '';
  const goSignUp = () => navigation.navigate('Auth', { mode: 'uye-ol' });
  const goSignIn = () => navigation.navigate('Auth', { mode: 'giris' });

  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [filter, setFilter] = useState<TipFilter>('all');
  const [search, setSearch] = useState('');
  const [cardIndex, setCardIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // Ekrana her girişte yeni sıra, ilk karttan başla.
  useFocusEffect(
    useCallback(() => {
      reshuffle();
      setCardIndex(0);
    }, [reshuffle])
  );

  const selectDeck = (key: string) => {
    if (key === MIXED_DECK) reshuffle();
    setDeckChoice(key);
    setCardIndex(0);
    AsyncStorage.setItem(DECK_STORAGE_KEY, key).catch(() => {});
  };
  const courseLabelOf = (tip: string) => titleOf(tipDeckOf(tip, knownIds));
  /** Kartın konusunun adı (konusu yoksa null). */
  const topicLabelOf = (tip: string) => topicTitleOf(tipDeckOf(tip, knownIds), tipTopicOf(tip));

  const learnedCount = useMemo(
    () => dailyTips.filter(t => !!learnedTips[tipKey(t)]).length,
    [dailyTips, learnedTips]
  );

  const savedCount = useMemo(
    () => dailyTips.filter(t => !!savedTips[tipKey(t)]).length,
    [dailyTips, savedTips]
  );

  const filteredTips = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return dailyTips.filter(tip => {
      if (filter === 'unlearned' && learnedTips[tipKey(tip)]) return false;
      if (filter === 'saved' && !savedTips[tipKey(tip)]) return false;
      if (viewMode === 'list' && q && !tipText(tip).toLocaleLowerCase('tr-TR').includes(q)) {
        return false;
      }
      return true;
    });
  }, [dailyTips, filter, learnedTips, savedTips, search, viewMode]);

  useEffect(() => {
    if (cardIndex >= filteredTips.length) {
      setCardIndex(0);
    }
  }, [filteredTips.length, cardIndex]);

  const currentTip =
    filteredTips.length > 0
      ? filteredTips[Math.min(cardIndex, filteredTips.length - 1)]
      : null;

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshTips();
    } finally {
      setRefreshing(false);
    }
  };

  const handleMarkLearnedInDeck = (tip: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const wasLearned = !!learnedTips[tipKey(tip)];
    toggleTipLearned(tipKey(tip));
    if (!wasLearned && filter !== 'unlearned' && cardIndex < filteredTips.length - 1) {
      setCardIndex(prev => prev + 1);
    }
  };

  const guestBanner =
    lockedCount > 0 ? (
      <View
        testID="tips-guest-banner"
        style={[styles.guestBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
      >
        <View style={styles.guestBannerHead}>
          <Ionicons name="lock-closed" size={16} color={colors.primary} />
          <Text style={[styles.guestBannerTitle, { color: colors.text }]}>
            {lockedCount} hap bilgi daha seni bekliyor
          </Text>
        </View>
        <Text style={[styles.guestBannerText, { color: colors.textSecondary }]}>
          Üye olmadan her dersten yalnız {GUEST_TIP_LIMIT} kart görebilirsin. Ücretsiz üye
          olup tüm {totalTips} hap bilgiye eriş.
        </Text>
        <View style={styles.guestBannerActions}>
          <Pressable
            onPress={goSignUp}
            style={[styles.guestPrimary, { backgroundColor: colors.primary }]}
            accessibilityRole="button"
          >
            <Text style={styles.guestPrimaryText}>Üye ol</Text>
          </Pressable>
          <Pressable
            onPress={goSignIn}
            style={[styles.guestSecondary, { borderColor: colors.primary }]}
            accessibilityRole="button"
          >
            <Text style={[styles.guestSecondaryText, { color: colors.primary }]}>Giriş yap</Text>
          </Pressable>
        </View>
      </View>
    ) : null;

  const vipLock = useVipLocked('tips');
  if (vipLock) {
    return <VipLockedScreen title="Hap Bilgiler" />;
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]}>Hap Bilgiler</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {learnedCount}/{dailyTips.length} öğrenildi
            {activeTitle ? ` • ${activeTitle}` : ' • Nokta atışı KPSS notları'}
          </Text>
        </View>

        <View
          style={[
            styles.modeSwitch,
            { backgroundColor: colors.surfaceSecondary },
          ]}
        >
          <Pressable
            onPress={() => setViewMode('card')}
            style={[
              styles.modeBtn,
              viewMode === 'card' && { backgroundColor: colors.surface },
            ]}
          >
            <Ionicons
              name="albums-outline"
              size={16}
              color={viewMode === 'card' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.modeBtnText,
                {
                  color: viewMode === 'card' ? colors.text : colors.textSecondary,
                },
              ]}
            >
              Kart
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setViewMode('list')}
            style={[
              styles.modeBtn,
              viewMode === 'list' && { backgroundColor: colors.surface },
            ]}
          >
            <Ionicons
              name="list-outline"
              size={16}
              color={viewMode === 'list' ? colors.primary : colors.textSecondary}
            />
            <Text
              style={[
                styles.modeBtnText,
                {
                  color: viewMode === 'list' ? colors.text : colors.textSecondary,
                },
              ]}
            >
              Liste
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Ders desteleri: her dersin kartları ayrı; istenirse tüm dersler karışık */}
      {decks.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.deckChipScroll}
          contentContainerStyle={styles.deckChipRow}
          testID="tip-deck-chips"
        >
          {decks.length > 1 && (
            <Pressable
              testID={`tip-deck-${MIXED_DECK}`}
              onPress={() => selectDeck(MIXED_DECK)}
              accessibilityLabel={isMixed ? 'Yeniden karıştır' : 'Tüm dersleri karıştır'}
              style={[
                styles.deckChip,
                {
                  backgroundColor: isMixed ? colors.primary : colors.surface,
                  borderColor: colors.primary,
                },
              ]}
            >
              <Ionicons name="shuffle" size={14} color={isMixed ? '#FFFFFF' : colors.primary} />
              <Text style={[styles.deckChipText, { color: isMixed ? '#FFFFFF' : colors.primary }]}>
                {isMixed ? 'Yeniden karıştır' : 'Tümünü karıştır'}
              </Text>
            </Pressable>
          )}
          {decks.map(d => {
            const active = activeDeck === d.key;
            return (
              <Pressable
                key={d.key}
                testID={`tip-deck-${d.key}`}
                onPress={() => selectDeck(d.key)}
                style={[
                  styles.deckChip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.deckChipText, { color: active ? colors.primary : colors.text }]}>
                  {d.title}
                </Text>
                <Text style={[styles.deckChipCount, { color: active ? colors.primary : colors.textMuted }]}>
                  {(signedIn ? d.tips.length : fullDecks.find(f => f.key === d.key)?.tips.length) ?? d.tips.length}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Konular: başlığa dokununca halı gibi açılır, seçince toplanır */}
      {!isMixed && topicOptions.some(o => deckTopics.some(t => t.docId === o.key)) && (
        <TipTopicCarpet
          key={activeDeck ?? 'none'}
          options={topicOptions}
          value={activeTopic}
          onChange={selectTopic}
        />
      )}

      {/* Filter Pills */}
      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: `Tümü (${dailyTips.length})` },
            {
              key: 'unlearned',
              label: `Öğrenilecek (${dailyTips.length - learnedCount})`,
            },
            { key: 'saved', label: `Kaydedilen (${savedCount})` },
          ] as { key: TipFilter; label: string }[]
        ).map(item => {
          const active = filter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                setFilter(item.key);
                setCardIndex(0);
              }}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active
                    ? colors.primary
                    : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: active ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {viewMode === 'card' ? (
        <ScrollView style={styles.deckScroll} contentContainerStyle={styles.deckContainer}>
          {!currentTip ? (
            <View
              style={[
                styles.emptyDeckCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name="checkmark-done-circle-outline"
                size={44}
                color={colors.success}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {filter === 'saved'
                  ? 'Henüz kaydedilmiş bilgi yok'
                  : 'Bu filtredeki tüm bilgileri tamamladınız!'}
              </Text>
              <Pressable
                onPress={() => setFilter('all')}
                style={[styles.resetFilterBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.resetFilterText}>Tüm Bilgilere Dön</Text>
              </Pressable>
              {guestBanner}
            </View>
          ) : (
            <>
              <TipFlashcard
                tip={currentTip}
                indexLabel={`${isMixed ? '' : 'BİLGİ '}${cardIndex + 1} / ${filteredTips.length}`}
                courseLabel={isMixed ? courseLabelOf(currentTip) : undefined}
                topicLabel={topicLabelOf(currentTip)}
                saved={!!savedTips[tipKey(currentTip)]}
                learned={!!learnedTips[tipKey(currentTip)]}
                colors={colors}
                onToggleSaved={() => toggleTipSaved(tipKey(currentTip))}
                onToggleLearned={() => handleMarkLearnedInDeck(currentTip)}
              />

              {/* Deck Controls */}
              <View style={styles.deckControls}>
                <Pressable
                  onPress={() =>
                    setCardIndex(prev =>
                      prev === 0 ? filteredTips.length - 1 : prev - 1
                    )
                  }
                  style={[
                    styles.deckNavBtn,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="arrow-back" size={20} color={colors.text} />
                  <Text style={[styles.deckNavText, { color: colors.text }]}>
                    Önceki
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (filteredTips.length <= 1) return;
                    const rand = Math.floor(Math.random() * filteredTips.length);
                    setCardIndex(rand);
                  }}
                  style={[
                    styles.shuffleCircle,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="shuffle" size={20} color={colors.primary} />
                </Pressable>

                <Pressable
                  onPress={() =>
                    setCardIndex(prev => (prev + 1) % filteredTips.length)
                  }
                  style={[
                    styles.deckNavBtnPrimary,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={styles.deckNavTextPrimary}>Sonraki</Text>
                  <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
                </Pressable>
              </View>
              {guestBanner}
            </>
          )}
        </ScrollView>
      ) : (
        <View style={styles.listWrap}>
          <View
            style={[
              styles.searchBar,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search-outline" size={17} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Hap bilgiler içinde ara..."
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              style={[styles.searchInput, { color: colors.text }]}
            />
            {search.length > 0 && (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <Ionicons name="close-circle" size={17} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          <FlatList
            data={filteredTips}
            keyExtractor={(item, idx) => `${idx}_${item.slice(0, 24)}`}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            ListFooterComponent={guestBanner}
            ListEmptyComponent={
              <View style={styles.emptyListBox}>
                <Ionicons
                  name="document-text-outline"
                  size={34}
                  color={colors.textMuted}
                />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  Sonuç bulunamadı
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isLearned = !!learnedTips[tipKey(item)];
              const isSaved = !!savedTips[tipKey(item)];
              return (
                <View
                  style={[
                    styles.listItem,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => toggleTipLearned(tipKey(item))}
                    hitSlop={8}
                    style={styles.listCheck}
                  >
                    <Ionicons
                      name={isLearned ? 'checkmark-circle' : 'ellipse-outline'}
                      size={21}
                      color={isLearned ? colors.success : colors.textMuted}
                    />
                  </Pressable>

                  {(() => {
                    const card = parseTipCard(item);
                    const fade = { opacity: isLearned ? 0.65 : 1 };
                    const tagText = [isMixed ? courseLabelOf(item) : '', topicLabelOf(item) ?? '']
                      .filter(Boolean)
                      .join(' • ');
                    const courseTag = tagText ? (
                      <Text style={[styles.listItemCourse, { color: colors.primary }]} testID="tip-list-topic">
                        {tagText.toLocaleUpperCase('tr-TR')}
                      </Text>
                    ) : null;
                    if (!card) {
                      return (
                        <View style={[styles.listItemBody, fade]}>
                          {courseTag}
                          <Text style={[styles.listItemText, { color: colors.text }]}>{tipText(item)}</Text>
                        </View>
                      );
                    }
                    return (
                      <View style={[styles.listItemBody, fade]}>
                        {courseTag}
                        <Text style={[styles.listItemQuestion, { color: colors.text }]}>{card.question}</Text>
                        <Text style={[styles.listItemText, { color: colors.textSecondary }]}>{card.answer}</Text>
                      </View>
                    );
                  })()}

                  <Pressable
                    onPress={() => toggleTipSaved(tipKey(item))}
                    hitSlop={8}
                    style={styles.listSave}
                  >
                    <Ionicons
                      name={isSaved ? 'bookmark' : 'bookmark-outline'}
                      size={18}
                      color={isSaved ? colors.warning : colors.textMuted}
                    />
                  </Pressable>
                </View>
              );
            }}
          />
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  headerText: { flex: 1, minWidth: 0 },
  title: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 2,
  },
  modeSwitch: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 11,
    flexShrink: 0,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deckChipScroll: {
    flexGrow: 0,
    flexShrink: 0,
    marginBottom: 10,
  },
  deckChipRow: {
    paddingHorizontal: 18,
    gap: 8,
    alignItems: 'center',
  },
  deckChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  deckChipText: {
    fontSize: 13,
    fontWeight: '800',
  },
  deckChipCount: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  listItemCourse: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 18,
    gap: 8,
    marginBottom: 12,
  },
  filterChip: {
    maxWidth: '100%',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deckScroll: { flex: 1 },
  deckContainer: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  deckControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  deckNavBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 50,
    borderRadius: 15,
    borderWidth: 1,
  },
  deckNavText: {
    fontSize: 14,
    fontWeight: '700',
  },
  shuffleCircle: {
    width: 50,
    height: 50,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deckNavBtnPrimary: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 50,
    borderRadius: 15,
  },
  deckNavTextPrimary: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  emptyDeckCard: {
    flex: 1,
    maxHeight: 340,
    borderRadius: 24,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  resetFilterBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  resetFilterText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  listWrap: {
    flex: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 18,
    marginBottom: 10,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 28,
    gap: 9,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 15,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  listCheck: {
    marginTop: 1,
  },
  listItemBody: {
    flex: 1,
    gap: 3,
  },
  listItemQuestion: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '800',
  },
  listItemText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '500',
  },
  listSave: {
    marginTop: 1,
  },
  guestBanner: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 8,
    alignSelf: 'stretch',
  },
  guestBannerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  guestBannerTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  guestBannerText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  guestBannerActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  guestPrimary: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  guestSecondary: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestSecondaryText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  emptyListBox: {
    paddingVertical: 56,
    alignItems: 'center',
    gap: 8,
  },
});
