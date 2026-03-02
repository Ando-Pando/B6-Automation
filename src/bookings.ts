import * as fs from 'fs';
import * as path from 'path';
import { RequestedSlot, MatchResult } from './types';

const BOOKINGS_PATH = path.join(__dirname, '..', 'data', 'bookings.json');

export interface Booking {
  id: string;
  tutorName: string;
  studentName: string;
  subject: string;
  day: string;
  startTime: string;
  endTime: string;
  bookedAt: string;
}

function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function load(): Booking[] {
  if (!fs.existsSync(BOOKINGS_PATH)) return [];
  const raw = JSON.parse(fs.readFileSync(BOOKINGS_PATH, 'utf-8')) as Booking[];
  // Migrate legacy entries that pre-date the id field
  let dirty = false;
  raw.forEach(b => {
    if (!b.id) { b.id = newId(); dirty = true; }
  });
  if (dirty) save(raw);
  return raw;
}

function save(bookings: Booking[]): void {
  fs.mkdirSync(path.dirname(BOOKINGS_PATH), { recursive: true });
  fs.writeFileSync(BOOKINGS_PATH, JSON.stringify(bookings, null, 2));
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function overlaps(
  a: { startTime: string; endTime: string },
  b: { startTime: string; endTime: string },
): boolean {
  return toMinutes(a.startTime) < toMinutes(b.endTime) &&
         toMinutes(a.endTime)   > toMinutes(b.startTime);
}

export function isTutorFree(tutorName: string, slot: RequestedSlot): boolean {
  return !load().some(
    b => b.tutorName === tutorName && b.day === slot.day && overlaps(b, slot),
  );
}

export function getAllBookings(): Booking[] {
  return load();
}

// Records a confirmed booking (from automated flow)
export function recordBooking(
  match: MatchResult,
  studentName: string,
  subject: string,
): void {
  const bookings = load();
  bookings.push({
    id:          newId(),
    tutorName:   match.tutor.name,
    studentName,
    subject,
    day:         match.slot.day,
    startTime:   match.slot.startTime,
    endTime:     match.slot.endTime,
    bookedAt:    new Date().toISOString(),
  });
  save(bookings);
}

// Manually adds a booking (from dashboard)
export function addBooking(
  data: Omit<Booking, 'id' | 'bookedAt'>,
): Booking {
  const bookings = load();
  const booking: Booking = { id: newId(), ...data, bookedAt: new Date().toISOString() };
  bookings.push(booking);
  save(bookings);
  return booking;
}

// Updates an existing booking by id
export function updateBooking(
  id: string,
  fields: Partial<Omit<Booking, 'id' | 'bookedAt'>>,
): Booking | null {
  const bookings = load();
  const idx = bookings.findIndex(b => b.id === id);
  if (idx === -1) return null;
  bookings[idx] = { ...bookings[idx], ...fields };
  save(bookings);
  return bookings[idx];
}

// Deletes a booking by id
export function deleteBooking(id: string): boolean {
  const bookings = load();
  const idx = bookings.findIndex(b => b.id === id);
  if (idx === -1) return false;
  bookings.splice(idx, 1);
  save(bookings);
  return true;
}
