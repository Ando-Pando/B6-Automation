import * as fs from 'fs';
import * as path from 'path';
import { StudentSubmission } from './types';

const LEADS_PATH = path.join(__dirname, '..', 'data', 'leads.json');

export type LeadStatus = 'pending' | 'pending_tutor' | 'matched' | 'no_match' | 'non_converted';

export interface LeadCandidate {
  tutorName: string;
  tutorEmail: string;
  day: string;
  startTime: string;
  endTime: string;
}

export interface Lead {
  id: string;
  submittedAt: string;
  studentName: string;
  studentEmail: string;
  phone: string;
  yearLevel: string;
  subjects: string[];
  mode: string;
  sessionsPerWeek: string;
  availabilityRaw: string;
  referral: string;
  status: LeadStatus;
  // Candidates found by matching
  candidates?: LeadCandidate[];
  // Assignment chosen by admin
  tutorToken?: string;
  assignedTutor?: string;
  assignedTutorEmail?: string;
  assignedDay?: string;
  assignedStartTime?: string;
  assignedEndTime?: string;
  // Final confirmed match
  matchedTutor?: string;
  matchedDay?: string;
  matchedStartTime?: string;
  matchedEndTime?: string;
}

function load(): Lead[] {
  if (!fs.existsSync(LEADS_PATH)) return [];
  return JSON.parse(fs.readFileSync(LEADS_PATH, 'utf-8')) as Lead[];
}

function save(leads: Lead[]): void {
  fs.mkdirSync(path.dirname(LEADS_PATH), { recursive: true });
  fs.writeFileSync(LEADS_PATH, JSON.stringify(leads, null, 2));
}

export function createLead(submission: StudentSubmission): Lead {
  const lead: Lead = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    submittedAt: new Date().toISOString(),
    studentName:     submission.studentName,
    studentEmail:    submission.studentEmail,
    phone:           submission.phone,
    yearLevel:       submission.yearLevel,
    subjects:        submission.subjects,
    mode:            submission.mode,
    sessionsPerWeek: submission.sessionsPerWeek,
    availabilityRaw: submission.availabilityRaw,
    referral:        submission.referral,
    status:          'pending',
  };
  const leads = load();
  leads.unshift(lead); // newest first
  save(leads);
  return lead;
}

export function updateLead(id: string, fields: Partial<Lead>): Lead | null {
  const leads = load();
  const idx = leads.findIndex(l => l.id === id);
  if (idx === -1) return null;
  leads[idx] = { ...leads[idx], ...fields };
  save(leads);
  return leads[idx];
}

export function getLeadByToken(token: string): Lead | null {
  return load().find(l => l.tutorToken === token) ?? null;
}

export function getAllLeads(): Lead[] {
  return load();
}
