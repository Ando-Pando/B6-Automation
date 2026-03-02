import nodemailer from 'nodemailer';
import { StudentSubmission } from './types';
import { LeadCandidate } from './leads';

function transporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
}

function studentBlock(s: StudentSubmission): string {
  return [
    `Student:        ${s.studentName}`,
    `Email:          ${s.studentEmail}`,
    `Phone:          ${s.phone || '—'}`,
    `Year Level:     ${s.yearLevel || '—'}`,
    `Subject(s):     ${s.subjects.join(', ') || '—'}`,
    `Mode:           ${s.mode}`,
    `Sessions/week:  ${s.sessionsPerWeek || '—'}`,
    `Availability:   ${s.availabilityRaw || '—'}`,
    `Referral:       ${s.referral || '—'}`,
    s.message && s.message !== 'Empty' ? `Message:        ${s.message}` : '',
  ].filter(Boolean).join('\n');
}

// ── Admin: candidate list with quick-assign links ─────────────────────────

export async function sendCandidatesEmail(
  submission: StudentSubmission,
  candidates: LeadCandidate[],
  leadId: string,
  baseUrl: string,
): Promise<void> {
  const candidateLines = candidates.map((c, i) => {
    const params = new URLSearchParams({
      leadId,
      tutorName:  c.tutorName,
      tutorEmail: c.tutorEmail,
      day:        c.day,
      start:      c.startTime,
      end:        c.endTime,
    });
    return [
      `  ${i + 1}. ${c.tutorName} — ${c.day} ${c.startTime}–${c.endTime}`,
      `     → Assign: ${baseUrl}/assign?${params.toString()}`,
    ].join('\n');
  }).join('\n\n');

  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      process.env.ADMIN_EMAIL,
    subject: `[B6] New enquiry — action required: ${submission.studentName}`,
    text: [
      `New tutoring enquiry — please assign a tutor.`,
      ``,
      studentBlock(submission),
      ``,
      `Available matches (${candidates.length}):`,
      candidateLines,
      ``,
      `Open dashboard: ${baseUrl}`,
    ].join('\n'),
  });
}

// ── Tutor: confirmation request ───────────────────────────────────────────

export async function sendTutorRequestEmail(
  tutorEmail: string,
  tutorName: string,
  submission: StudentSubmission,
  slot: { day: string; startTime: string; endTime: string },
  token: string,
  baseUrl: string,
): Promise<void> {
  const yesUrl = `${baseUrl}/tutor-response?token=${token}&response=yes`;
  const noUrl  = `${baseUrl}/tutor-response?token=${token}&response=no`;

  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      tutorEmail,
    subject: `[B6] Tutoring request — ${submission.studentName} (${slot.day}s ${slot.startTime}–${slot.endTime})`,
    text: [
      `Hi ${tutorName},`,
      ``,
      `You've been requested as a tutor for the following student:`,
      ``,
      `  Student:    ${submission.studentName} (${submission.yearLevel})`,
      `  Subject:    ${submission.subjects.join(', ')}`,
      `  Mode:       ${submission.mode}`,
      `  Session:    ${slot.day}s ${slot.startTime}–${slot.endTime} (weekly)`,
      ``,
      `Can you take this student at this time?`,
      ``,
      `  YES, I can make it:`,
      `  ${yesUrl}`,
      ``,
      `  NO / I'd prefer a different time:`,
      `  ${noUrl}`,
      ``,
      `If you click No, you'll be asked to enter times that work for you.`,
    ].join('\n'),
  });
}

// ── Student: confirmed session ────────────────────────────────────────────

export async function sendStudentConfirmedEmail(
  submission: StudentSubmission,
  tutorName: string,
  slot: { day: string; startTime: string; endTime: string },
): Promise<void> {
  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      submission.studentEmail,
    subject: `[Band 6] Your tutor has been confirmed!`,
    text: [
      `Hi ${submission.studentName},`,
      ``,
      `Great news — we've matched you with a tutor!`,
      ``,
      `  Tutor:    ${tutorName}`,
      `  Subject:  ${submission.subjects.join(', ')}`,
      `  Session:  ${slot.day}s ${slot.startTime}–${slot.endTime} (weekly)`,
      ``,
      `We'll be in touch shortly with further details.`,
      ``,
      `— Band 6 Tutoring`,
    ].join('\n'),
  });
}

// ── Student: tutor's alternative times ───────────────────────────────────

export async function sendStudentAlternativesEmail(
  submission: StudentSubmission,
  tutorName: string,
  alternatives: string,
): Promise<void> {
  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      submission.studentEmail,
    subject: `[Band 6] Tutor availability update`,
    text: [
      `Hi ${submission.studentName},`,
      ``,
      `Your matched tutor (${tutorName}) isn't available at the originally suggested time,`,
      `but has offered the following alternative times:`,
      ``,
      alternatives,
      ``,
      `Please reply to let us know if any of these work for you and we'll confirm the booking.`,
      ``,
      `— Band 6 Tutoring`,
    ].join('\n'),
  });
}

// ── Admin: tutor declined ─────────────────────────────────────────────────

export async function sendAdminTutorDeclinedEmail(
  submission: StudentSubmission,
  tutorName: string,
  slot: { day: string; startTime: string; endTime: string },
  alternatives: string,
  baseUrl: string,
): Promise<void> {
  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      process.env.ADMIN_EMAIL,
    subject: `[B6] Tutor declined: ${tutorName} → ${submission.studentName}`,
    text: [
      `${tutorName} cannot make ${slot.day} ${slot.startTime}–${slot.endTime} with ${submission.studentName}.`,
      ``,
      `Their available alternatives:`,
      alternatives,
      ``,
      `The student has been emailed with these alternative times.`,
      `The lead is back in Pending — you can assign a different tutor if needed.`,
      ``,
      `→ Dashboard: ${baseUrl}`,
    ].join('\n'),
  });
}

// ── Admin: auto-match notification ───────────────────────────────────────

export async function sendMatchEmail(
  submission: StudentSubmission,
  tutorName: string,
  slot: { day: string; startTime: string; endTime: string },
): Promise<void> {
  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      process.env.ADMIN_EMAIL,
    subject: `[B6] Matched: ${submission.studentName} → ${tutorName}`,
    text: [
      `A new student has been automatically matched with a tutor.`,
      ``,
      studentBlock(submission),
      ``,
      `Matched tutor:  ${tutorName}`,
      `Session:        ${slot.day}s ${slot.startTime}–${slot.endTime} (weekly)`,
      ``,
      `The booking has been recorded in the calendar.`,
    ].join('\n'),
  });
}

// ── Admin: no match found ─────────────────────────────────────────────────

export async function sendNoMatchEmail(submission: StudentSubmission): Promise<void> {
  const parsedSlots = submission.requestedSlots.length
    ? submission.requestedSlots.map(s => `${s.day} ${s.startTime}–${s.endTime}`).join(', ')
    : 'Could not parse — see raw availability below';

  await transporter().sendMail({
    from:    `B6 Automation <${process.env.GMAIL_USER}>`,
    to:      process.env.ADMIN_EMAIL,
    subject: `[B6] No match found: ${submission.studentName} — manual review needed`,
    text: [
      `No available tutor was found for the following submission.`,
      `Please review and assign manually.`,
      ``,
      studentBlock(submission),
      ``,
      `Parsed slots:   ${parsedSlots}`,
    ].join('\n'),
  });
}
