/** Whether the page opens with the trailer: not on links that lead to a game, nor on the way back from signing in. */
export function wantsTrailer({ search, hash }: { search: string; hash: string }, still: boolean): boolean {
  if (still) return false; // the reader asked the system for less movement
  const q = new URLSearchParams(search);
  if (['front', 'range', 'flight', 'menu', 'code', 'error', 'error_code'].some((k) => q.has(k))) return false;
  return !/(^|[#&])(access_token|error)=/.test(hash);
}
