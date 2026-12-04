import React, { useEffect, useMemo, useState } from 'react';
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
import { parseTipCard } from '../lib/tipCard';
import { useMembership } from '../lib/MembershipContext';
import { GUEST_TIP_LIMIT, hiddenTipCount, tipsVisibleTo } from '../lib/tipAccess';
import { useNavigation } from '@react-navigation/native';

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

  // Üye olmayanlar yalnız ilk GUEST_TIP_LIMIT kartı görür.
  const dailyTips = useMemo(() => tipsVisibleTo(allTips, signedIn), [allTips, signedIn]);
  const lockedCount = hiddenTipCount(allTips, signedIn);
  const goSignUp = () => navigation.navigate('Auth', { mode: 'uye-ol' });
  const goSignIn = () => navigation.navigate('Auth', { mode: 'giris' });

  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [filter, setFilter] = useState<TipFilter>('all');
  const [search, setSearch] = useState('');
  const [cardIndex, setCardIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const learnedCount = useMemo(
    () => dailyTips.filter(t => !!learnedTips[t]).length,
    [dailyTips, learnedTips]
  );

  const savedCount = useMemo(
    () => dailyTips.filter(t => !!savedTips[t]).length,
    [dailyTips, savedTips]
  );

  const filteredTips = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return dailyTips.filter(tip => {
      if (filter === 'unlearned' && learnedTips[tip]) return false;
      if (filter === 'saved' && !savedTips[tip]) return false;
      if (viewMode === 'list' && q && !tip.toLocaleLowerCase('tr-TR').includes(q)) {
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
    const wasLearned = !!learnedTips[tip];
    toggleTipLearned(tip);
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
          Üye olmadan yalnız {GUEST_TIP_LIMIT} kart görebilirsin. Ücretsiz üye olup tüm{' '}
          {allTips.length} hap bilgiye eriş.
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
            {learnedCount}/{dailyTips.length} öğrenildi • Nokta atışı KPSS notları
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
                indexLabel={`BİLGİ ${cardIndex + 1} / ${filteredTips.length}`}
                saved={!!savedTips[currentTip]}
                learned={!!learnedTips[currentTip]}
                colors={colors}
                onToggleSaved={() => toggleTipSaved(currentTip)}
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
              const isLearned = !!learnedTips[item];
              const isSaved = !!savedTips[item];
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
                    onPress={() => toggleTipLearned(item)}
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
                    if (!card) {
                      return (
                        <Text style={[styles.listItemText, { color: colors.text }, fade]}>{item}</Text>
                      );
                    }
                    return (
                      <View style={[styles.listItemBody, fade]}>
                        <Text style={[styles.listItemQuestion, { color: colors.text }]}>{card.question}</Text>
                        <Text style={[styles.listItemText, { color: colors.textSecondary }]}>{card.answer}</Text>
                      </View>
                    );
                  })()}

                  <Pressable
                    onPress={() => toggleTipSaved(item)}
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
