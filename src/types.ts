export type SectionId = 'B' | 'C';

export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export type AttendanceStatus = 'present' | 'absent' | 'pending';

export interface SubjectInfo {
  code: string;
  abbr: string;
  name: string;
  faculty: string;
  facultyMobile?: string;
  isLab?: boolean;
  isNonCreditActivity?: boolean;
}

export interface TimetablePeriod {
  id: string;
  periodNumber: number; // 1..7
  startTime: string; // e.g. "09:10 AM"
  endTime: string;   // e.g. "10:00 AM"
  abbr: string;      // Exact timetable label e.g. "BDA", "DL LAB-4A", "IPR"
  subjectName: string; // Expanded official subject name
  subjectCode: string;
  isLabBlock?: boolean;
  labGroupId?: string;
  needsReview?: boolean;
  reviewNote?: string;
}

export interface SectionTimetable {
  section: SectionId;
  branchLabel: string;
  roomNo: string;
  academicYear: string;
  regulation: string;
  batch: string;
  effectiveFrom: string; // W.e.f: 30-11-2026
  subjects: SubjectInfo[];
  days: Record<Exclude<Weekday, 'SUN'>, TimetablePeriod[]>;
  isCustomEdited?: boolean;
  lastUpdatedAt?: string;
}

export interface StudentProfile {
  rollNumber: string;
  email: string;
  name: string;
  passwordHash: string; // Demo-only local storage hash/obfuscation
  section: SectionId;
  targetPercentage: number; // Initial 75
  lastWorkingDay: string;   // ISO YYYY-MM-DD, initial "2026-11-11"
  messagingBlocked?: boolean;
  messagingBlockedAt?: string | null;
  createdAt: string;
}

export interface AttendanceRecord {
  status: Exclude<AttendanceStatus, 'pending'>;
  updatedAt: string;
  subjectCode: string;
  abbr: string;
  subjectName: string;
}

// Keyed by `${dateISO}::${periodId}` e.g. "2026-12-31::THU-P1"
export type StudentAttendanceMap = Record<string, AttendanceRecord>;

export interface FeedbackEntry {
  id: string;
  rollNumber: string;
  message: string;
  adminReply?: string | null;
  adminRepliedAt?: string | null;
  createdAt: string;
}

export interface AdminDirectMessage {
  id: string;
  rollNumber: string;
  feedbackId: string | null;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface StudentStore {
  profile: StudentProfile;
  attendance: StudentAttendanceMap;
  submissions: Record<string, string>; // dateISO -> submittedAt ISO
  feedback: FeedbackEntry[];
  adminMessages?: AdminDirectMessage[];
}
