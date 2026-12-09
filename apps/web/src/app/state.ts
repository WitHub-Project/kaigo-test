/**
 * アプリの状態（起動・ロック・選択中の患者・AI の準備）
 */
import { create } from 'zustand';
import { ai, Comlink } from '../ai/client';
import { loadContent, type LoadedContent } from '../ai/content';
import type { DownloadProgress, ModelGroup } from '../ai/types';
import { detectPrivateMode, requestPersistence } from '../db/storage';
import type { Settings, UserRec } from '../db/types';
import { DEFAULT_SETTINGS } from '../db/store';
import { validatePin } from '../db/vault';
import { store } from './services';
import { migrateQuickButtons } from '../lib/quick-buttons';

export type Phase = 'loading' | 'error' | 'private' | 'setup' | 'locked' | 'ready';
export type ModelState = 'unknown' | 'missing' | 'downloading' | 'ready' | 'loading' | 'error';

interface AppState {
  phase: Phase;
  error: string | null;
  content: LoadedContent | null;
  settings: Settings;
  user: UserRec | null;
  patientId: string | null;
  /** 聞き取り中は自動ロックを止める */
  busy: boolean;
  privateIgnored: boolean;
  /** ロック画面から「登録し直す」を選んだ（P16-02）。登録を済ませたときに記録を消す */
  reregister: boolean;
  models: Record<ModelGroup, { state: ModelState; progress?: DownloadProgress; error?: string; size?: number }>;
  boot(): Promise<void>;
  afterUnlock(user: UserRec): Promise<void>;
  lock(): void;
  setPatient(id: string | null): void;
  setBusy(b: boolean): void;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  ignorePrivate(): void;
  /** ロック画面から登録し直す画面へ（まだ何も消さない） */
  startReregister(): void;
  cancelReregister(): void;
  /** この端末の記録を消して、新しい管理者を登録する */
  reregisterAdmin(name: string, pin: string): Promise<UserRec>;
  refreshModels(): Promise<void>;
  downloadModels(group: ModelGroup): Promise<void>;
  loadModels(group: ModelGroup): Promise<boolean>;
}

const LAST_PATIENT = 'yorisoi:last-patient';

export const useApp = create<AppState>((set, get) => ({
  phase: 'loading',
  error: null,
  content: null,
  settings: DEFAULT_SETTINGS,
  user: null,
  patientId: null,
  busy: false,
  privateIgnored: false,
  reregister: false,
  models: { embed: { state: 'unknown' }, speech: { state: 'unknown' } },

  async boot() {
    try {
      const content = await loadContent();
      set({ content });
      await ai().init(content.bundle, content.embeddings, content.manifest.models);
      const priv = await detectPrivateMode();
      const setUp = await store.vault.isSetUp();
      set({ phase: priv.likely && !get().privateIgnored ? 'private' : setUp ? 'locked' : 'setup' });
      void get().refreshModels();
    } catch (e) {
      set({ phase: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },

  ignorePrivate() {
    set({ privateIgnored: true });
    void store.vault.isSetUp().then((s) => set({ phase: s ? 'locked' : 'setup' }));
  },

  startReregister() {
    set({ phase: 'setup', reregister: true });
  },

  cancelReregister() {
    set({ phase: 'locked', reregister: false });
  },

  async reregisterAdmin(name, pin) {
    // 消してから PIN が使えないと分かることがないよう、先に確かめる
    validatePin(pin);
    await store.eraseAll();
    sessionStorage.removeItem(LAST_PATIENT);
    set({ patientId: null, settings: DEFAULT_SETTINGS });
    const user = await store.vault.setup(name, pin);
    set({ reregister: false });
    return user;
  },

  async afterUnlock(user) {
    const settings = await store.settings();
    const content = get().content;
    if (settings.quickButtons.length === 0 && content) settings.quickButtons = content.bundle.quickButtons;
    // 以前の既定の名前で保存されたボタンは、今の名前にする（P15-01）
    if (content) {
      const migrated = migrateQuickButtons(settings.quickButtons, content.bundle.quickButtons);
      if (migrated !== settings.quickButtons) {
        settings.quickButtons = migrated;
        await store.saveSettings({ quickButtons: migrated });
      }
    }
    const last = sessionStorage.getItem(LAST_PATIENT);
    set({ user, settings, phase: 'ready', patientId: last });
    await store.audit.append(user.id, 'unlock');
    void requestPersistence();
    // 文の埋め込みのモデルがあれば先に読み込む（状況相談・分類の精度が上がる）
    void get().loadModels('embed');
  },

  lock() {
    const u = get().user;
    if (u) void store.audit.append(u.id, 'lock').catch(() => undefined);
    store.vault.lock();
    set({ user: null, phase: 'locked', busy: false });
  },

  setPatient(id) {
    if (id) sessionStorage.setItem(LAST_PATIENT, id);
    else sessionStorage.removeItem(LAST_PATIENT);
    set({ patientId: id });
  },

  setBusy(b) {
    set({ busy: b });
  },

  async updateSettings(patch) {
    const settings = await store.saveSettings(patch);
    set({ settings });
  },

  async refreshModels() {
    const api = ai();
    const next = { ...get().models };
    for (const g of ['embed', 'speech'] as ModelGroup[]) {
      if (next[g].state === 'downloading' || next[g].state === 'loading') continue;
      const loaded = (await api.status())[g === 'embed' ? 'embedder' : 'speech'];
      const cached = loaded || (await api.modelsCached(g));
      let size: number | undefined;
      try {
        size = await api.modelSize(g);
      } catch {
        size = undefined;
      }
      next[g] = { state: cached ? 'ready' : 'missing', size };
    }
    set({ models: next });
  },

  async downloadModels(group) {
    set({ models: { ...get().models, [group]: { ...get().models[group], state: 'downloading' } } });
    try {
      await ai().downloadModels(
        group,
        Comlink.proxy((p: DownloadProgress) => set({ models: { ...get().models, [group]: { ...get().models[group], state: 'downloading', progress: p } } })),
      );
      set({ models: { ...get().models, [group]: { ...get().models[group], state: 'ready', progress: undefined } } });
      if (group === 'embed') void get().loadModels('embed');
    } catch (e) {
      set({ models: { ...get().models, [group]: { ...get().models[group], state: 'error', error: e instanceof Error ? e.message : String(e) } } });
    }
  },

  async loadModels(group) {
    const api = ai();
    try {
      return group === 'embed' ? await api.loadEmbedder() : await api.loadSpeech();
    } catch (e) {
      set({ models: { ...get().models, [group]: { ...get().models[group], state: 'error', error: e instanceof Error ? e.message : String(e) } } });
      return false;
    }
  },
}));

store.vault.subscribe(() => {
  if (!store.vault.unlocked && useApp.getState().phase === 'ready') useApp.setState({ phase: 'locked', user: null, busy: false });
});
