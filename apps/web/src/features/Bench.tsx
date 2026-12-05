import { useState } from 'react';
import { emptyMemo } from '@yorisoi/engine';
import { ai } from '../ai/client';
import { useApp } from '../app/state';
import { detectCapabilities } from '../lib/capabilities';
import { can } from '../lib/permissions';
import { decodeTo16k, noise, summarize, type Summary } from '../lib/stats';
import { fmt } from '../messages/ja';
import { benchText as M } from '../messages/screens/bench';
import { formatBytes } from '../db/storage';
import { Banner, Button, Card, Page } from '../ui/kit';

/** 目標（計画の主な目標・G1） */
const TARGET = {
  e2eMedian: 800,
  e2eP95: 1500,
  asr: 300,
  analyze: 30,
  memory: 500 * 2 ** 20,
  models: 400 * 2 ** 20,
};

interface Result {
  loadEmbedMs: number | null;
  loadSpeechMs: number | null;
  analyze: Summary;
  vad: Summary | null;
  asr: Summary | null;
  e2e: Summary | null;
  memory: { bytes: number; all: boolean } | null;
  models: number;
  storage: number | null;
}

async function measureMemory(): Promise<{ bytes: number; all: boolean } | null> {
  const p = performance as Performance & {
    measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>;
    memory?: { usedJSHeapSize: number };
  };
  if (window.crossOriginIsolated && p.measureUserAgentSpecificMemory) {
    try {
      // Worker も含めた量。すぐ返らないことがあるので20秒で打ち切る
      const r = await Promise.race([
        p.measureUserAgentSpecificMemory(),
        new Promise<null>((res) => setTimeout(() => res(null), 20000)),
      ]);
      if (r) return { bytes: r.bytes, all: true };
    } catch {
      /* 使えない状況（SecurityError など）では、画面のスレッドのヒープで代える */
    }
  }
  return p.memory ? { bytes: p.memory.usedJSHeapSize, all: false } : null;
}

async function timed<T>(f: () => Promise<T>): Promise<[T, number]> {
  const t0 = performance.now();
  const r = await f();
  return [r, performance.now() - t0];
}

const ms = (x: number) => Math.round(x).toString();
const statText = (s: Summary) => fmt(M.stat, ms(s.median), ms(s.p95), s.n);

/** 性能の計測（P9-05・P1-13）：実機で測り、結果をコピーして報告に貼る */
export function Bench() {
  const { user, content, settings, loadModels } = useApp();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!can(user, 'device-settings'))
    return (
      <Page title={M.title}>
        <Banner tone="alert">{M.noPermission}</Banner>
      </Page>
    );

  const nav = navigator as Navigator & { deviceMemory?: number };
  const device = {
    userAgent: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    deviceMemoryGB: nav.deviceMemory ?? null,
    crossOriginIsolated: window.crossOriginIsolated,
    capabilities: detectCapabilities().map((c) => `${c.id}:${c.ok ? 'ok' : 'ng'}`),
    contentVersion: content?.bundle.contentVersion ?? null,
  };

  async function run() {
    if (!content) return;
    setBusy(true);
    setCopied(false);
    setError(null);
    try {
      const api = ai();
      const before = await api.status();
      const [, loadEmbedMs] = await timed(() => loadModels('embed'));
      const speechCached = await api.modelsCached('speech');
      const [, loadSpeechMs] = speechCached
        ? await timed(() => loadModels('speech'))
        : [null, null];
      const after = await api.status();

      const texts = content.bundle.categories
        .filter((c) => !c.emergency)
        .flatMap((c) => c.examples.slice(0, 2))
        .slice(0, 30);
      const analyzeMs: number[] = [];
      for (const text of texts) {
        const r = await api.analyze({ text, method: 'direct' }, null, emptyMemo());
        analyzeMs.push(r.elapsedMs);
      }

      let vad: number[] | null = null;
      let asr: number[] | null = null;
      if (after.speech) {
        vad = [];
        asr = [];
        for (let i = 0; i < 10; i++) {
          const r = await api.benchSpeech(noise(48000, i + 1));
          vad.push(r.vadMs);
          asr.push(r.asrMs);
        }
      }
      const e2e = asr ? asr.map((a, i) => a + analyzeMs[i % analyzeMs.length]!) : null;
      const [memory, embedSize, speechSize, est] = await Promise.all([
        measureMemory(),
        api.modelSize('embed'),
        api.modelSize('speech'),
        navigator.storage?.estimate?.() ?? Promise.resolve(null),
      ]);
      setRes({
        loadEmbedMs: before.embedder ? null : loadEmbedMs,
        loadSpeechMs: before.speech ? null : loadSpeechMs,
        analyze: summarize(analyzeMs),
        vad: vad && summarize(vad),
        asr: asr && summarize(asr),
        e2e: e2e && summarize(e2e),
        memory,
        models: embedSize + speechSize,
        storage: est?.usage ?? null,
      });
    } catch (e) {
      setError(fmt(M.error, e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  async function runFile(f: File) {
    setFileMsg(null);
    try {
      const pcm = await decodeTo16k(await f.arrayBuffer());
      const r = await ai().benchSpeech(pcm);
      setFileMsg(fmt(M.fileText, r.text, (pcm.length / 16000).toFixed(1), ms(r.vadMs + r.asrMs)));
    } catch {
      setFileMsg(M.fileError);
    }
  }

  const verdict = (ok: boolean | null) => (ok === null ? M.na : ok ? M.ok : M.ng);
  const rows: [string, string, string, boolean | null][] = res
    ? [
        [
          M.rows.loadEmbed,
          res.loadEmbedMs === null ? M.loaded : `${ms(res.loadEmbedMs)}ms`,
          '—',
          null,
        ],
        [
          M.rows.loadSpeech,
          res.loadSpeechMs === null ? M.loaded : `${ms(res.loadSpeechMs)}ms`,
          '—',
          null,
        ],
        [M.rows.analyze, statText(res.analyze), `${TARGET.analyze}ms`, null],
        [M.rows.vad, res.vad ? statText(res.vad) : M.na, '—', null],
        [
          M.rows.asr,
          res.asr ? statText(res.asr) : M.na,
          `${TARGET.asr}ms`,
          res.asr ? res.asr.median <= TARGET.asr : null,
        ],
        [
          M.rows.e2e,
          res.e2e ? statText(res.e2e) : M.na,
          `${TARGET.e2eMedian}ms・95% ${TARGET.e2eP95}ms`,
          res.e2e ? res.e2e.median <= TARGET.e2eMedian && res.e2e.p95 <= TARGET.e2eP95 : null,
        ],
        [
          M.rows.memory,
          res.memory === null ? M.memoryNa : res.memory.all ? formatBytes(res.memory.bytes) : fmt(M.memoryMain, formatBytes(res.memory.bytes)),
          formatBytes(TARGET.memory),
          res.memory?.all ? res.memory.bytes <= TARGET.memory : null,
        ],
        [
          M.rows.models,
          formatBytes(res.models),
          formatBytes(TARGET.models),
          res.models <= TARGET.models,
        ],
        [M.rows.storage, res.storage === null ? M.na : formatBytes(res.storage), '—', null],
      ]
    : [];

  return (
    <Page title={M.title}>
      <p>{M.lead}</p>
      <Card className="text-xs break-all">
        <h2 className="mb-1 text-sm font-bold">{M.device}</h2>
        <p>{device.userAgent}</p>
        <p>
          cores {device.cores} ・ memory {device.deviceMemoryGB ?? '?'}GB ・ crossOriginIsolated{' '}
          {String(device.crossOriginIsolated)}
        </p>
      </Card>
      <Button variant="primary" size="lg" disabled={busy || !content} onClick={() => void run()}>
        {busy ? M.running : M.start}
      </Button>
      {error && <Banner tone="alert">{error}</Banner>}
      {res && (
        <Card className="space-y-2">
          {!res.asr && <Banner tone="warn">{M.noSpeech}</Banner>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th scope="col">{M.headItem}</th>
                  <th scope="col">{M.headValue}</th>
                  <th scope="col">{M.headTarget}</th>
                  <th scope="col">
                    <span className="sr-only">{M.headTarget}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, value, target, ok]) => (
                  <tr key={label} className="align-top">
                    <th scope="row" className="py-1 pr-2 text-left font-normal">
                      {label}
                    </th>
                    <td className="py-1 pr-2 tabular-nums">{value}</td>
                    <td className="py-1 pr-2">{target}</td>
                    <td className={ok === false ? 'py-1 font-bold text-alert' : 'py-1'}>
                      {verdict(ok)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs">{fmt(M.e2eNote, settings.endSilenceMs)}</p>
          <Button
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(
                JSON.stringify({ device, result: res, file: fileMsg }, null, 2),
              );
              setCopied(true);
            }}
          >
            {copied ? M.copied : M.copy}
          </Button>
        </Card>
      )}
      {res?.asr && (
        <Card>
          <label className="block">
            <span className="mb-1 block text-sm font-bold">{M.file}</span>
            <input
              type="file"
              accept="audio/*"
              className="block w-full text-sm"
              onChange={(e) => e.target.files?.[0] && void runFile(e.target.files[0])}
            />
          </label>
          {fileMsg && <p className="mt-2 text-sm">{fileMsg}</p>}
        </Card>
      )}
    </Page>
  );
}
