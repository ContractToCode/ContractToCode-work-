/** Where the browser may open a call connection. LiveKit Cloud also uses regional addresses of the same domain. */
export function callOrigins(url: string | null): string[] {
  if (!url) return [];
  const cloud = new URL(url).hostname.endsWith('.livekit.cloud')
    ? ['wss://*.livekit.cloud', 'https://*.livekit.cloud']
    : [];
  return [url, url.replace(/^ws/, 'http'), ...cloud];
}
