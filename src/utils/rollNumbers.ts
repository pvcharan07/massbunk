import { SectionId } from '../types';

/**
 * Generates all valid roll numbers according to the exact specification:
 * - 24HM1A3001 through 24HM1A30G7:
 *   01-99, then A0-A9, B0-B9, C0-C9, D0-D9, E0-E9, F0-F9, G0-G7
 * - 25HM1A3001 through 25HM1A3011
 */
export function generateAllowedRollNumbers(): string[] {
  const list: string[] = [];

  // 24HM1A3001 .. 24HM1A3099
  for (let i = 1; i <= 99; i++) {
    list.push(`24HM1A30${String(i).padStart(2, '0')}`);
  }

  // A0..A9 through F0..F9
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (const letter of letters) {
    for (let d = 0; d <= 9; d++) {
      list.push(`24HM1A30${letter}${d}`);
    }
  }

  // G0..G7
  for (let d = 0; d <= 7; d++) {
    list.push(`24HM1A30G${d}`);
  }

  // 25HM1A3001 .. 25HM1A3011
  for (let i = 1; i <= 11; i++) {
    list.push(`25HM1A30${String(i).padStart(2, '0')}`);
  }

  return list;
}

export const ALLOWED_ROLL_NUMBERS = generateAllowedRollNumbers();
const ALLOWED_SET = new Set(ALLOWED_ROLL_NUMBERS);

export function normalizeRollNumber(input: string): string {
  return input.trim().toUpperCase();
}

export function isValidAllowedRollNumber(roll: string): boolean {
  return ALLOWED_SET.has(normalizeRollNumber(roll));
}

/**
 * Validates that an email is a valid email address and paired with an allowed roll number.
 * Demo-only: allows any valid personal email (e.g. Gmail, Outlook) tied to an allowed student roll number.
 */
export function validateStudentEmail(
  email: string,
  rollNumber: string
): { valid: boolean; normalizedEmail: string; reason?: string } {
  const normalizedRoll = normalizeRollNumber(rollNumber);
  const normalizedEmail = email.trim().toLowerCase();

  if (!isValidAllowedRollNumber(normalizedRoll)) {
    return {
      valid: false,
      normalizedEmail,
      reason: 'Enter an allowed roll number (24HM1A3001–24HM1A30G7 or 25HM1A3001–25HM1A3011) first.',
    };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return {
      valid: false,
      normalizedEmail,
      reason: 'Please enter a valid personal email address (e.g. name@gmail.com).',
    };
  }

  return { valid: true, normalizedEmail };
}

export function defaultEmailForRoll(rollNumber: string): string {
  return `${normalizeRollNumber(rollNumber).toLowerCase()}@aitskadapa.ac.in`;
}

/**
 * Suggests a default section based on roll number index (user can still select B or C during setup).
 */
export function suggestSectionForRoll(rollNumber: string): SectionId {
  const norm = normalizeRollNumber(rollNumber);
  const idx = ALLOWED_ROLL_NUMBERS.indexOf(norm);
  if (idx === -1) return 'B';
  // First ~89 in B, rest in C as a sensible default suggestion; user explicitly chooses B or C on signup.
  return idx < 89 ? 'B' : 'C';
}
