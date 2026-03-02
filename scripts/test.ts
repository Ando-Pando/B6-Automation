/**
 * Test script — simulates the new 3-step confirmation flow.
 *
 * Run with:  npm run test-submission
 *
 * Edit SAMPLE_SUBMISSION and flags below to try different scenarios.
 */

import 'dotenv/config';

// Override admin email for test runs
process.env.ADMIN_EMAIL = 'anderton.stock@icloud.com';

import { parseSubmission } from '../src/parseSubmission';
import { fetchTutors } from '../src/tutors';
import { findCandidates } from '../src/matching';
import { isTutorFree } from '../src/bookings';
import { sendCandidatesEmail, sendTutorRequestEmail } from '../src/email';
import { LeadCandidate } from '../src/leads';

// ── Edit this to test different scenarios ──────────────────────────────────
const SAMPLE_SUBMISSION = {
  studentName:     'Will Atkinson',
  studentEmail:    'will@elusion.net',
  phone:           '0410809155',
  yearLevel:       'Year 11',
  subjects:        'English Advanced',
  sessionMode:     'In Person',
  sessionsPerWeek: '1 session per week',
  availability:    'Thursday afternoon',
  referral:        'Charlie Galligan',
  message:         'Empty',
};

// Set to true to send real emails (admin gets candidates list + tutor request preview)
const SEND_EMAIL = true;

// Fake lead ID and base URL used in test links
const TEST_LEAD_ID = 'test-lead-001';
const BASE_URL     = process.env.BASE_URL ?? 'http://localhost:3000';
// ──────────────────────────────────────────────────────────────────────────

async function run() {
  console.log('\n── B6 Automation Test ─────────────────────────────');
  console.log('Submission:', SAMPLE_SUBMISSION);
  console.log('───────────────────────────────────────────────────\n');

  const submission = parseSubmission(SAMPLE_SUBMISSION as Record<string, unknown>);

  console.log('Parsed submission:');
  console.log(`  Student:      ${submission.studentName} (${submission.studentEmail})`);
  console.log(`  Subjects:     ${submission.subjects.join(', ')}`);
  console.log(`  Mode:         ${submission.mode}`);
  console.log(`  Raw avail:    "${submission.availabilityRaw}"`);
  console.log(`  Parsed slots:`);
  if (submission.requestedSlots.length === 0) {
    console.log('    ⚠ No slots parsed — check availability text');
  } else {
    submission.requestedSlots.forEach(s =>
      console.log(`    • ${s.day} ${s.startTime}–${s.endTime}`),
    );
  }

  if (submission.requestedSlots.length === 0) {
    console.log('\n✗ No time slots — would send no-match email\n');
    return;
  }

  const tutors = fetchTutors();
  console.log(`\nLoaded ${tutors.length} tutors from tutors.json`);

  const rawCandidates = findCandidates(submission, tutors);

  if (rawCandidates.length === 0) {
    console.log('✗ No tutors matched (subject / mode / availability)\n');
    return;
  }

  // Filter to free tutors and build candidate list
  const candidates: LeadCandidate[] = rawCandidates
    .filter(c => isTutorFree(c.tutor.name, c.slot))
    .map(c => ({
      tutorName:  c.tutor.name,
      tutorEmail: c.tutor.email,
      day:        c.slot.day,
      startTime:  c.slot.startTime,
      endTime:    c.slot.endTime,
    }));

  if (candidates.length === 0) {
    console.log('✗ All matching tutors are already booked\n');
    return;
  }

  console.log(`\nCandidate matches (${candidates.length}):`);
  candidates.forEach(c =>
    console.log(`  • ${c.tutorName} — ${c.day} ${c.startTime}–${c.endTime}`),
  );

  // ── Step 1: email admin with candidate list ──────────────────────────────
  if (SEND_EMAIL) {
    await sendCandidatesEmail(submission, candidates, TEST_LEAD_ID, BASE_URL);
    console.log(`\n✓ Candidates email sent to ${process.env.ADMIN_EMAIL}`);
    console.log('  Contains quick-assign links for each candidate.');
  }

  // ── Step 2: simulate admin picking first candidate ───────────────────────
  const pick = candidates[0];
  const slot = { day: pick.day, startTime: pick.startTime, endTime: pick.endTime };
  console.log(`\n── Simulating admin picking: ${pick.tutorName} on ${pick.day} ${pick.startTime}–${pick.endTime}`);

  const testToken = 'test-token-preview-only';

  if (SEND_EMAIL) {
    // Send tutor request to admin email as a preview
    // (in production this goes to the tutor's real email)
    await sendTutorRequestEmail(
      process.env.ADMIN_EMAIL!,
      pick.tutorName,
      submission,
      slot,
      testToken,
      BASE_URL,
    );
    console.log(`✓ Tutor request email preview sent to ${process.env.ADMIN_EMAIL}`);
    console.log('  (normally sent to tutor — placeholder emails used in dev)\n');
    console.log(`  YES link: ${BASE_URL}/tutor-response?token=${testToken}&response=yes`);
    console.log(`  NO link:  ${BASE_URL}/tutor-response?token=${testToken}&response=no`);
  }

  console.log('\n── Test complete ──────────────────────────────────');
  console.log('Real flow continues when tutor clicks Yes or No link.');
  console.log('  Yes → booking recorded, student emailed');
  console.log('  No  → tutor enters alternatives, student + admin emailed\n');
}

run().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
