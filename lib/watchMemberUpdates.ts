import { AppState } from 'react-native';
import { RealtimeClient } from '@supabase/realtime-js';
import { cloudTarget, isCloudConfigured } from './supabaseConfig';
import { currentAccessToken } from './authClient';

/** RLS-filtered realtime invalidation; all actual data is re-read via REST. */
export function watchMemberUpdates(refresh: () => void): () => void {
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const notify = () => {
    if (!active) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { if (active) refresh(); }, 150);
  };
  const app = AppState.addEventListener('change', state => { if (state === 'active') notify(); });
  if (typeof window !== 'undefined') window.addEventListener('online', notify);
  const target = cloudTarget();
  let client: RealtimeClient | undefined;
  if (isCloudConfigured(target)) {
    try {
      client = new RealtimeClient(`${target.url.replace(/\/$/, '').replace(/^http/, 'ws')}/realtime/v1`, {
        params: { apikey: target.anonKey }, accessToken: async () => (await currentAccessToken()) || target.anonKey,
      });
      client.channel('member-stats').on('postgres_changes', { event: '*', schema: target.schema, table: 'members' }, notify)
        .subscribe(status => { if (status === 'SUBSCRIBED') notify(); });
    } catch { /* Foreground and polling remain as fallbacks. */ }
  }
  return () => {
    active = false;
    if (timer) clearTimeout(timer);
    app.remove();
    if (typeof window !== 'undefined') window.removeEventListener('online', notify);
    if (client) void client.disconnect();
  };
}
