/** 現在時刻の注入（判断型AIは Date.now を直接使わない） */
export interface Clock {
  /** UNIXエポックからのミリ秒 */
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

export function fixedClock(epochMs: number): Clock {
  return { now: () => epochMs };
}
