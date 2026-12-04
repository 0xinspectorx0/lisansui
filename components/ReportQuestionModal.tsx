import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ModalFrame } from './ModalFrame';
import type { ThemeColors } from '../lib/theme';
import type { Question } from '../lib/types';
import { REPORT_REASONS, ReportReason, reportQuestion } from '../lib/questionReports';

const MAX_MESSAGE = 500;

interface Props {
  visible: boolean;
  question: Question | undefined;
  questionNo: number;
  signedIn: boolean;
  colors: ThemeColors;
  onClose: () => void;
  onRequestSignIn: () => void;
  /** Hesabı olmayanlar için üye olma ekranı. */
  onRequestSignUp: () => void;
}

type Phase = 'form' | 'sending' | 'done';

/**
 * Test ekranındaki ⚠ düğmesinin açtığı “Soruyu bildir” balonu.
 * Sebep seçilir (zorunlu), isteğe bağlı kısa not yazılır, gönderilir.
 */
export const ReportQuestionModal: React.FC<Props> = ({
  visible,
  question,
  questionNo,
  signedIn,
  colors,
  onClose,
  onRequestSignIn,
  onRequestSignUp,
}) => {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [message, setMessage] = useState('');
  const [phase, setPhase] = useState<Phase>('form');
  const [error, setError] = useState<string | null>(null);

  // Her açılışta (veya soru değişince) temiz form.
  useEffect(() => {
    if (!visible) return;
    setReason(null);
    setMessage('');
    setPhase('form');
    setError(null);
  }, [visible, question?.id]);

  const send = async () => {
    if (!question || !reason || phase === 'sending') return;
    setPhase('sending');
    setError(null);
    const res = await reportQuestion(question, reason, message);
    if (res.ok) {
      setPhase('done');
    } else {
      setPhase('form');
      setError(res.message);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalFrame>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.backdrop}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Kapat" />
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            testID="report-question-modal"
          >
            <View style={styles.header}>
              <View style={[styles.headerIcon, { backgroundColor: colors.warningSoft }]}>
                <Ionicons name="warning" size={18} color={colors.warning} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: colors.text }]}>Soruyu bildir</Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  {questionNo}. soru{question?.topicName ? ` • ${question.topicName}` : ''}
                </Text>
              </View>
              <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn} accessibilityLabel="Kapat">
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            {!signedIn ? (
              <View style={{ gap: 12 }}>
                <Text style={[styles.body, { color: colors.textSecondary }]}>
                  Hatalı soru bildirebilmek için giriş yapman gerekiyor. Böylece yönetici
                  düzelttiğinde kimin bildirdiği bilinir ve kötüye kullanım engellenir.
                </Text>
                <View style={styles.authRow}>
                  <Pressable
                    onPress={onRequestSignIn}
                    style={[styles.primaryBtn, styles.authBtn, { backgroundColor: colors.primary }]}
                    testID="report-sign-in"
                  >
                    <Text style={styles.primaryBtnText}>Giriş yap</Text>
                  </Pressable>
                  <Pressable
                    onPress={onRequestSignUp}
                    style={[styles.primaryBtn, styles.authBtn, styles.outlineBtn, { borderColor: colors.primary }]}
                    testID="report-sign-up"
                  >
                    <Text style={[styles.primaryBtnText, { color: colors.primary }]}>Üye ol</Text>
                  </Pressable>
                </View>
              </View>
            ) : phase === 'done' ? (
              <View style={{ alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                <View style={[styles.doneIcon, { backgroundColor: colors.successSoft }]}>
                  <Ionicons name="checkmark" size={26} color={colors.success} />
                </View>
                <Text style={[styles.doneTitle, { color: colors.text }]}>Teşekkürler!</Text>
                <Text style={[styles.body, { color: colors.textSecondary, textAlign: 'center' }]}>
                  Bildirimin yöneticiye iletildi. Soru incelenip gerekirse düzeltilecek.
                </Text>
                <Pressable
                  onPress={onClose}
                  style={[styles.primaryBtn, { backgroundColor: colors.primary, alignSelf: 'stretch' }]}
                >
                  <Text style={styles.primaryBtnText}>Teste dön</Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Sorun ne?</Text>
                <View style={{ gap: 7 }}>
                  {REPORT_REASONS.map(r => {
                    const active = reason === r.id;
                    return (
                      <Pressable
                        key={r.id}
                        onPress={() => setReason(r.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        style={[
                          styles.reason,
                          {
                            backgroundColor: active ? colors.warningSoft : colors.surfaceSecondary,
                            borderColor: active ? colors.warning : 'transparent',
                          },
                        ]}
                      >
                        <Ionicons
                          name={r.icon as any}
                          size={16}
                          color={active ? colors.warning : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.reasonText,
                            { color: active ? colors.text : colors.textSecondary },
                          ]}
                        >
                          {r.label}
                        </Text>
                        <Ionicons
                          name={active ? 'radio-button-on' : 'radio-button-off'}
                          size={16}
                          color={active ? colors.warning : colors.textMuted}
                        />
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.label, { color: colors.textSecondary, marginTop: 14 }]}>
                  Açıklama (isteğe bağlı)
                </Text>
                <TextInput
                  value={message}
                  onChangeText={t => setMessage(t.slice(0, MAX_MESSAGE))}
                  placeholder="Örn: Doğru cevap C olmalı, çünkü…"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  maxLength={MAX_MESSAGE}
                  style={[
                    styles.input,
                    {
                      color: colors.text,
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                />
                <Text style={[styles.counter, { color: colors.textMuted }]}>
                  {message.length}/{MAX_MESSAGE}
                </Text>

                {error && (
                  <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                    <Ionicons name="alert-circle" size={15} color={colors.danger} />
                    <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
                  </View>
                )}

                <Pressable
                  onPress={send}
                  disabled={!reason || phase === 'sending'}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: colors.warning,
                      opacity: !reason || phase === 'sending' ? 0.5 : 1,
                      marginTop: 12,
                    },
                  ]}
                >
                  {phase === 'sending' ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Bildirimi gönder</Text>
                  )}
                </Pressable>
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
      </ModalFrame>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    padding: 4,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  body: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 7,
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  reasonText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
  },
  input: {
    minHeight: 78,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    textAlignVertical: 'top',
  },
  counter: {
    fontSize: 10.5,
    textAlign: 'right',
    marginTop: 3,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 10,
    marginTop: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  authRow: { flexDirection: 'row', gap: 8 },
  authBtn: { flex: 1 },
  outlineBtn: { borderWidth: 1.5, backgroundColor: 'transparent' },
  primaryBtn: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  doneIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
});
