/**
 * Frame and input timing, collected on the UI thread inside the frame loop.
 * Every function is a worklet. Arrays grow for one session only (≈ 7,200
 * frames a minute at 120 Hz), so no ring buffer is needed.
 */
export interface FrameStats {
  /** Time between consecutive frames, ms. */
  frames: number[];
  /** CPU time our code spent per frame (logic + drawing commands), ms. */
  work: number[];
  /** Input event to the frame that used it, ms. */
  latency: number[];
}

export interface StatsSummary {
  frames: number;
  /** Detected display refresh rate, Hz (60, 90, 120…). */
  refreshHz: number;
  fps: number;
  p95FrameMs: number;
  maxFrameMs: number;
  /** Frames that took over 1.5 refresh intervals: a visible stutter. */
  jankPercent: number;
  medianWorkMs: number;
  p95WorkMs: number;
  medianLatencyMs: number;
  p95LatencyMs: number;
  latencySamples: number;
}

export function createFrameStats(): FrameStats {
  'worklet';
  return { frames: [], work: [], latency: [] };
}

function percentile(sorted: readonly number[], p: number): number {
  'worklet';
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function round1(value: number): number {
  'worklet';
  return Math.round(value * 10) / 10;
}

const DISPLAY_RATES = [60, 90, 120, 144];

/**
 * The display's refresh rate, from the fastest frames. A slow device misses
 * frames, so the median shows what it achieved, not what the screen offers.
 */
function refreshRate(sortedFrames: readonly number[]): number {
  'worklet';
  const fastest = percentile(sortedFrames, 10);
  if (fastest <= 0) return 60;
  const hz = 1000 / fastest;
  let best = 60;
  for (const rate of DISPLAY_RATES) {
    if (Math.abs(rate - hz) < Math.abs(best - hz)) best = rate;
  }
  return best;
}

/** Summary of the frames after `skip` warm-up frames. */
export function summarize(stats: FrameStats, skip = 0): StatsSummary {
  'worklet';
  const frames = stats.frames.slice(skip);
  const sortedFrames = [...frames].sort((a, b) => a - b);
  const refreshHz = refreshRate(sortedFrames);
  const interval = 1000 / refreshHz;
  let total = 0;
  let jank = 0;
  for (const ms of frames) {
    total += ms;
    if (ms > interval * 1.5) jank += 1;
  }
  const work = [...stats.work.slice(skip)].sort((a, b) => a - b);
  const latency = [...stats.latency].sort((a, b) => a - b);
  return {
    frames: frames.length,
    refreshHz,
    fps: frames.length > 0 ? round1((1000 * frames.length) / total) : 0,
    p95FrameMs: round1(percentile(sortedFrames, 95)),
    maxFrameMs: round1(sortedFrames[sortedFrames.length - 1] ?? 0),
    jankPercent: frames.length > 0 ? round1((100 * jank) / frames.length) : 0,
    medianWorkMs: round1(percentile(work, 50)),
    p95WorkMs: round1(percentile(work, 95)),
    medianLatencyMs: round1(percentile(latency, 50)),
    p95LatencyMs: round1(percentile(latency, 95)),
    latencySamples: latency.length,
  };
}
