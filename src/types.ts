export interface RequestedSlot {
  day: string;       // Full name: "Monday", "Tuesday", etc.
  startTime: string; // 24h: "14:00"
  endTime: string;   // 24h: "17:00"
}

export interface AvailabilityWindow {
  day: string;
  startTime: string;
  endTime: string;
}

export interface Tutor {
  name: string;
  email: string;
  subjects: string[];
  mode: 'Online' | 'In-Person' | 'Both';
  availability: AvailabilityWindow[];
  atar?: number;
  degree?: string;
  stateRanks?: string[];
}

export interface StudentSubmission {
  studentName: string;
  studentEmail: string;
  phone: string;
  yearLevel: string;
  subjects: string[];
  mode: 'Online' | 'In-Person';
  sessionsPerWeek: string;
  availabilityRaw: string;     // Original free-text from form
  requestedSlots: RequestedSlot[]; // Parsed by Claude
  referral: string;
  message: string;
}

export interface MatchResult {
  tutor: Tutor;
  slot: RequestedSlot;
}
