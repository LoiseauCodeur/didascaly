import { NativeModules, Platform } from 'react-native';

export const DEFAULT_ROOM_ID = 'SALLE_MOLIERE';
export const DEFAULT_PLAY_SLUG = 'le-malade-imaginaire';
export const DEFAULT_API_PORT = 5000;
export const DEFAULT_IA_PORT = 8000;

export function getDefaultHost() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname;
  }

  // On Expo Go / React Native dev client, extract LAN IP from Metro bundle URL when available.
  const scriptURL = NativeModules?.SourceCode?.scriptURL;
  if (typeof scriptURL === 'string') {
    const match = scriptURL.match(/^https?:\/\/([^:/]+)/i);
    if (match && match[1]) {
      return match[1];
    }
  }

  return 'localhost';
}

export function sanitizeHost(rawHost) {
  if (!rawHost || typeof rawHost !== 'string') {
    return getDefaultHost();
  }

  return rawHost
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '') || getDefaultHost();
}

export function buildEndpoints(rawHost, apiPort = DEFAULT_API_PORT, iaPort = DEFAULT_IA_PORT) {
  const host = sanitizeHost(rawHost);
  const apiBaseUrl = `http://${host}:${apiPort}`;
  const iaBaseUrl = `http://${host}:${iaPort}`;

  return {
    host,
    apiBaseUrl,
    hubUrl: `${apiBaseUrl}/hubs/theater`,
    playsCatalogUrl: `${apiBaseUrl}/api/play`,
    playUrl: `${apiBaseUrl}/api/play/moliere`,
    playBySlugUrl: (slug) => `${apiBaseUrl}/api/play/${encodeURIComponent(slug || DEFAULT_PLAY_SLUG)}`,
    roomsUrl: `${apiBaseUrl}/api/rooms`,
    healthUrl: `${apiBaseUrl}/api/health`,
    iaBaseUrl,
    iaHealthUrl: `${iaBaseUrl}/health`,
    ttsUrl: `${iaBaseUrl}/synthesize`,
    sttUrl: `${iaBaseUrl}/transcribe`,
  };
}
