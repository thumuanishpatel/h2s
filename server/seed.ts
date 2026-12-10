import type { CreateReportInput } from '../shared/schemas.js';

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg.trim(), 'utf8').toString('base64')}`;
}

export const SEED_IMAGES = {
  earbudsFound: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
      <rect width="240" height="180" rx="18" fill="#0f172a"/>
      <rect x="62" y="34" width="116" height="112" rx="28" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3"/>
      <line x1="64" y1="74" x2="176" y2="74" stroke="#94a3b8" stroke-width="2"/>
      <circle cx="120" cy="92" r="4" fill="#22c55e"/>
      <polygon points="154,104 162,120 146,120" fill="#f59e0b"/>
      <text x="120" y="164" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="11">Found Earbuds Case</text>
    </svg>
  `),
  earbudsLost: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
      <rect width="240" height="180" rx="18" fill="#1e293b"/>
      <rect x="65" y="36" width="110" height="108" rx="26" fill="#f1f5f9" stroke="#94a3b8" stroke-width="2"/>
      <line x1="66" y1="76" x2="174" y2="76" stroke="#cbd5e1" stroke-width="2"/>
      <circle cx="120" cy="94" r="4" fill="#10b981"/>
      <text x="120" y="164" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="11">White Wireless Case</text>
    </svg>
  `),
  bottleFound: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
      <rect width="240" height="180" rx="18" fill="#0f172a"/>
      <rect x="98" y="24" width="44" height="18" rx="4" fill="#1e293b" stroke="#475569" stroke-width="2"/>
      <rect x="86" y="42" width="68" height="108" rx="14" fill="#0284c7" stroke="#38bdf8" stroke-width="2"/>
      <circle cx="120" cy="96" r="14" fill="#fde047"/>
      <text x="120" y="100" text-anchor="middle" fill="#0f172a" font-family="sans-serif" font-size="9" font-weight="bold">ROCKET</text>
      <text x="120" y="166" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="11">Insulated Steel Bottle</text>
    </svg>
  `),
  idCardFound: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
      <rect width="240" height="180" rx="18" fill="#172554"/>
      <rect x="38" y="36" width="164" height="104" rx="10" fill="#f8fafc" stroke="#60a5fa" stroke-width="2"/>
      <rect x="52" y="54" width="38" height="44" rx="4" fill="#94a3b8"/>
      <rect x="102" y="56" width="84" height="10" rx="3" fill="#1e293b"/>
      <rect x="102" y="74" width="62" height="8" rx="3" fill="#64748b"/>
      <rect x="102" y="90" width="72" height="8" rx="3" fill="#0f172a"/>
      <text x="120" y="164" text-anchor="middle" fill="#bfdbfe" font-family="sans-serif" font-size="11">Campus Smart ID</text>
    </svg>
  `),
  walletLost: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
      <rect width="240" height="180" rx="18" fill="#1c1917"/>
      <rect x="46" y="42" width="148" height="92" rx="12" fill="#44403c" stroke="#a8a29e" stroke-width="2"/>
      <rect x="148" y="72" width="46" height="28" rx="6" fill="#292524" stroke="#78716c" stroke-width="1.5"/>
      <circle cx="164" cy="86" r="4" fill="#eab308"/>
      <text x="120" y="164" text-anchor="middle" fill="#d6d3d1" font-family="sans-serif" font-size="11">Dark Leather Bifold</text>
    </svg>
  `)
};

export function createSeedInputs(now = new Date()): CreateReportInput[] {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();

  return [
    {
      type: 'lost',
      title: 'Apple AirPods Pro 2 Case (White)',
      description:
        'Left my white Apple AirPods Pro wireless charging case near the 2nd floor silent study tables at Main Library. Has a small yellow triangle sticker on the bottom right corner.',
      category: 'electronics',
      zoneId: 'main-library',
      locationNote: '2nd floor quiet reading tables near window',
      eventTime: hoursAgo(5),
      reporterName: 'Aarav Mehta',
      reporterContact: 'aarav.m@campus.edu',
      imageDataUrl: SEED_IMAGES.earbudsLost,
      finderPrivateNotes: ''
    },
    {
      type: 'found',
      title: 'White Wireless Earbuds Charging Case',
      description:
        'Found a white Apple wireless earbuds case sitting on a charging bench outside Innovation Lab. LED light turns green when opened.',
      category: 'electronics',
      zoneId: 'innovation-lab',
      locationNote: 'Outside MakerSpace charging bench',
      eventTime: hoursAgo(3.5),
      reporterName: 'Diya Nair',
      reporterContact: 'diya.n@campus.edu',
      imageDataUrl: SEED_IMAGES.earbudsFound,
      finderPrivateNotes:
        'Has a tiny yellow triangle sticker near the bottom right and engraved initials A.M. inside the lid'
    },
    {
      type: 'found',
      title: 'Blue Insulated Hydro Flask Water Bottle',
      description:
        'Found a sky-blue metal water bottle left by the basketball bleachers. Has a bright yellow rocket sticker on the side and a black loop cap.',
      category: 'bottle-gear',
      zoneId: 'sports-complex',
      locationNote: 'North bleachers next to water fountain',
      eventTime: hoursAgo(2),
      reporterName: 'Kabir Rao',
      reporterContact: 'kabir.r@campus.edu',
      imageDataUrl: SEED_IMAGES.bottleFound,
      finderPrivateNotes: 'Yellow sticker says ROCKET and there is a small dent on the bottom rim'
    },
    {
      type: 'found',
      title: 'Student Smart ID Card in Clear Lanyard',
      description:
        'Picked up a student ID card STU-2026-8841 near Central Cafeteria counter 2. Contact me at 987-654-3210 or cafe-desk@campus.edu if yours.',
      category: 'id-card',
      zoneId: 'cafeteria',
      locationNote: 'Counter 2 pickup tray',
      eventTime: hoursAgo(1.5),
      reporterName: 'Sneha Verma',
      reporterContact: 'sneha.v@campus.edu',
      imageDataUrl: SEED_IMAGES.idCardFound,
      finderPrivateNotes: 'Department printed on back is Computer Science and lanyard clip is neon green'
    },
    {
      type: 'lost',
      title: 'Charcoal Leather Bifold Wallet',
      description:
        'Dropped my dark charcoal leather wallet somewhere between Lecture Hall Quad and Central Cafeteria after the 3 PM class. Contains metro card and library pass.',
      category: 'wallet',
      zoneId: 'lecture-quad',
      locationNote: 'Walkway between Block A and Cafeteria',
      eventTime: hoursAgo(4),
      reporterName: 'Rohan Kulkarni',
      reporterContact: 'rohan.k@campus.edu',
      imageDataUrl: SEED_IMAGES.walletLost,
      finderPrivateNotes: ''
    }
  ];
}
