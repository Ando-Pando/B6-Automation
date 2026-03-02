import { StudentSubmission, RequestedSlot } from './types';

// ─── Day name lookup ────────────────────────────────────────────────────────

const DAY_ALIASES: Record<string, string> = {
  monday: 'Monday', mon: 'Monday',
  tuesday: 'Tuesday', tue: 'Tuesday', tues: 'Tuesday',
  wednesday: 'Wednesday', wed: 'Wednesday',
  thursday: 'Thursday', thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday',
  friday: 'Friday', fri: 'Friday',
  saturday: 'Saturday', sat: 'Saturday',
  sunday: 'Sunday', sun: 'Sunday',
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const WEEKEND  = ['Saturday', 'Sunday'];

// ─── Time-of-day defaults (school tutoring context) ─────────────────────────

const TIME_OF_DAY: Record<string, { start: string; end: string }> = {
  morning:       { start: '09:00', end: '12:00' },
  afternoon:     { start: '15:00', end: '18:00' }, // after-school afternoons
  evening:       { start: '18:00', end: '21:00' },
  night:         { start: '18:00', end: '21:00' },
  'after school':{ start: '15:00', end: '18:00' },
  anytime:       { start: '09:00', end: '20:00' },
  flexible:      { start: '09:00', end: '20:00' },
  any:           { start: '09:00', end: '20:00' },
};

const DEFAULT_WINDOW = { start: '15:00', end: '18:00' }; // fallback if no time mentioned

// ─── Parse a clock time like "3pm", "4:30pm", "15:00" → "15:00" ─────────────

function parseClockTime(text: string): string | null {
  // Matches "3pm", "3:30pm", "15:00", "9am", "9:30am"
  const m = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return null;

  let hours = parseInt(m[1], 10);
  const mins = m[2] ? parseInt(m[2], 10) : 0;
  const meridiem = m[3]?.toLowerCase();

  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

// ─── Detect which days are mentioned ─────────────────────────────────────────

function extractDays(text: string): string[] {
  const lower = text.toLowerCase();
  const days: string[] = [];

  // "weekdays" / "weekday" → Mon–Fri
  if (/\bweekdays?\b/.test(lower)) {
    days.push(...WEEKDAYS);
  }
  // "weekends" / "weekend" → Sat–Sun
  if (/\bweekends?\b/.test(lower)) {
    days.push(...WEEKEND);
  }

  // Individual day names
  for (const [alias, full] of Object.entries(DAY_ALIASES)) {
    if (new RegExp(`\\b${alias}\\b`).test(lower) && !days.includes(full)) {
      days.push(full);
    }
  }

  return days;
}

// ─── Detect time window from text ─────────────────────────────────────────────

function extractTimeWindow(text: string): { start: string; end: string } {
  const lower = text.toLowerCase();

  // Explicit range: "3pm-5pm", "3:00-5:00", "3 to 5pm"
  const rangeMatch = lower.match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:[-–to]+)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i,
  );
  if (rangeMatch) {
    const start = parseClockTime(rangeMatch[1]);
    const end   = parseClockTime(rangeMatch[2]);
    if (start && end) return { start, end };
  }

  // "after 3pm" / "from 4pm"
  const afterMatch = lower.match(/(?:after|from)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  if (afterMatch) {
    const start = parseClockTime(afterMatch[1]);
    if (start) return { start, end: '21:00' };
  }

  // Named time-of-day keywords (longest match first to catch "after school")
  for (const keyword of Object.keys(TIME_OF_DAY).sort((a, b) => b.length - a.length)) {
    if (lower.includes(keyword)) return TIME_OF_DAY[keyword];
  }

  // Single clock time with no range → assume 1-hour slot
  const single = lower.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i);
  if (single) {
    const start = parseClockTime(single[1]);
    if (start) {
      const [h, m] = start.split(':').map(Number);
      const endH = String(Math.min(h + 1, 23)).padStart(2, '0');
      return { start, end: `${endH}:${String(m).padStart(2, '0')}` };
    }
  }

  return DEFAULT_WINDOW;
}

// ─── Main availability parser ─────────────────────────────────────────────────

function parseAvailability(raw: string): RequestedSlot[] {
  if (!raw.trim()) return [];

  const days = extractDays(raw);
  if (days.length === 0) return [];

  const { start, end } = extractTimeWindow(raw);

  return days.map(day => ({ day, startTime: start, endTime: end }));
}

// ─── Maps Formspark sessionMode values to our internal type ──────────────────

function normaliseMode(raw: string): 'Online' | 'In-Person' {
  return raw.toLowerCase().includes('online') ? 'Online' : 'In-Person';
}

// ─── Main export ──────────────────────────────────────────────────────────────

// Parses a Formspark POST body into a StudentSubmission.
// Field names match the live Formspark form exactly.
export function parseSubmission(body: Record<string, unknown>): StudentSubmission {
  const studentName     = String(body.studentName     ?? '').trim();
  const studentEmail    = String(body.studentEmail    ?? '').trim();
  const phone           = String(body.phone           ?? '').trim();
  const yearLevel       = String(body.yearLevel       ?? '').trim();
  const sessionsPerWeek = String(body.sessionsPerWeek ?? '').trim();
  const availabilityRaw = String(body.availability    ?? '').trim();
  const referral        = String(body.referral        ?? '').trim();
  const message         = String(body.message         ?? '').trim();

  const mode = normaliseMode(String(body.sessionMode ?? 'In-Person'));

  // subjects can arrive as a comma-separated string or an array
  let subjects: string[] = [];
  if (Array.isArray(body.subjects)) {
    subjects = (body.subjects as string[]).map(s => s.trim()).filter(Boolean);
  } else if (typeof body.subjects === 'string') {
    subjects = body.subjects.split(',').map(s => s.trim()).filter(Boolean);
  }

  const requestedSlots = parseAvailability(availabilityRaw);

  return {
    studentName,
    studentEmail,
    phone,
    yearLevel,
    subjects,
    mode,
    sessionsPerWeek,
    availabilityRaw,
    requestedSlots,
    referral,
    message,
  };
}
