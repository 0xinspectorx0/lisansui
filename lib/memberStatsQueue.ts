import AsyncStorage from '@react-native-async-storage/async-storage';
import { restFetch } from './sbGateway';
import type { CourseId } from './types';

export type StatsEvent =
  | { kind: 'completed'; sessionId: string; courseId: CourseId | 'genel'; correct: number; wrong: number; countUsage: boolean }
  // Older app versions may already have queued these events.
  | { kind: 'answer'; sessionId: string; index: number; correct: boolean }
  | { kind: 'finish'; sessionId: string; courseId: CourseId | 'genel'; countUsage: boolean };
export interface MemberStats {
  testsCompleted: number;
  questionsSolved: number;
  netSum: number;
  courseUsage: Record<string, number>;
}

/** Account-scoped, persisted outbox. Server-side event keys make retries safe. */
export class MemberStatsQueue {
  private items: StatsEvent[] = [];
  private ready: Promise<void>;
  private writes: Promise<void> = Promise.resolve();
  private running = false;
  private active = true;
  private loadFailed = false;
  private readonly key: string;

  constructor(private readonly userId: string, private readonly onResult: (stats: MemberStats) => void,
    private readonly onError: (message: string) => void) {
    this.key = `@kpss_stats_outbox_v1:${encodeURIComponent(userId)}`;
    this.ready = this.load();
  }

  private async load(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(this.key);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) throw new Error('Geçersiz istatistik kuyruğu');
      this.items = parsed;
    } catch (e) {
      // Do not overwrite an unreadable queue and silently lose its entries.
      this.loadFailed = true;
      this.active = false;
      if (this.onError) this.onError(`Bekleyen istatistikler okunamadı: ${String(e)}`);
    }
  }

  private persist(): Promise<void> {
    const snapshot = JSON.stringify(this.items);
    const write = this.writes.then(() => AsyncStorage.setItem(this.key, snapshot));
    this.writes = write.catch(() => {});
    return write;
  }

  async enqueue(event: StatsEvent): Promise<void> {
    if (!this.active) return;
    await this.ready;
    if (this.loadFailed) return;
    this.items.push(event);
    try {
      await this.persist();
      void this.flush();
    } catch (e) {
      this.onError(`İstatistik kaydı cihazda saklanamadı: ${String(e)}`);
    }
  }

  async flush(): Promise<void> {
    await this.ready;
    if (!this.active || this.running) return;
    this.running = true;
    try {
      while (this.active && this.items.length) {
        // An enqueue may still be writing; persist before issuing the request.
        await this.writes;
        const event = this.items[0];
        const name = event.kind === 'completed' ? 'kpss_record_completed_quiz' : event.kind === 'answer' ? 'kpss_record_quiz_answer' : 'kpss_finish_quiz_stats';
        const body = event.kind === 'completed'
          ? { p_user_id: this.userId, p_session_id: event.sessionId, p_course_id: event.courseId, p_correct: event.correct, p_wrong: event.wrong, p_count_usage: event.countUsage }
          : event.kind === 'answer'
          ? { p_user_id: this.userId, p_session_id: event.sessionId, p_question_index: event.index, p_is_correct: event.correct }
          : { p_user_id: this.userId, p_session_id: event.sessionId, p_course_id: event.courseId, p_count_usage: event.countUsage };
        const res = await restFetch(`rpc/${name}`, '', { method: 'POST', body: JSON.stringify(body) });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
        const stats = await res.json();
        if (typeof stats?.testsCompleted !== 'number' || typeof stats?.questionsSolved !== 'number' ||
            typeof stats?.netSum !== 'number' || !stats?.courseUsage || typeof stats.courseUsage !== 'object') {
          throw new Error('Geçersiz sunucu yanıtı');
        }
        if (!this.active) return;
        this.items.shift();
        await this.persist();
        this.onResult(stats);
      }
    } catch (e) {
      if (this.active) this.onError(`İstatistik kaydı bekliyor: ${String(e)}`);
    } finally {
      this.running = false;
    }
  }

  close(): void { this.active = false; }
}
