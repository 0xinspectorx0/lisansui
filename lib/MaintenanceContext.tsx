import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { RealtimeClient } from '@supabase/realtime-js';
import { cloudTarget, isCloudConfigured } from './supabaseConfig';
import { restFetch } from './sbGateway';

type Maintenance = { enabled: boolean; title: string; message: string };
interface MaintenanceValue {
  config: Maintenance | null;
  error: string | null;
  refresh: () => Promise<void>;
  save: (config: Maintenance) => Promise<boolean>;
}
const Context = createContext<MaintenanceValue | null>(null);
const parse = (rows: any): Maintenance => {
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || typeof row.enabled !== 'boolean' || typeof row.title !== 'string' || typeof row.message !== 'string') throw new Error('Bakım bilgisi geçersiz veya eksik.');
  return { enabled: row.enabled, title: row.title, message: row.message };
};

export function MaintenanceProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<Maintenance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revision = useRef(0);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const saving = useRef(false);
  const refresh = useCallback(async () => {
    const n = ++sequence.current;
    const before = revision.current;
    try {
      const res = await restFetch('app_maintenance', 'id=eq.1&select=enabled,title,message');
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = parse(await res.json());
      if (mounted.current && n === sequence.current && before === revision.current) { setConfig(data); setError(null); }
    } catch (e) {
      if (mounted.current && n === sequence.current && before === revision.current) { setConfig(null); setError(String(e)); }
    }
  }, []);
  const save = useCallback(async (next: Maintenance) => {
    if (saving.current) return false;
    saving.current = true;
    ++revision.current;
    try {
      const res = await restFetch('app_maintenance', 'id=eq.1&select=enabled,title,message', {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const saved = parse(await res.json());
      if (mounted.current) { setConfig(saved); setError(null); }
      return true;
    } catch (e) {
      if (mounted.current) setError(`Bakım ayarı kaydedilemedi: ${String(e)}`);
      return false;
    } finally {
      saving.current = false;
      // Invalidate reads started before the save completed.
      ++revision.current;
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const interval = setInterval(() => void refresh(), 5000);
    const app = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const online = () => void refresh();
    if (typeof window !== 'undefined') window.addEventListener('online', online);
    const target = cloudTarget();
    let client: RealtimeClient | undefined;
    if (isCloudConfigured(target)) {
      try {
        client = new RealtimeClient(`${target.url.replace(/\/$/, '').replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: target.anonKey }, accessToken: async () => target.anonKey });
        client.channel('maintenance-updates').on('postgres_changes', { event: '*', schema: target.schema, table: 'app_maintenance' }, () => void refresh()).subscribe(status => { if (status === 'SUBSCRIBED') void refresh(); });
      } catch { /* Polling and foreground refresh remain available. */ }
    }
    return () => { mounted.current = false; clearInterval(interval); app.remove(); if (typeof window !== 'undefined') window.removeEventListener('online', online); if (client) void client.disconnect(); };
  }, [refresh]);
  return <Context.Provider value={{ config, error, refresh, save }}>{children}</Context.Provider>;
}
export function useMaintenance() {
  const value = useContext(Context);
  if (!value) throw new Error('useMaintenance must be used inside MaintenanceProvider');
  return value;
}
