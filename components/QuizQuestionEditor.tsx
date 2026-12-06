import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AdminButton, AdminField, AdminSheet } from './admin/ui';
import { useAdmin } from '../lib/AdminContext';
import { useAdminAccess } from '../lib/AdminAccessContext';
import { getQuestionsOverride } from '../lib/adminStore';
import { fetchTopicQuestions } from '../lib/kpssApi';
import { useAppTheme } from '../lib/theme';
import { Question } from '../lib/types';

interface Props {
  question: Question;
  topicDocId?: string;
  onClose: () => void;
  onSaved: (original: Question, updated: Question) => void;
}

/** Loads the canonical question: the quiz copy may have shuffled options. */
export const QuizQuestionEditor: React.FC<Props> = ({ question, topicDocId, onClose, onSaved }) => {
  const admin = useAdmin();
  const { allowed } = useAdminAccess();
  const { colors } = useAppTheme();
  const [original, setOriginal] = useState<Question | null>(null);
  const [draft, setDraft] = useState<Question | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canSave = useRef(allowed);
  canSave.current = allowed;
  useEffect(() => () => { canSave.current = false; }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (!topicDocId) throw new Error('Bu sorunun kaynak konusu bulunamadı. Soruyu konu testinden açarak düzenleyin.');
        // Never materialize an offline fallback: it could replace the entire topic.
        const list = getQuestionsOverride(question.courseId, topicDocId) ??
          await fetchTopicQuestions(question.courseId, topicDocId, question.topicName, true);
        const found = list.find(q => String(q.id) === String(question.id));
        if (!found) throw new Error('Soru kaynak konuda bulunamadı.');
        if (active) {
          setOriginal(found);
          setDraft({ ...found, options: [...found.options] });
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Soru yüklenemedi.');
      }
    };
    void load();
    return () => { active = false; };
  }, [question.courseId, question.id, question.topicName, topicDocId]);

  const valid = !!draft && !!draft.question.trim() && draft.options.length >= 2 &&
    draft.options.every(option => !!option.trim()) && draft.answer >= 0 && draft.answer < draft.options.length;

  const save = async () => {
    if (!allowed || !topicDocId || !draft || !original || !valid || busy) return;
    setBusy(true);
    setError('');
    try {
      const list = await admin.materializeQuestions(question.courseId, topicDocId);
      if (!canSave.current) return;
      const current = list.find(q => String(q.id) === String(question.id));
      if (!current) throw new Error('Soru artık kaynak konuda bulunmuyor.');
      // Avoid silently overwriting another edit made while this form was open.
      if (JSON.stringify([current.question, current.options, current.answer, current.explanation]) !==
          JSON.stringify([original.question, original.options, original.answer, original.explanation])) {
        throw new Error('Soru bu sırada değiştirildi. Güncel sürümü açmak için pencereyi kapatıp tekrar deneyin.');
      }
      const updated = {
        ...current,
        question: draft.question.trim(),
        options: draft.options.map(option => option.trim()),
        answer: draft.answer,
        explanation: draft.explanation.trim(),
      };
      admin.updateQuestion(question.courseId, topicDocId, question.id, {
        question: updated.question, options: updated.options, answer: updated.answer, explanation: updated.explanation,
      });
      onSaved(original, updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Soru kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminSheet
      visible={allowed}
      title="Soruyu düzenle"
      onClose={onClose}
      footer={<>
        <AdminButton label="Vazgeç" tone="neutral" onPress={onClose} disabled={busy} flex />
        <AdminButton label={busy ? 'Kaydediliyor…' : 'Kaydet'} icon="checkmark" onPress={save} disabled={!allowed || !valid || busy} flex />
      </>}
    >
      {!!error && <Text style={[styles.message, { color: colors.danger }]}>{error}</Text>}
      {!draft && !error && <Text style={{ color: colors.textSecondary }}>Soru yükleniyor…</Text>}
      {draft && <>
        <AdminField label="Soru metni" value={draft.question} onChangeText={question => setDraft(d => d && ({ ...d, question }))} multiline />
        <Text style={[styles.label, { color: colors.textSecondary }]}>Şıklar — doğru cevabı seçin</Text>
        {draft.options.map((option, index) => <View key={index} style={styles.optionRow}>
          <Pressable
            accessibilityRole="radio"
            accessibilityLabel={`${'ABCDE'[index]} şıkkı doğru cevap`}
            accessibilityState={{ checked: draft.answer === index }}
            onPress={() => setDraft(d => d && ({ ...d, answer: index }))}
            style={[styles.radio, { backgroundColor: draft.answer === index ? colors.success : colors.surfaceSecondary, borderColor: colors.border }]}
          >
            <Ionicons name={draft.answer === index ? 'checkmark' : 'ellipse-outline'} size={16} color={draft.answer === index ? '#fff' : colors.textMuted} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <AdminField value={option} placeholder={`${'ABCDE'[index]}) şık metni`} onChangeText={text => setDraft(d => d && ({ ...d, options: d.options.map((o, i) => i === index ? text : o) }))} />
          </View>
          <Pressable accessibilityLabel={`${'ABCDE'[index]} şıkkını kaldır`} disabled={draft.options.length <= 2} onPress={() => setDraft(d => {
            if (!d) return d;
            const options = d.options.filter((_, i) => i !== index);
            const answer = d.answer > index ? d.answer - 1 : d.answer === index ? 0 : d.answer;
            return { ...d, options, answer };
          })} style={{ opacity: draft.options.length <= 2 ? 0.4 : 1, padding: 8 }}>
            <Ionicons name="remove-circle-outline" size={20} color={colors.danger} />
          </Pressable>
        </View>)}
        <AdminButton small tone="ghost" label="Şık ekle" icon="add" disabled={draft.options.length >= 5} onPress={() => setDraft(d => d && ({ ...d, options: [...d.options, ''] }))} />
        <AdminField label="Açıklama / çözüm" value={draft.explanation} onChangeText={explanation => setDraft(d => d && ({ ...d, explanation }))} multiline />
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>Tüm şıkları doldurun. Şıklar veya cevap değişirse bu sorudaki işaretiniz sıfırlanır.</Text>
      </>}
    </AdminSheet>
  );
};

const styles = StyleSheet.create({
  message: { marginBottom: 12, fontSize: 13 },
  label: { fontSize: 12, fontWeight: '800', marginBottom: 8 },
  optionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  radio: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
});
