import { CAMPUS_ZONES, type CampusZone } from '@shared/campus';
import type { ItemReport } from '@shared/schemas';

interface CampusMapProps {
  reports: ItemReport[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string | null) => void;
}

export function CampusMap({ reports, selectedZoneId, onSelectZone }: CampusMapProps) {
  const countsByZone = new Map<string, { lost: number; found: number }>();
  for (const zone of CAMPUS_ZONES) {
    countsByZone.set(zone.id, { lost: 0, found: 0 });
  }
  for (const report of reports) {
    if (report.status === 'recovered') continue;
    const entry = countsByZone.get(report.zoneId);
    if (!entry) continue;
    if (report.type === 'lost') entry.lost += 1;
    else entry.found += 1;
  }

  const edges: Array<[CampusZone, CampusZone]> = [];
  const seen = new Set<string>();
  for (const zone of CAMPUS_ZONES) {
    for (const neighborId of zone.adjacent) {
      const key = [zone.id, neighborId].sort().join('--');
      if (seen.has(key)) continue;
      seen.add(key);
      const neighbor = CAMPUS_ZONES.find((z) => z.id === neighborId);
      if (neighbor) edges.push([zone, neighbor]);
    }
  }

  return (
    <section className="panel" aria-labelledby="campus-map-heading">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '0.75rem'
        }}
      >
        <div>
          <h2 id="campus-map-heading" style={{ marginBottom: '0.2rem' }}>
            Campus Spatial Graph &amp; Active Zones
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Select a building node to filter open reports and see adjacent walking routes.
          </p>
        </div>
        {selectedZoneId && (
          <button type="button" className="btn" onClick={() => onSelectZone(null)}>
            Clear Zone Filter
          </button>
        )}
      </div>

      <svg
        viewBox="0 0 820 470"
        role="img"
        aria-label="Interactive campus zone map showing lost and found item counts across 8 buildings"
        style={{
          width: '100%',
          height: 'auto',
          background: '#0b1120',
          borderRadius: '10px',
          border: '1px solid var(--border)'
        }}
      >
        {/* Campus footpaths */}
        {edges.map(([a, b]) => (
          <line
            key={`${a.id}-${b.id}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke="#334155"
            strokeWidth={3}
            strokeDasharray="6 4"
          />
        ))}

        {/* Building nodes */}
        {CAMPUS_ZONES.map((zone) => {
          const counts = countsByZone.get(zone.id) ?? { lost: 0, found: 0 };
          const isSelected = selectedZoneId === zone.id;
          return (
            <g
              key={zone.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${zone.name}: ${counts.lost} lost, ${counts.found} found. Activate to filter.`}
              onClick={() => onSelectZone(isSelected ? null : zone.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectZone(isSelected ? null : zone.id);
                }
              }}
              style={{ cursor: 'pointer' }}
            >
              <circle
                cx={zone.x}
                cy={zone.y}
                r={isSelected ? 34 : 29}
                fill={isSelected ? '#0284c7' : '#172033'}
                stroke={isSelected ? '#7dd3fc' : '#475569'}
                strokeWidth={isSelected ? 3 : 2}
              />
              <text
                x={zone.x}
                y={zone.y - 2}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="12"
                fontWeight="700"
              >
                {zone.shortCode}
              </text>
              <text
                x={zone.x}
                y={zone.y + 13}
                textAnchor="middle"
                fill="#cbd5e1"
                fontSize="10"
              >
                L:{counts.lost} F:{counts.found}
              </text>
              <text
                x={zone.x}
                y={zone.y + 48}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="12"
                fontWeight="600"
              >
                {zone.name}
              </text>
            </g>
          );
        })}
      </svg>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: '0.6rem',
          marginTop: '0.9rem'
        }}
      >
        {CAMPUS_ZONES.map((zone) => {
          const counts = countsByZone.get(zone.id) ?? { lost: 0, found: 0 };
          const active = selectedZoneId === zone.id;
          return (
            <button
              key={zone.id}
              type="button"
              className={`btn ${active ? 'btn-primary' : ''}`}
              aria-pressed={active}
              onClick={() => onSelectZone(active ? null : zone.id)}
              style={{ justifyContent: 'space-between', textAlign: 'left' }}
            >
              <span>{zone.name}</span>
              <span className="muted" style={{ color: active ? '#e0f2fe' : undefined }}>
                {counts.lost}L / {counts.found}F
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
