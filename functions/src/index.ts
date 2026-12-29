import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { XMLParser } from 'fast-xml-parser';

if (!admin.apps.length) {
  admin.initializeApp();
}

export interface ParsedGovtAlert {
  id: string;
  source: 'NDMA_SACHET' | 'GDACS';
  title: string;
  description: string;
  eventType: 'Flood' | 'Cyclone' | 'Heatwave' | 'Power Outage' | 'Earthquake' | 'Severe Weather';
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor';
  areaDesc: string;
  lat: number | null;
  lng: number | null;
  radiusKm: number;
  onset: string;
  expires: string;
  publishedAt: string;
  instruction: string;
  link: string;
}

const SACHET_RSS_URL = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const GDACS_RSS_URL = 'https://www.gdacs.org/xml/rss.xml';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
});

// Lightweight sliding-window per-IP rate limiter to block automated scraping/flooding
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string, limit = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}

// Strip HTML tags, control chars, and dangerous URI schemes from upstream external feeds
function sanitizeText(raw: unknown, maxLen = 300): string {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/(javascript|vbscript|data):/gi, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeSafeUrl(raw: unknown, fallback: string): string {
  const s = String(raw ?? '').trim();
  return /^https?:\/\//i.test(s) ? s.slice(0, 300) : fallback;
}

interface CacheEntry {
  timestamp: number;
  payload: {
    ok: boolean;
    fetchedAt: string;
    sources: {
      sachet: { ok: boolean; count: number; error?: string };
      gdacs: { ok: boolean; count: number; error?: string };
    };
    alerts: ParsedGovtAlert[];
  };
}

let alertCache: CacheEntry | null = null;
const CACHE_TTL_MS = 3 * 60 * 1000;

function inferEventType(text: string): ParsedGovtAlert['eventType'] {
  const lower = text.toLowerCase();
  if (
    lower.includes('cyclone') ||
    lower.includes('hurricane') ||
    lower.includes('typhoon') ||
    lower.includes('storm surge')
  ) {
    return 'Cyclone';
  }
  if (
    lower.includes('flood') ||
    lower.includes('inundation') ||
    lower.includes('heavy rain') ||
    lower.includes('rainfall')
  ) {
    return 'Flood';
  }
  if (lower.includes('heat') || lower.includes('hot wave') || lower.includes('temperature')) {
    return 'Heatwave';
  }
  if (lower.includes('quake') || lower.includes('seismic') || lower.includes('tsunami')) {
    return 'Earthquake';
  }
  if (lower.includes('power') || lower.includes('grid') || lower.includes('outage')) {
    return 'Power Outage';
  }
  return 'Severe Weather';
}

function inferSeverity(text: string): ParsedGovtAlert['severity'] {
  const lower = text.toLowerCase();
  if (
    lower.includes('red') ||
    lower.includes('extreme') ||
    lower.includes('warning') ||
    lower.includes('very severe')
  ) {
    return 'Extreme';
  }
  if (lower.includes('orange') || lower.includes('severe') || lower.includes('alert')) {
    return 'Severe';
  }
  if (lower.includes('yellow') || lower.includes('watch') || lower.includes('moderate')) {
    return 'Moderate';
  }
  return 'Minor';
}

function parseGeoPoint(item: Record<string, unknown>): { lat: number | null; lng: number | null } {
  const geoLat = item['geo:lat'] ?? item['lat'];
  const geoLng = item['geo:long'] ?? item['geo:lng'] ?? item['long'];
  if (geoLat !== undefined && geoLng !== undefined) {
    const lat = Number(geoLat);
    const lng = Number(geoLng);
    if (!Number.isNaN(lat) && !Number.isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }
  const georssPoint = item['georss:point'];
  if (typeof georssPoint === 'string') {
    const parts = georssPoint.trim().split(/\s+/);
    if (parts.length >= 2) {
      const lat = Number(parts[0]);
      const lng = Number(parts[1]);
      if (!Number.isNaN(lat) && !Number.isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return { lat, lng };
      }
    }
  }
  return { lat: null, lng: null };
}

function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CommonsGrid-DisasterProxy/1.0 (+https://commonsgrid.org)',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSachetAlerts(): Promise<{ alerts: ParsedGovtAlert[]; error?: string }> {
  try {
    const xml = await fetchWithTimeout(SACHET_RSS_URL, 9000);
    const parsed = xmlParser.parse(xml);
    const rawItems = toArray(parsed?.rss?.channel?.item) as Record<string, unknown>[];
    const alerts: ParsedGovtAlert[] = rawItems.slice(0, 40).map((item, idx) => {
      const title = sanitizeText(item.title ?? 'NDMA SACHET Weather Advisory', 160);
      const description = sanitizeText(item.description ?? title, 320);
      const pubDate = String(item.pubDate ?? new Date().toISOString());
      const link = sanitizeSafeUrl(item.link, 'https://sachet.ndma.gov.in/');
      const { lat, lng } = parseGeoPoint(item);
      const areaDesc = sanitizeText(item['cap:areaDesc'] ?? item.category ?? title, 120);
      const combined = `${title} ${description} ${areaDesc}`;
      const publishedTs = Number.isNaN(Date.parse(pubDate)) ? Date.now() : Date.parse(pubDate);
      return {
        id: `sachet-${String(item.guid ?? idx).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
        source: 'NDMA_SACHET',
        title,
        description,
        eventType: inferEventType(combined),
        severity: inferSeverity(combined),
        areaDesc,
        lat,
        lng,
        radiusKm: 65,
        onset: new Date(publishedTs).toISOString(),
        expires: new Date(publishedTs + 12 * 60 * 60 * 1000).toISOString(),
        publishedAt: new Date(publishedTs).toISOString(),
        instruction:
          'Download your neighborhood offline map now, charge emergency power banks, and prepare to switch CommonsGrid to Crisis Mode.',
        link,
      };
    });
    return { alerts };
  } catch (err) {
    return { alerts: [], error: err instanceof Error ? err.message : 'SACHET fetch error' };
  }
}

async function fetchGdacsAlerts(): Promise<{ alerts: ParsedGovtAlert[]; error?: string }> {
  try {
    const xml = await fetchWithTimeout(GDACS_RSS_URL, 9000);
    const parsed = xmlParser.parse(xml);
    const rawItems = toArray(parsed?.rss?.channel?.item) as Record<string, unknown>[];
    const alerts: ParsedGovtAlert[] = rawItems.slice(0, 35).map((item, idx) => {
      const title = sanitizeText(item.title ?? 'GDACS Global Alert', 160);
      const description = sanitizeText(item.description ?? title, 320);
      const pubDate = String(item.pubDate ?? new Date().toISOString());
      const link = sanitizeSafeUrl(item.link, 'https://www.gdacs.org/');
      const alertLevel = sanitizeText(item['gdacs:alertlevel'] ?? '', 30);
      const country = sanitizeText(item['gdacs:country'] ?? 'Global', 80);
      const { lat, lng } = parseGeoPoint(item);
      const combined = `${alertLevel} ${title} ${description}`;
      const publishedTs = Number.isNaN(Date.parse(pubDate)) ? Date.now() : Date.parse(pubDate);
      return {
        id: `gdacs-${String(item.guid ?? idx).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
        source: 'GDACS',
        title,
        description,
        eventType: inferEventType(combined),
        severity: inferSeverity(combined),
        areaDesc: country,
        lat,
        lng,
        radiusKm: 120,
        onset: new Date(publishedTs).toISOString(),
        expires: new Date(publishedTs + 24 * 60 * 60 * 1000).toISOString(),
        publishedAt: new Date(publishedTs).toISOString(),
        instruction:
          'Follow local civil defense guidance. Cache offline neighborhood maps and review nearby emergency supply pins.',
        link,
      };
    });
    return { alerts };
  } catch (err) {
    return { alerts: [], error: err instanceof Error ? err.message : 'GDACS fetch error' };
  }
}

/**
 * Public Government Disaster Alert Feed Proxy (NDMA SACHET + GDACS)
 * Rate-limited and strictly sanitized.
 */
export const fetchGovtAlerts = onRequest(
  {
    cors: true,
    memory: '256MiB',
    timeoutSeconds: 30,
  },
  async (req, res) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Access-Control-Allow-Methods', 'GET, OPTIONS');

    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }

    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
    if (!checkRateLimit(clientIp, 45, 60_000)) {
      res.status(429).json({ ok: false, error: 'Rate limit exceeded. Try again shortly.' });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    if (!forceRefresh && alertCache && Date.now() - alertCache.timestamp < CACHE_TTL_MS) {
      res.set('Cache-Control', 'public, max-age=180');
      res.status(200).json(alertCache.payload);
      return;
    }

    const [sachetRes, gdacsRes] = await Promise.all([fetchSachetAlerts(), fetchGdacsAlerts()]);
    const combinedAlerts = [...sachetRes.alerts, ...gdacsRes.alerts];

    const payload = {
      ok: true,
      fetchedAt: new Date().toISOString(),
      sources: {
        sachet: {
          ok: !sachetRes.error,
          count: sachetRes.alerts.length,
          ...(sachetRes.error ? { error: sachetRes.error } : {}),
        },
        gdacs: {
          ok: !gdacsRes.error,
          count: gdacsRes.alerts.length,
          ...(gdacsRes.error ? { error: gdacsRes.error } : {}),
        },
      },
      alerts: combinedAlerts,
    };

    alertCache = { timestamp: Date.now(), payload };
    res.set('Cache-Control', 'public, max-age=180');
    res.status(200).json(payload);
  }
);

/**
 * Backend Admin Custom Claims Verification Endpoint (/api/admin/verify)
 * Strictly verifies Firebase Auth ID Token & Custom Claim `admin === true` server-side.
 */
export const verifyAdminClaims = onRequest(
  {
    cors: true,
    memory: '128MiB',
    timeoutSeconds: 15,
  },
  async (req, res) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ ok: false, admin: false, error: 'Missing Bearer token' });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    try {
      const decoded = await admin.auth().verifyIdToken(idToken, true);
      const isAdmin = decoded.admin === true;
      res.status(isAdmin ? 200 : 403).json({
        ok: isAdmin,
        admin: isAdmin,
        uid: decoded.uid,
      });
    } catch {
      res.status(401).json({ ok: false, admin: false, error: 'Invalid or revoked token' });
    }
  }
);

/**
 * Backend Admin Management Endpoint (/api/admin/manage-role)
 * Strictly requires a verified Firebase Auth Custom Claim `admin === true` caller.
 * Allows existing Admins to grant or revoke Admin Custom Claims on other users by email.
 */
export const manageAdminRole = onRequest(
  {
    cors: true,
    memory: '128MiB',
    timeoutSeconds: 20,
  },
  async (req, res) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Cache-Control', 'no-store');
    res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, error: 'Method not allowed' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ ok: false, error: 'Missing Bearer token' });
      return;
    }

    try {
      const caller = await admin.auth().verifyIdToken(authHeader.slice(7).trim(), true);
      if (caller.admin !== true) {
        res.status(403).json({ ok: false, error: 'Forbidden: verified Admin Custom Claim required' });
        return;
      }

      const targetEmail = String(req.body?.email || '').trim().toLowerCase();
      const action = String(req.body?.action || '').trim();
      if (!targetEmail || !targetEmail.includes('@') || !['grant', 'revoke'].includes(action)) {
        res.status(400).json({ ok: false, error: 'Provide valid email and action (grant | revoke)' });
        return;
      }

      const targetUser = await admin.auth().getUserByEmail(targetEmail);
      if (action === 'revoke' && targetUser.uid === caller.uid) {
        res.status(400).json({ ok: false, error: 'You cannot revoke your own active Admin role.' });
        return;
      }

      const nextIsAdmin = action === 'grant';
      await admin.auth().setCustomUserClaims(targetUser.uid, { admin: nextIsAdmin });
      await admin.auth().revokeRefreshTokens(targetUser.uid);

      await admin
        .firestore()
        .collection('users')
        .doc(targetUser.uid)
        .set(
          {
            uid: targetUser.uid,
            email: targetUser.email || targetEmail,
            displayName: targetUser.displayName || targetEmail.split('@')[0],
            role: nextIsAdmin ? 'admin' : 'resident',
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );

      res.status(200).json({
        ok: true,
        uid: targetUser.uid,
        email: targetUser.email || targetEmail,
        admin: nextIsAdmin,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update admin role',
      });
    }
  }
);
