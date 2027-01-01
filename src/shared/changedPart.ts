/** Where two readings differ: the characters before `start` and after `end` of the new one are unchanged. Words change as a whole. */
export function changedPart(before: string, after: string): { start: number; end: number } {
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) start += 1;
  let kept = 0;
  while (kept < shortest - start && before[before.length - 1 - kept] === after[after.length - 1 - kept]) kept += 1;
  const end = after.length - kept;
  return /\p{L}/u.test(before.slice(start, before.length - kept) + after.slice(start, end)) ? { start: 0, end: after.length } : { start, end };
}
