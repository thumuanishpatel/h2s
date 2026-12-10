/**
 * Campus zones, coordinates for the interactive SVG map, and walking-distance matrix
 * used by the Spatio-Temporal Matcher and Recovery Coordinator agents.
 */

export interface CampusZone {
  id: string;
  name: string;
  shortCode: string;
  x: number;
  y: number;
  recoveryDesk: string;
  adjacent: string[];
}

export const CAMPUS_ZONES: readonly CampusZone[] = [
  {
    id: 'main-library',
    name: 'Main Library',
    shortCode: 'LIB',
    x: 240,
    y: 120,
    recoveryDesk: 'Library Circulation Security Desk (Ground Floor)',
    adjacent: ['lecture-quad', 'innovation-lab', 'student-union']
  },
  {
    id: 'lecture-quad',
    name: 'Lecture Hall Quad',
    shortCode: 'LHQ',
    x: 440,
    y: 110,
    recoveryDesk: 'Academic Block A Reception Desk',
    adjacent: ['main-library', 'engineering-block', 'cafeteria']
  },
  {
    id: 'engineering-block',
    name: 'Engineering Block',
    shortCode: 'ENG',
    x: 640,
    y: 150,
    recoveryDesk: 'Engineering Dean Office Lost-Item Counter',
    adjacent: ['lecture-quad', 'innovation-lab', 'sports-complex']
  },
  {
    id: 'innovation-lab',
    name: 'Innovation Lab',
    shortCode: 'LAB',
    x: 420,
    y: 230,
    recoveryDesk: 'MakerSpace Front Kiosk',
    adjacent: ['main-library', 'engineering-block', 'student-union', 'cafeteria']
  },
  {
    id: 'student-union',
    name: 'Student Union',
    shortCode: 'UNI',
    x: 170,
    y: 260,
    recoveryDesk: 'Student Affairs Help Desk (Room 102)',
    adjacent: ['main-library', 'innovation-lab', 'hostel-gate']
  },
  {
    id: 'cafeteria',
    name: 'Central Cafeteria',
    shortCode: 'CAF',
    x: 560,
    y: 295,
    recoveryDesk: 'Cafeteria Cashier & Security Booth',
    adjacent: ['lecture-quad', 'innovation-lab', 'sports-complex', 'hostel-gate']
  },
  {
    id: 'sports-complex',
    name: 'Sports Complex',
    shortCode: 'SPT',
    x: 680,
    y: 370,
    recoveryDesk: 'Athletics Locker Room Office',
    adjacent: ['engineering-block', 'cafeteria']
  },
  {
    id: 'hostel-gate',
    name: 'North Hostel Gate',
    shortCode: 'HST',
    x: 250,
    y: 390,
    recoveryDesk: 'Main Campus Security Gatehouse',
    adjacent: ['student-union', 'cafeteria']
  }
] as const;

export const CAMPUS_ZONE_MAP = new Map<string, CampusZone>(
  CAMPUS_ZONES.map((zone) => [zone.id, zone])
);

/**
 * Computes shortest hop distance between two campus zones via BFS, plus Euclidean fallback.
 */
export function getZoneDistance(zoneAId: string, zoneBId: string): {
  hops: number;
  normalizedProximity: number;
  label: string;
} {
  if (zoneAId === zoneBId) {
    return { hops: 0, normalizedProximity: 1, label: 'Same building' };
  }

  const start = CAMPUS_ZONE_MAP.get(zoneAId);
  const target = CAMPUS_ZONE_MAP.get(zoneBId);
  if (!start || !target) {
    return { hops: 3, normalizedProximity: 0.35, label: 'Cross-campus' };
  }

  const visited = new Set<string>([zoneAId]);
  const queue: Array<{ id: string; hops: number }> = [{ id: zoneAId, hops: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const node = CAMPUS_ZONE_MAP.get(current.id);
    if (!node) continue;

    for (const neighbor of node.adjacent) {
      if (neighbor === zoneBId) {
        const hops = current.hops + 1;
        const normalizedProximity = hops === 1 ? 0.82 : hops === 2 ? 0.56 : 0.32;
        const label =
          hops === 1
            ? 'Adjacent zone (~2 min walk)'
            : hops === 2
              ? 'Nearby zone (~5 min walk)'
              : 'Across campus (~9 min walk)';
        return { hops, normalizedProximity, label };
      }
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({ id: neighbor, hops: current.hops + 1 });
      }
    }
  }

  return { hops: 3, normalizedProximity: 0.25, label: 'Distant zone' };
}

export function resolveCampusZoneId(rawLocation: string): string {
  const normalized = rawLocation.trim().toLowerCase();
  for (const zone of CAMPUS_ZONES) {
    if (
      zone.id === normalized ||
      zone.name.toLowerCase() === normalized ||
      zone.shortCode.toLowerCase() === normalized ||
      normalized.includes(zone.name.toLowerCase()) ||
      normalized.includes(zone.id.replace('-', ' '))
    ) {
      return zone.id;
    }
  }
  if (normalized.includes('lib')) return 'main-library';
  if (normalized.includes('eng')) return 'engineering-block';
  if (normalized.includes('cafe') || normalized.includes('food') || normalized.includes('canteen')) {
    return 'cafeteria';
  }
  if (normalized.includes('lab') || normalized.includes('maker')) return 'innovation-lab';
  if (normalized.includes('sport') || normalized.includes('gym')) return 'sports-complex';
  if (normalized.includes('hostel') || normalized.includes('gate') || normalized.includes('dorm')) {
    return 'hostel-gate';
  }
  if (normalized.includes('union') || normalized.includes('club')) return 'student-union';
  return 'lecture-quad';
}
