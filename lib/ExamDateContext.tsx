import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { RealtimeClient } from '@supabase/realtime-js';
import { cloudTarget, isCloudConfigured } from './supabaseConfig';
import { restFetch } from './sbGateway';
import { isValidExamDate } from './examDate';

export { isValidExamDate } from './examDate';

export interface ExamDateConfig {
  /** ISO yyyy-mm-dd shared by all devices; null restores each user's preset. */
  examDateOverride: string | null;
}

interface ExamDateValue {
  /** null until the singleton cloud row has been read successfully. */
  config: ExamDateConfig | null;
  error: string | null;
  refresh: () => Promise<void>;
  save: (examDateOverride: string | null) => Promise<boolean>;
}

const Context = createContext<ExamDateValue | null>(null);
const SELECT = 'id=eq.1&select=exam_date_override';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parse(rows: unknown): ExamDateConfig {
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) {
    throw new Error('Ortak sınav tarihi satırı bulunamadı veya yazma yetkiniz yok.');
  }
  if (typeof row !== 'object' || !('exam_date_override' in row)) {
    throw new Error('Ortak sınav tarihi alanı eksik; 0016_global_exam_date.sql uygulanmalı.');
  }
  const value = (row as { exam_date_override: unknown }).exam_date_override;
  if (value !== null && (typeof value !== 'string' || !isValidExamDate(value))) {
    throw new Error('Buluttaki sınav tarihi geçersiz.');
  }
  return { examDateOverride: value };
}

export function ExamDateProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<ExamDateConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Reads are invalidation-based: a read started before a save must never
  // overwrite the newer value returned by that save.
  const revision = useRef(0);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const saving = useRef(false);

  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    const revisionBefore = revision.current;
    try {
      const res = await restFetch('app_settings', SELECT);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      }
      const next = parse(await res.json());
      if (
        mounted.current &&
        requestId === sequence.current &&
        revisionBefore === revision.current
      ) {
        setConfig(previous =>
          previous?.examDateOverride === next.examDateOverride ? previous : next
        );
        setError(null);
      }
    } catch (cause) {
      if (
        mounted.current &&
        requestId === sequence.current &&
        revisionBefore === revision.current
      ) {
        // Keep the last verified date during a transient offline refresh. Before
        // the first successful read, config stays null and Home uses the preset.
        setError(errorText(cause));
      }
    }
  }, []);

  const save = useCallback(async (examDateOverride: string | null) => {
    if (saving.current) return false;
    const next = examDateOverride?.trim() || null;
    if (next && !isValidExamDate(next)) {
      if (mounted.current) setError('Geçerli bir sınav tarihi girin (yyyy-aa-gg).');
      return false;
    }
    saving.current = true;
    ++revision.current;
    try {
      const res = await restFetch('app_settings', SELECT, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ exam_date_override: next }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      }
      const saved = parse(await res.json());
      if (mounted.current) {
        setConfig(saved);
        setError(null);
      }
      return true;
    } catch (cause) {
      // No optimistic update: a rejected write must not look saved on this device.
      if (mounted.current) setError(`Sınav tarihi kaydedilemedi: ${errorText(cause)}`);
      return false;
    } finally {
      saving.current = false;
      ++revision.current;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    // Realtime is the fast path; polling also covers blocked websocket networks.
    const interval = setInterval(() => void refresh(), 5000);
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    const online = () => void refresh();
    if (typeof window !== 'undefined') window.addEventListener('online', online);

    const target = cloudTarget();
    let client: RealtimeClient | undefined;
    if (isCloudConfigured(target)) {
      try {
        client = new RealtimeClient(
          `${target.url.replace(/\/$/, '').replace(/^http/, 'ws')}/realtime/v1`,
          {
            params: { apikey: target.anonKey },
            accessToken: async () => target.anonKey,
          }
        );
        client
          .channel('exam-date-updates')
          .on(
            'postgres_changes',
            { event: '*', schema: target.schema, table: 'app_settings' },
            () => void refresh()
          )
          .subscribe(status => {
            if (status === 'SUBSCRIBED') void refresh();
          });
      } catch {
        // Polling, foreground and online refreshes remain available.
      }
    }

    return () => {
      mounted.current = false;
      clearInterval(interval);
      app.remove();
      if (typeof window !== 'undefined') window.removeEventListener('online', online);
      if (client) void client.disconnect();
    };
  }, [refresh]);

  return (
    <Context.Provider value={{ config, error, refresh, save }}>
      {children}
    </Context.Provider>
  );
}

export function useExamDate(): ExamDateValue {
  const value = useContext(Context);
  if (!value) throw new Error('useExamDate must be used inside ExamDateProvider');
  return value;
}
