// Uygulamaya gömülü varsayılan içerik YOK: konular, sorular ve hap bilgiler
// yalnızca Supabase'den (panelden eklenenler) gelir. Bu dosya yalnız tipleri ve
// boş yedekleri dışa aktarır; bulut erişilemezse liste boş görünür.
export interface SeedTopicMeta {
  docId: string;
  id: string;
  name: string;
  questionCount: number;
}

export interface SeedQuestion {
  id: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  courseId: string;
  topicDocId: string;
  topicName: string;
}

export const INITIAL_TOPIC_CATALOG: Record<string, SeedTopicMeta[]> = {
  tarih: [],
  turkce: [],
  cografya: [],
  vatandaslik: [],
  guncel: [],
};

export const FALLBACK_QUESTIONS: Record<string, SeedQuestion[]> = {
  tarih: [],
  turkce: [],
  cografya: [],
  vatandaslik: [],
  guncel: [],
};

export const INITIAL_DAILY_TIPS: string[] = [];
