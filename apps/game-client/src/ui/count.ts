/** Runs a number from `a` to `b` in `ms`, slowing down towards the end. What it returns ends it: at the goal, or where it is. */
export function run(a: number, b: number, ms: number, f: (v: number) => void): (finish?: boolean) => void {
  let raf = 0, over = ms <= 0 || a === b;
  const start = performance.now();
  const step = (now: number): void => {
    const k = Math.min(1, Math.max(0, (now - start) / ms));
    over = k >= 1;
    f(over ? b : a + (b - a) * (1 - (1 - k) ** 3));
    if (!over) raf = requestAnimationFrame(step);
  };
  if (over) f(b);
  else {
    f(a);
    raf = requestAnimationFrame(step);
  }
  return (finish = true) => {
    cancelAnimationFrame(raf);
    if (!over && finish) f(b);
    over = true;
  };
}

/** 12345.6 as "12,346". */
export const nf = (v: number): string => Math.round(v).toLocaleString('en-US');

const ORD = ['th', 'st', 'nd', 'rd'];
/** 2 as "2nd". */
export const ordinal = (n: number): string => `${n}${ORD[(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
