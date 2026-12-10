import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Upload, Sparkles } from 'lucide-react';
import { CAMPUS_ZONES } from '@shared/campus';
import { ITEM_CATEGORIES, type CreateReportInput, type ItemCategory, type ReportType } from '@shared/schemas';

interface ReportFormProps {
  onSubmit: (payload: CreateReportInput) => Promise<void>;
  submitting: boolean;
}

const SAMPLE_BOTTLE_SVG =
  'data:image/svg+xml;base64,' +
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180"><rect width="240" height="180" rx="18" fill="#0f172a"/><rect x="98" y="24" width="44" height="18" rx="4" fill="#1e293b" stroke="#475569" stroke-width="2"/><rect x="86" y="42" width="68" height="108" rx="14" fill="#0284c7" stroke="#38bdf8" stroke-width="2"/><circle cx="120" cy="96" r="14" fill="#fde047"/><text x="120" y="100" text-anchor="middle" fill="#0f172a" font-family="sans-serif" font-size="9" font-weight="bold">ROCKET</text></svg>`
  );

function localDateTimeNow(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

export function ReportForm({ onSubmit, submitting }: ReportFormProps) {
  const [type, setType] = useState<ReportType>('lost');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ItemCategory | ''>('');
  const [zoneId, setZoneId] = useState(CAMPUS_ZONES[0].id);
  const [locationNote, setLocationNote] = useState('');
  const [eventLocalTime, setEventLocalTime] = useState(localDateTimeNow);
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [finderPrivateNotes, setFinderPrivateNotes] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setImageDataUrl('');
      return;
    }
    if (file.size > 1_400_000) {
      setFileError('Image must be smaller than 1.4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const loadSampleDemoCase = () => {
    setType('lost');
    setTitle('Blue Hydro Flask Water Bottle');
    setDescription(
      'Lost my blue insulated metal Hydro Flask near the Sports Complex bleachers after practice. It has a yellow rocket sticker on it.'
    );
    setCategory('bottle-gear');
    setZoneId('sports-complex');
    setLocationNote('Basketball court bleachers');
    setReporterName('Meera Joshi');
    setReporterContact('meera.j@campus.edu');
    setImageDataUrl(SAMPLE_BOTTLE_SVG);
    setFinderPrivateNotes('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const isoTime = new Date(eventLocalTime).toISOString();
    await onSubmit({
      type,
      title,
      description,
      category: category === '' ? undefined : category,
      zoneId,
      locationNote,
      eventTime: isoTime,
      reporterName,
      reporterContact,
      imageDataUrl,
      finderPrivateNotes: type === 'found' ? finderPrivateNotes : ''
    });
    setTitle('');
    setDescription('');
    setLocationNote('');
    setFinderPrivateNotes('');
    setImageDataUrl('');
  };

  return (
    <section className="panel" aria-labelledby="report-form-heading">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '1rem'
        }}
      >
        <div>
          <h2 id="report-form-heading" style={{ marginBottom: '0.2rem' }}>
            Submit Lost or Found Report
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Agents automatically extract visual traits, redact PII, and search for matches.
          </p>
        </div>
        <button type="button" className="btn" onClick={loadSampleDemoCase}>
          <Sparkles size={16} aria-hidden="true" />
          Fill Sample Match Case
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="field-group">
          <span id="report-type-label" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
            Report Type
          </span>
          <div role="radiogroup" aria-labelledby="report-type-label" style={{ display: 'flex', gap: '0.6rem' }}>
            <button
              type="button"
              role="radio"
              aria-checked={type === 'lost'}
              className={`btn ${type === 'lost' ? 'btn-primary' : ''}`}
              onClick={() => setType('lost')}
            >
              I Lost an Item
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={type === 'found'}
              className={`btn ${type === 'found' ? 'btn-primary' : ''}`}
              onClick={() => setType('found')}
            >
              I Found an Item
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '0.85rem'
          }}
        >
          <div className="field-group">
            <label htmlFor="item-title">Item Title</label>
            <input
              id="item-title"
              className="input"
              required
              minLength={3}
              maxLength={120}
              placeholder="e.g., Black Lenovo Laptop Charger"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="item-category">Category (optional — AI auto-detects)</label>
            <select
              id="item-category"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory | '')}
            >
              <option value="">Auto-detect via Intake Agent</option>
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.replace('-', ' ')}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="item-zone">Campus Zone</label>
            <select
              id="item-zone"
              className="select"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
            >
              {CAMPUS_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="item-time">Approximate Date &amp; Time</label>
            <input
              id="item-time"
              type="datetime-local"
              className="input"
              required
              value={eventLocalTime}
              onChange={(e) => setEventLocalTime(e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="item-location-note">Specific Spot / Landmark</label>
          <input
            id="item-location-note"
            className="input"
            maxLength={160}
            placeholder="e.g., 2nd floor silent reading table near outlet"
            value={locationNote}
            onChange={(e) => setLocationNote(e.target.value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="item-description">
            Description (PII like phone/ID numbers is auto-redacted by Privacy Guard)
          </label>
          <textarea
            id="item-description"
            className="textarea"
            required
            minLength={10}
            maxLength={1500}
            placeholder="Color, brand, stickers, scratches, or where it was last seen..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {type === 'found' && (
          <div className="field-group">
            <label htmlFor="finder-private-notes">
              Hidden Verification Clues (Never shown publicly — used by Ownership Challenger)
            </label>
            <textarea
              id="finder-private-notes"
              className="textarea"
              maxLength={500}
              placeholder="e.g., Engraved initials on bottom; lockscreen shows a golden retriever; green keychain tag"
              value={finderPrivateNotes}
              onChange={(e) => setFinderPrivateNotes(e.target.value)}
            />
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '0.85rem'
          }}
        >
          <div className="field-group">
            <label htmlFor="reporter-name">Your Name</label>
            <input
              id="reporter-name"
              className="input"
              required
              minLength={2}
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label htmlFor="reporter-contact">Campus Email or Contact</label>
            <input
              id="reporter-contact"
              className="input"
              required
              minLength={3}
              value={reporterContact}
              onChange={(e) => setReporterContact(e.target.value)}
            />
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="item-photo">Item Photo (PNG, JPEG, WEBP, or SVG — max 1.4 MB)</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <input
              id="item-photo"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleFileChange}
              className="input"
              style={{ maxWidth: '340px' }}
            />
            {imageDataUrl && (
              <img
                src={imageDataUrl}
                alt="Preview of uploaded item"
                style={{
                  width: '72px',
                  height: '54px',
                  objectFit: 'cover',
                  borderRadius: '6px',
                  border: '1px solid var(--border)'
                }}
              />
            )}
          </div>
          {fileError && (
            <p role="alert" style={{ color: 'var(--danger)', margin: '0.25rem 0 0' }}>
              {fileError}
            </p>
          )}
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          <Upload size={16} aria-hidden="true" />
          {submitting ? 'Running Multi-Agent Intake...' : 'Submit & Run Detective Agents'}
        </button>
      </form>
    </section>
  );
}
