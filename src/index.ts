import 'dotenv/config';
import * as path from 'path';
import * as crypto from 'crypto';
import express, { Request, Response } from 'express';
import { parseSubmission } from './parseSubmission';
import { fetchTutors } from './tutors';
import { findCandidates } from './matching';
import { isTutorFree, recordBooking, getAllBookings, addBooking, updateBooking, deleteBooking } from './bookings';
import { sendMatchEmail, sendCandidatesEmail, sendTutorRequestEmail, sendStudentConfirmedEmail,
         sendStudentAlternativesEmail, sendAdminTutorDeclinedEmail,
         sendNoMatchEmail } from './email';
import { createLead, updateLead, getAllLeads, getLeadByToken, Lead } from './leads';
import { StudentSubmission, MatchResult } from './types';

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true })); // for POST /tutor-response form
app.use(express.static(path.join(__dirname, '..', 'public')));

const port = Number(process.env.PORT ?? 3000);

function baseUrl(): string {
  return process.env.BASE_URL ?? `http://localhost:${port}`;
}

// ── Simple HTML page helper ────────────────────────────────────────────────

function simplePage(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
           max-width: 480px; margin: 80px auto; padding: 0 20px; color: #111; }
    h1 { font-size: 1.3rem; margin-bottom: 12px; }
    p  { line-height: 1.7; color: #444; white-space: pre-line; }
    a  { color: #1a56db; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p>${body}</p>
  <p style="margin-top:24px"><a href="/">← Dashboard</a></p>
</body>
</html>`;
}

function declineFormPage(token: string, lead: Lead): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Can't make that time?</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
           max-width: 480px; margin: 80px auto; padding: 0 20px; color: #111; }
    h1 { font-size: 1.3rem; margin-bottom: 8px; }
    p  { color: #555; line-height: 1.6; margin-bottom: 20px; }
    label { display: block; font-weight: 600; margin-bottom: 6px; }
    textarea { width: 100%; padding: 10px; border: 1px solid #ccc; border-radius: 6px;
               font-size: 14px; height: 120px; resize: vertical; }
    button { margin-top: 12px; padding: 10px 22px; background: #1a56db; color: #fff;
             border: none; border-radius: 6px; cursor: pointer; font-size: 14px; font-weight: 600; }
  </style>
</head>
<body>
  <h1>Can't make that time?</h1>
  <p>You were requested for <strong>${lead.studentName}</strong> on
     <strong>${lead.assignedDay} ${lead.assignedStartTime}–${lead.assignedEndTime}</strong>.<br>
     Please let us know when you're available instead.</p>
  <form method="POST" action="/tutor-response">
    <input type="hidden" name="token" value="${token}">
    <label for="alts">Your available times:</label>
    <textarea id="alts" name="alternatives"
      placeholder="e.g. Monday 5pm–7pm, Wednesday after 6pm…" required></textarea>
    <button type="submit">Submit my availability</button>
  </form>
</body>
</html>`;
}

function assignConfirmPage(leadId: string, tutorName: string, tutorEmail: string,
                           day: string, start: string, end: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Confirm Assignment</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
           max-width: 480px; margin: 80px auto; padding: 0 20px; color: #111; }
    h1 { font-size: 1.3rem; margin-bottom: 16px; }
    .card { background: #f5f6fa; border-radius: 8px; padding: 16px 20px;
            margin-bottom: 24px; line-height: 1.8; }
    .row { display: flex; gap: 8px; }
    button { padding: 10px 22px; background: #1a56db; color: #fff;
             border: none; border-radius: 6px; cursor: pointer;
             font-size: 14px; font-weight: 600; margin-right: 10px; }
    a.cancel { color: #888; font-size: 14px; line-height: 40px; }
  </style>
</head>
<body>
  <h1>Confirm Assignment</h1>
  <div class="card">
    <strong>${tutorName}</strong><br>
    ${day}s &nbsp;${start}–${end}
  </div>
  <form method="POST" action="/api/leads/${leadId}/assign">
    <input type="hidden" name="tutorName"  value="${tutorName}">
    <input type="hidden" name="tutorEmail" value="${tutorEmail}">
    <input type="hidden" name="day"        value="${day}">
    <input type="hidden" name="startTime"  value="${start}">
    <input type="hidden" name="endTime"    value="${end}">
    <div class="row">
      <button type="submit">Confirm &amp; email tutor</button>
      <a class="cancel" href="/">Cancel</a>
    </div>
  </form>
</body>
</html>`;
}

function leadToSubmission(lead: Lead): StudentSubmission {
  return {
    studentName:     lead.studentName,
    studentEmail:    lead.studentEmail,
    phone:           lead.phone,
    yearLevel:       lead.yearLevel,
    subjects:        lead.subjects,
    mode:            lead.mode as 'Online' | 'In-Person',
    sessionsPerWeek: lead.sessionsPerWeek,
    availabilityRaw: lead.availabilityRaw,
    referral:        lead.referral,
    message:         '',
    requestedSlots:  [],
  };
}

// ── API: tutors + bookings ─────────────────────────────────────────────────

app.get('/api/tutors', (_req: Request, res: Response) => {
  const tutors = fetchTutors();
  const bookings = getAllBookings();
  res.json(tutors.map(t => ({
    ...t,
    bookings: bookings.filter(b => b.tutorName === t.name),
  })));
});

// ── API: leads ─────────────────────────────────────────────────────────────

app.get('/api/leads', (_req: Request, res: Response) => {
  res.json(getAllLeads());
});

app.patch('/api/leads/:id', (req: Request, res: Response) => {
  const updated = updateLead(req.params.id, req.body);
  if (!updated) { res.status(404).json({ error: 'Lead not found' }); return; }
  res.json(updated);
});

// ── API: bookings (manual calendar edits) ─────────────────────────────────

app.post('/api/bookings', (req: Request, res: Response) => {
  const { tutorName, studentName, subject, day, startTime, endTime } = req.body;
  if (!tutorName || !studentName || !day || !startTime || !endTime) {
    res.status(400).json({ error: 'Missing required fields' });
    return;
  }
  const slot = { day, startTime, endTime };
  if (!isTutorFree(tutorName, slot)) {
    res.status(409).json({ error: 'Tutor is already booked at that time' });
    return;
  }
  const booking = addBooking({ tutorName, studentName, subject: subject || 'Tutoring', day, startTime, endTime });
  res.json(booking);
});

app.patch('/api/bookings/:id', (req: Request, res: Response) => {
  const { tutorName, day, startTime, endTime, studentName, subject } = req.body;
  // If time slot is changing, verify it's still free
  if (day && startTime && endTime && tutorName) {
    const slot = { day, startTime, endTime };
    const bookings = getAllBookings().filter(b => b.id !== req.params.id);
    const conflict = bookings.some(
      b => b.tutorName === tutorName && b.day === day &&
           Number(b.startTime.replace(':','')) < Number(endTime.replace(':','')) &&
           Number(b.endTime.replace(':',''))   > Number(startTime.replace(':',''))
    );
    if (conflict) {
      res.status(409).json({ error: 'Tutor is already booked at that time' });
      return;
    }
  }
  const updated = updateBooking(req.params.id, req.body);
  if (!updated) { res.status(404).json({ error: 'Booking not found' }); return; }
  res.json(updated);
});

app.delete('/api/bookings/:id', (req: Request, res: Response) => {
  const ok = deleteBooking(req.params.id);
  if (!ok) { res.status(404).json({ error: 'Booking not found' }); return; }
  res.json({ ok: true });
});

// ── Admin: quick-assign confirmation page (from email link) ────────────────

app.get('/assign', (req: Request, res: Response) => {
  const { leadId, tutorName, tutorEmail, day, start, end } = req.query as Record<string, string>;
  if (!leadId || !tutorName || !day || !start || !end) {
    res.status(400).send(simplePage('Invalid link', 'This assignment link is incomplete.'));
    return;
  }
  res.send(assignConfirmPage(leadId, tutorName, tutorEmail ?? '', day, start, end));
});

// ── Admin: assign tutor (from dashboard modal OR confirm page POST) ─────────

app.post('/api/leads/:id/assign', async (req: Request, res: Response) => {
  const { tutorName, tutorEmail, day, startTime, endTime } = req.body as Record<string, string>;
  const lead = getAllLeads().find(l => l.id === req.params.id);

  if (!lead) {
    if (req.accepts('html')) {
      res.status(404).send(simplePage('Not found', 'Lead not found.'));
    } else {
      res.status(404).json({ error: 'Lead not found' });
    }
    return;
  }

  const slot = { day, startTime, endTime };

  if (!isTutorFree(tutorName, slot)) {
    if (req.accepts('html')) {
      res.status(409).send(simplePage('Slot taken',
        `${tutorName} is already booked at ${day} ${startTime}–${endTime}.\n\n` +
        `Please go back to the dashboard and pick another candidate.`));
    } else {
      res.status(409).json({ error: 'Tutor is no longer free at that time' });
    }
    return;
  }

  const token = crypto.randomBytes(16).toString('hex');
  const updated = updateLead(lead.id, {
    status:             'pending_tutor',
    assignedTutor:      tutorName,
    assignedTutorEmail: tutorEmail,
    assignedDay:        day,
    assignedStartTime:  startTime,
    assignedEndTime:    endTime,
    tutorToken:         token,
  });

  const tutorEmailsEnabled = process.env.TUTOR_EMAILS_ENABLED === 'true';

  if (tutorEmailsEnabled) {
    try {
      await sendTutorRequestEmail(
        tutorEmail || 'placeholder@band6.com',
        tutorName,
        leadToSubmission(lead),
        slot,
        token,
        baseUrl(),
      );
      console.log(`[B6] Tutor request sent to ${tutorName} for ${lead.studentName}`);
    } catch (err) {
      console.error('[B6] Failed to email tutor:', err);
    }
  } else {
    console.log(`[B6] Tutor emails paused — assigned ${tutorName} for ${lead.studentName} without emailing tutor`);
  }

  if (req.accepts('html')) {
    const msg = tutorEmailsEnabled
      ? `${tutorName} has been emailed and asked to confirm the session with ${lead.studentName}.\n\nYou'll be notified once they respond.`
      : `${tutorName} has been assigned to ${lead.studentName}.\n\nTutor emails are currently paused — you'll need to contact the tutor manually.`;
    res.send(simplePage(tutorEmailsEnabled ? 'Tutor emailed' : 'Tutor assigned', msg));
  } else {
    res.json(updated);
  }
});

// ── Tutor: response page ───────────────────────────────────────────────────

app.get('/tutor-response', async (req: Request, res: Response) => {
  const { token, response } = req.query as { token: string; response: string };
  const lead = getLeadByToken(token);

  if (!lead) {
    res.status(404).send(simplePage('Invalid link', 'This link is invalid or has already been used.'));
    return;
  }

  if (response === 'yes') {
    const slot = {
      day:       lead.assignedDay!,
      startTime: lead.assignedStartTime!,
      endTime:   lead.assignedEndTime!,
    };

    if (!isTutorFree(lead.assignedTutor!, slot)) {
      res.send(simplePage('Slot already taken',
        `That slot has already been filled. Please contact the admin.`));
      return;
    }

    const tutor = fetchTutors().find(t => t.name === lead.assignedTutor);
    if (!tutor) {
      res.status(500).send(simplePage('Error', 'Tutor not found in database.'));
      return;
    }

    const matchResult: MatchResult = { tutor, slot };
    recordBooking(matchResult, lead.studentName, lead.subjects[0] ?? 'Tutoring');

    updateLead(lead.id, {
      status:           'matched',
      tutorToken:       undefined,
      matchedTutor:     lead.assignedTutor,
      matchedDay:       lead.assignedDay,
      matchedStartTime: lead.assignedStartTime,
      matchedEndTime:   lead.assignedEndTime,
    });

    try {
      await sendStudentConfirmedEmail(leadToSubmission(lead), lead.assignedTutor!, slot);
      console.log(`[B6] Confirmed: ${lead.studentName} → ${lead.assignedTutor}`);
    } catch (err) {
      console.error('[B6] Failed to email student:', err);
    }

    res.send(simplePage('All confirmed!',
      `Thanks ${lead.assignedTutor}! You're matched with ${lead.studentName}.\n\n` +
      `Session: ${slot.day}s ${slot.startTime}–${slot.endTime} (weekly)\n\n` +
      `The student has been notified.`));

  } else if (response === 'no') {
    res.send(declineFormPage(token, lead));

  } else {
    res.status(400).send(simplePage('Invalid link', 'Unknown response type.'));
  }
});

// ── Tutor: decline form submission ────────────────────────────────────────

app.post('/tutor-response', async (req: Request, res: Response) => {
  const { token, alternatives } = req.body as { token: string; alternatives: string };
  const lead = getLeadByToken(token);

  if (!lead) {
    res.status(404).send(simplePage('Invalid link', 'This link is invalid or has already been used.'));
    return;
  }

  const slot = {
    day:       lead.assignedDay!,
    startTime: lead.assignedStartTime!,
    endTime:   lead.assignedEndTime!,
  };

  try {
    await sendStudentAlternativesEmail(leadToSubmission(lead), lead.assignedTutor!, alternatives);
    await sendAdminTutorDeclinedEmail(
      leadToSubmission(lead), lead.assignedTutor!, slot, alternatives, baseUrl(),
    );
    console.log(`[B6] ${lead.assignedTutor} declined for ${lead.studentName} — student + admin notified`);
  } catch (err) {
    console.error('[B6] Failed to send decline emails:', err);
  }

  // Reset to pending so admin can re-assign
  updateLead(lead.id, {
    status:             'pending',
    tutorToken:         undefined,
    assignedTutor:      undefined,
    assignedTutorEmail: undefined,
    assignedDay:        undefined,
    assignedStartTime:  undefined,
    assignedEndTime:    undefined,
  });

  res.send(simplePage('Thank you',
    `Thanks for letting us know. The admin has been notified of your available times:\n\n` +
    `${alternatives}\n\nWe'll be in touch.`));
});

// ── Webhook ────────────────────────────────────────────────────────────────

app.post('/webhook', (req: Request, res: Response) => {
  const expectedSecret = process.env.WEBHOOK_SECRET;
  if (expectedSecret && req.body.webhookToken !== expectedSecret) {
    res.status(401).json({ error: 'Unauthorised' });
    return;
  }

  res.status(200).json({ ok: true });
  void processSubmission(req.body as Record<string, unknown>);
});

async function processSubmission(body: Record<string, unknown>): Promise<void> {
  try {
    const submission = parseSubmission(body);

    if (!submission.studentName || !submission.studentEmail) {
      console.error('[B6] Submission missing name or email — skipping');
      return;
    }

    console.log(`[B6] Processing submission from ${submission.studentName}`);

    const lead = createLead(submission);

    if (submission.requestedSlots.length === 0) {
      console.warn(`[B6] Could not parse availability: "${submission.availabilityRaw}"`);
      updateLead(lead.id, { status: 'no_match' });
      await sendNoMatchEmail(submission);
      return;
    }

    const tutors = fetchTutors();
    const rawCandidates = findCandidates(submission, tutors);

    if (rawCandidates.length === 0) {
      console.log(`[B6] No tutors matched for ${submission.studentName}`);
      updateLead(lead.id, { status: 'no_match' });
      await sendNoMatchEmail(submission);
      return;
    }

    // Filter to only free tutors and build LeadCandidate list
    const candidates = rawCandidates
      .filter(c => isTutorFree(c.tutor.name, c.slot))
      .map(c => ({
        tutorName:  c.tutor.name,
        tutorEmail: c.tutor.email,
        day:        c.slot.day,
        startTime:  c.slot.startTime,
        endTime:    c.slot.endTime,
      }));

    if (candidates.length === 0) {
      console.log(`[B6] All matching tutors already booked for ${submission.studentName}`);
      updateLead(lead.id, { status: 'no_match' });
      await sendNoMatchEmail(submission);
      return;
    }

    updateLead(lead.id, { candidates });
    await sendCandidatesEmail(submission, candidates, lead.id, baseUrl());
    console.log(`[B6] ${candidates.length} candidate(s) found for ${submission.studentName} — admin notified with selection list`);

  } catch (err) {
    console.error('[B6] Error processing webhook:', err);
  }
}

// ── Start ──────────────────────────────────────────────────────────────────

app.listen(port, () => {
  console.log(`[B6] Automation server listening on port ${port}`);
  console.log(`[B6] Dashboard → ${baseUrl()}`);
  console.log(`[B6] POST ${baseUrl()}/webhook`);
});
