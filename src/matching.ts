import { Tutor, StudentSubmission, RequestedSlot, MatchResult } from './types';

const SESSION_DURATION_MINS = 60; // length of one tutoring session

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Finds the 1-hour session slot at the start of the overlap between a student's
// requested window and a tutor's availability window.
// Returns null if the overlap is less than one full session.
//
// Example: student wants "Thursday afternoon" (15:00-18:00),
//          tutor is free Thursday 17:00-19:00
//          → overlap is 17:00-18:00, effective slot = Thursday 17:00-18:00 ✓
function findEffectiveSlot(
  studentSlot: RequestedSlot,
  window: { day: string; startTime: string; endTime: string },
): RequestedSlot | null {
  if (window.day !== studentSlot.day) return null;

  const slotStart = timeToMinutes(studentSlot.startTime);
  const slotEnd   = timeToMinutes(studentSlot.endTime);
  const winStart  = timeToMinutes(window.startTime);
  const winEnd    = timeToMinutes(window.endTime);

  const overlapStart = Math.max(slotStart, winStart);
  const overlapEnd   = Math.min(slotEnd, winEnd);

  if (overlapEnd - overlapStart < SESSION_DURATION_MINS) return null;

  return {
    day:       studentSlot.day,
    startTime: minutesToTime(overlapStart),
    endTime:   minutesToTime(overlapStart + SESSION_DURATION_MINS),
  };
}

function modeCompatible(tutorMode: Tutor['mode'], studentMode: 'Online' | 'In-Person'): boolean {
  return tutorMode === 'Both' || tutorMode === studentMode;
}

function subjectsMatch(tutorSubjects: string[], studentSubjects: string[]): boolean {
  const tutorSet = new Set(tutorSubjects.map(s => s.toLowerCase()));
  return studentSubjects.some(s => tutorSet.has(s.toLowerCase()));
}

// Returns all (tutor, effectiveSlot) pairs where the tutor can cover the student.
// effectiveSlot is a concrete 1-hour booking slot at the start of the overlap
// between the student's availability and the tutor's availability window.
export function findCandidates(
  submission: StudentSubmission,
  tutors: Tutor[],
): MatchResult[] {
  const candidates: MatchResult[] = [];

  for (const tutor of tutors) {
    if (!subjectsMatch(tutor.subjects, submission.subjects)) continue;
    if (!modeCompatible(tutor.mode, submission.mode)) continue;

    for (const studentSlot of submission.requestedSlots) {
      for (const window of tutor.availability) {
        const effectiveSlot = findEffectiveSlot(studentSlot, window);
        if (effectiveSlot) {
          candidates.push({ tutor, slot: effectiveSlot });
          break; // one match per availability window is enough
        }
      }
    }
  }

  return candidates;
}
