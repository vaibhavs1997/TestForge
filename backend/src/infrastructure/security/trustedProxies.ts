import { isIP } from 'node:net';

/** Only explicitly configured proxy addresses may supply client forwarding headers. */
export function parseTrustedProxies(value?: string): string[] | false {
  if (!value?.trim()) return false;
  const entries = value.split(',').map(entry => entry.trim());
  for (const entry of entries) {
    const parts = entry.split('/');
    const version = isIP(parts[0]);
    const prefix = parts[1];
    if (!version || parts.length > 2 || (prefix !== undefined &&
      (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (version === 4 ? 32 : 128)))) {
      throw new Error('TESTFORGE_TRUSTED_PROXIES must contain explicit IP addresses or CIDRs with nonzero prefixes.');
    }
  }
  return [...new Set(entries)];
}
