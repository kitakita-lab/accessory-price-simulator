import { describe, expect, it } from 'vitest';
import type { FormValues } from '../types';
import { calculate, formatCurrency, formatPercent } from './calculator';

// このファイルは「現在の挙動」を固定するためのテスト。
// 計算仕様の変更（docs/calculation-spec.md の判断案）はまだ反映していない。
// - it(...)       : いまの実装で成り立つこと。意図しない変化を検出する。
// - it.fails(...) : いまの実装では成り立たない、既知の不具合。直すと失敗に変わるので、
//                   そのとき it(...) に書き換える（黙って通り続けることはない）。
// - it.todo(...)  : 仕様の判断待ち。期待値は仕様の確定後に書く。

const DEFAULTS: FormValues = {
  partsCost: 0,
  hardwareCost: 0,
  packagingCost: 0,
  cardCost: 0,
  otherMaterialCost: 0,
  laborMinutes: 30,
  hourlyRate: 1200,
  boothFee: 0,
  parkingFee: 0,
  transportFee: 0,
  accommodationFee: 0,
  displayFee: 0,
  extraPackagingFee: 0,
  otherEventCost: 0,
  totalEventItems: 30,
  thisItemCount: 1,
  targetRevenue: 0,
  minimumProfit: 200,
  idealProfitRate: 0.3,
  brandLevel: 'standard',
  roundingMode: '100',
};

// 画面の「サンプル入力」と同じ値
const SAMPLE: FormValues = {
  ...DEFAULTS,
  partsCost: 320,
  hardwareCost: 80,
  packagingCost: 60,
  cardCost: 40,
  laborMinutes: 25,
  boothFee: 6500,
  parkingFee: 800,
  transportFee: 1500,
  displayFee: 2000,
  extraPackagingFee: 500,
  totalEventItems: 35,
  thisItemCount: 6,
  minimumProfit: 300,
};

const prices = (v: FormValues) => {
  const r = calculate(v);
  return [r.minimumPrice, r.recommendedPrice, r.brandPrice];
};

describe('基本の計算', () => {
  it('初期値', () => {
    const r = calculate(DEFAULTS);
    expect(r.materialsCost).toBe(0);
    expect(r.laborCost).toBe(600);
    expect(r.eventCostPerItem).toBe(0);
    expect(r.totalCost).toBe(600);
    expect(prices(DEFAULTS)).toEqual([800, 900, 1100]);
    expect(r.warnings).toEqual([]);
  });

  it('サンプル入力: 原価の内訳', () => {
    const r = calculate(SAMPLE);
    expect(r.materialsCost).toBe(500);
    expect(r.laborCost).toBe(500);
    expect(r.eventCostTotal).toBe(11300);
    expect(r.eventCostPerItem).toBeCloseTo(11300 / 35, 9);
    expect(r.totalCost).toBeCloseTo(1000 + 11300 / 35, 9);
  });

  it('サンプル入力: 利益と利益率は「価格 − 総原価」と「利益 ÷ 価格」', () => {
    const r = calculate(SAMPLE);
    expect(r.profitAtRecommended).toBeCloseTo(r.recommendedPrice - r.totalCost, 9);
    expect(r.profitRateAtRecommended).toBeCloseTo(
      r.profitAtRecommended / r.recommendedPrice,
      12,
    );
    expect(r.profitRateAtRecommended).toBeCloseTo(0.3038, 4);
  });
});

describe('丸め（サンプル入力）', () => {
  it.each([
    ['1', [1623, 1890, 2174]],
    ['10', [1630, 1890, 2180]],
    ['100', [1700, 1900, 2200]],
    ['psychological', [1800, 2000, 2200]],
  ] as const)('丸め設定 %s', (roundingMode, expected) => {
    expect(prices({ ...SAMPLE, roundingMode })).toEqual(expected);
  });
});

describe('ブランド係数（サンプル入力・100円単位）', () => {
  it.each([
    ['low', 2000],
    ['standard', 2200],
    ['high', 2500],
  ] as const)('%s', (brandLevel, expected) => {
    expect(calculate({ ...SAMPLE, brandLevel }).brandPrice).toBe(expected);
  });
});

describe('ゼロ・境界', () => {
  it('すべて 0 でも NaN にならない', () => {
    const r = calculate({ ...DEFAULTS, laborMinutes: 0, minimumProfit: 0 });
    expect(prices({ ...DEFAULTS, laborMinutes: 0, minimumProfit: 0 })).toEqual([0, 0, 0]);
    expect(r.profitRateAtMinimum).toBe(0);
    expect(r.profitRateAtRecommended).toBe(0);
    expect(r.profitRateAtBrand).toBe(0);
  });

  it('販売予定数 0 は按分せず、警告を出す', () => {
    const r = calculate({ ...SAMPLE, totalEventItems: 0 });
    expect(r.eventCostPerItem).toBe(0);
    expect(r.warnings).toContain('販売予定数は1以上の値を入力してください。');
  });

  it('販売予定数 1 は経費が全額のる', () => {
    const r = calculate({ ...SAMPLE, totalEventItems: 1 });
    expect(r.eventCostPerItem).toBe(11300);
    expect(r.totalCost).toBe(12300);
  });

  it('理想利益率 79% は式どおりに計算する', () => {
    expect(calculate({ ...SAMPLE, idealProfitRate: 0.79 }).recommendedPrice).toBe(6300);
  });

  it('負数は警告を出す', () => {
    const r = calculate({ ...DEFAULTS, partsCost: -300 });
    expect(r.warnings).toContain('マイナスの値が入力されています。数値を確認してください。');
  });
});

describe('不変条件（決まった乱数で 20,000 件）', () => {
  // 線形合同法。毎回同じ入力になる。
  let seed = 42;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const modes = ['1', '10', '100', 'psychological'] as const;
  const brands = ['low', 'standard', 'high'] as const;
  const cases: FormValues[] = Array.from({ length: 20000 }, (_, i) => ({
    ...DEFAULTS,
    partsCost: Math.round(rnd() * 3000),
    packagingCost: Math.round(rnd() * 200),
    laborMinutes: Math.round(rnd() * 120),
    hourlyRate: [1000, 1200, 1500][i % 3],
    boothFee: Math.round(rnd() * 20000),
    totalEventItems: 1 + Math.round(rnd() * 80),
    minimumProfit: Math.round(rnd() * 10) * 100,
    idealProfitRate: Math.round(rnd() * 79) / 100,
    brandLevel: brands[i % 3],
    roundingMode: modes[i % 4],
  }));

  it('最低価格は「総原価 + 希望利益」を下回らない（丸めで赤字にならない）', () => {
    for (const v of cases) {
      const r = calculate(v);
      expect(r.minimumPrice).toBeGreaterThanOrEqual(r.totalCost + v.minimumProfit - 1e-6);
    }
  });

  it('最低価格 ≤ 推奨価格 ≤ ブランド価格', () => {
    for (const v of cases) {
      const r = calculate(v);
      expect(r.minimumPrice).toBeLessThanOrEqual(r.recommendedPrice);
      expect(r.recommendedPrice).toBeLessThanOrEqual(r.brandPrice);
    }
  });

  it('価格・利益・利益率はすべて有限の数', () => {
    for (const v of cases) {
      const r = calculate(v);
      for (const n of [
        r.totalCost,
        r.minimumPrice,
        r.recommendedPrice,
        r.brandPrice,
        r.profitAtRecommended,
        r.profitRateAtRecommended,
      ]) {
        expect(Number.isFinite(n)).toBe(true);
      }
    }
  });

  it('1・10・100 円単位では、推奨価格の利益率は理想利益率以上', () => {
    for (const v of cases) {
      if (v.roundingMode === 'psychological' || v.idealProfitRate === 0) continue;
      const r = calculate(v);
      expect(r.profitRateAtRecommended).toBeGreaterThanOrEqual(v.idealProfitRate - 1e-9);
    }
  });
});

// 「端数調整あり」で、推奨価格の利益率が理想利益率に届かない入力
const SHORTFALL: FormValues = {
  ...DEFAULTS,
  partsCost: 300,
  minimumProfit: 300,
  roundingMode: 'psychological',
};

describe('既知の不具合の前提（いまの挙動の記録）', () => {
  // 下の it.fails が「別の理由で失敗している」ことにならないよう、前提を通常のテストで固定する。
  it('端数調整あり: 総原価 900 円・理想利益率 30% で、推奨価格は 1,200 円（利益率 25%）になる', () => {
    const r = calculate(SHORTFALL);
    expect(r.totalCost).toBe(900);
    expect(r.recommendedPrice).toBe(1200);
    expect(r.profitRateAtRecommended).toBeCloseTo(0.25, 12);
    expect(r.profitRateAtRecommended).toBeLessThan(SHORTFALL.idealProfitRate);
  });
});

describe('既知の不具合（直すまで失敗するのが正しい）', () => {
  it.fails('誤差: 制作 23 分 × 時給 1,200 円は 460 円（現状は 461 円）', () => {
    const r = calculate({
      ...DEFAULTS,
      laborMinutes: 23,
      minimumProfit: 0,
      roundingMode: '1',
    });
    expect(r.minimumPrice).toBe(460);
  });

  it.fails('誤差: 材料 1,020 円 + 制作 124 分は 3,500 円（現状は 3,600 円）', () => {
    const r = calculate({
      ...DEFAULTS,
      partsCost: 1020,
      laborMinutes: 124,
      minimumProfit: 0,
      roundingMode: '100',
    });
    expect(r.minimumPrice).toBe(3500);
  });

  it.fails('端数調整あり: 理想利益率に届かない推奨価格には警告が出る（現状は出ない）', () => {
    // 総原価 900 円・希望利益 300 円・理想利益率 30%。
    // 推奨価格は 1,200 円（利益率 25%）になるが、何も知らせない。
    const r = calculate(SHORTFALL);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it.fails('保存データの丸め設定が不正でも NaN を返さない（現状は NaN）', () => {
    const broken = { ...SAMPLE, roundingMode: 'x' } as unknown as FormValues;
    expect(Number.isFinite(calculate(broken).minimumPrice)).toBe(true);
  });
});

describe('仕様の判断待ち（docs/calculation-spec.md）', () => {
  it.todo('現金の回収ライン・人件費込みの回収ラインを別々に返す');
  it.todo('理想利益率 0% の扱い（現状は原価 × 1.3 に置き換わる）');
  it.todo('推奨価格の下限「最低価格 × 1.1」を残すか');
  it.todo('端数調整あり: 500 円未満と 20,000 円超の扱い');
  it.todo('負数・小数の販売予定数・範囲外の値を計算に通さない');
  it.todo('原価の内訳の表示が合計と一致する');
});

describe('表示の整形', () => {
  it('金額は円未満を四捨五入し、3 桁で区切る', () => {
    expect(formatCurrency(1322.857)).toBe('¥1,323');
    expect(formatCurrency(0)).toBe('¥0');
    expect(formatCurrency(1000000)).toBe('¥1,000,000');
  });

  it('割合は小数第 1 位まで', () => {
    expect(formatPercent(0.3038)).toBe('30.4%');
    expect(formatPercent(0)).toBe('0.0%');
  });
});
