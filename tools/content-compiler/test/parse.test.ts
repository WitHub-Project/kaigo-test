import { describe, expect, it } from 'vitest';
import { expandIds, parseIntensity, parseLeadTypes, parseSlots, quoted, splitList, templateTimeHints } from '../src/parse';
import { buildContent } from '../src/build-content';

describe('表記の読み取り', () => {
  it('範囲の展開', () => {
    expect(expandIds('K01〜K03')).toEqual(['K01', 'K02', 'K03']);
    expect(expandIds('C01,C02')).toEqual(['C01', 'C02']);
    expect(splitList('全般')).toEqual([]);
  });
  it('強さ', () => {
    expect(parseIntensity('弱〜強')).toEqual({ min: 1, max: 3 });
    expect(parseIntensity('中')).toEqual({ min: 2, max: 2 });
    expect(parseIntensity('—')).toBeNull();
    expect(() => parseIntensity('とても強い')).toThrow();
  });
  it('先頭に出す類型', () => {
    expect(parseLeadTypes('共感型→傾聴型')).toEqual(['empathy', 'listening']);
    expect(parseLeadTypes('傾聴型→転換型（快の刺激）')).toEqual(['listening', 'redirect']);
  });
  it('かぎかっこの語', () => {
    expect(quoted('「家に帰る」「早く帰らなきゃ」など')).toEqual(['家に帰る', '早く帰らなきゃ']);
  });
  it('差し込み欄', () => {
    expect(parseSlots('{呼び名}さん、{本人の言葉}ですね')).toEqual(['呼び名', '本人の言葉']);
    expect(() => parseSlots('{未定義}')).toThrow();
  });
  it('時間帯の手がかり', () => {
    expect(templateTimeHints('まだ夜ですよ。朝までぐっすり休みましょうね')).toContain('night');
    expect(templateTimeHints('お茶を入れますね')).toEqual([]);
  });
});

describe('一覧xlsxからのビルド', () => {
  it('構造の誤りなく作れて、仕様の件数がそろう', async () => {
    const { bundle, log } = await buildContent('demo');
    const structural = log.issues.filter((i) => i.severity === 'error' && !i.where.startsWith('応対ルール'));
    expect(structural).toEqual([]);
    expect(bundle.categories).toHaveLength(32);
    expect(bundle.emotions).toHaveLength(12);
    expect(bundle.scenes).toHaveLength(22);
    expect(bundle.behaviors).toHaveLength(31);
    // 今の一覧 59 ＋ 180例版 40（P11-08）
    expect(bundle.advices).toHaveLength(99);
    expect(bundle.templates.length).toBeGreaterThanOrEqual(490);
    // すべての定型文に想定発話が3つ以上ある（仕様5.1）
    for (const t of bundle.templates) expect(t.expectedUtterances.length, t.id).toBeGreaterThanOrEqual(3);
    // 汎用の受け止めの文（4.5）と緊急時の文がある
    expect(bundle.templates.some((t) => t.role === 'fallbackCategory')).toBe(true);
    expect(bundle.templates.some((t) => t.role === 'fallbackAsr')).toBe(true);
    expect(bundle.templates.some((t) => t.role === 'emergency')).toBe(true);
  }, 30000);
});
