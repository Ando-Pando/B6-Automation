import * as fs from 'fs';
import * as path from 'path';
import { Tutor } from './types';

const TUTORS_PATH = path.join(__dirname, '..', 'data', 'tutors.json');

export function fetchTutors(): Tutor[] {
  if (!fs.existsSync(TUTORS_PATH)) {
    throw new Error(`tutors.json not found at ${TUTORS_PATH} — create it from data/tutors.example.json`);
  }
  const raw = fs.readFileSync(TUTORS_PATH, 'utf-8');
  return JSON.parse(raw) as Tutor[];
}
