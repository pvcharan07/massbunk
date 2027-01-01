import { SectionId, SectionTimetable, SubjectInfo, TimetablePeriod, Weekday } from '../types';

export const PERIOD_SLOTS: Array<{ periodNumber: number; startTime: string; endTime: string }> = [
  { periodNumber: 1, startTime: '09:10 AM', endTime: '10:00 AM' },
  { periodNumber: 2, startTime: '10:00 AM', endTime: '10:50 AM' },
  { periodNumber: 3, startTime: '10:50 AM', endTime: '11:40 AM' },
  { periodNumber: 4, startTime: '11:40 AM', endTime: '12:30 PM' },
  { periodNumber: 5, startTime: '01:20 PM', endTime: '02:10 PM' },
  { periodNumber: 6, startTime: '02:10 PM', endTime: '03:00 PM' },
  { periodNumber: 7, startTime: '03:00 PM', endTime: '03:50 PM' },
];

export const LUNCH_BREAK = {
  startTime: '12:30 PM',
  endTime: '01:20 PM',
  label: 'Lunch Break',
};

export const SUBJECT_CATALOG: Record<string, { code: string; name: string; isLab?: boolean; isNonCreditActivity?: boolean }> = {
  BDA: { code: '23HPC3010', name: 'Big Data Analytics' },
  DL: { code: '23HPC3011', name: 'Deep Learning' },
  NLP: { code: '23A31501', name: 'Natural Language Processing' },
  PA: { code: '23HPE302c', name: 'Predictive Analytics' },
  IQC: { code: '23HPE333a', name: 'Introduction to Quantum Computing' },
  RES: { code: '23HOE0202', name: 'Renewable Energy Sources' },
  'DL LAB-4A': { code: '23HPE0313', name: 'Deep Learning Lab (Batch 4A)', isLab: true },
  'BDA LAB-2B': { code: '23HPE0314', name: 'Big Data Analytics & Data Visualization Lab (Batch 2B)', isLab: true },
  'SOFT SKILLS LAB- ECE -E-CLASS': { code: '23HSCIE01-LAB', name: 'Soft Skills Lab (ECE E-Class)', isLab: true },
  'SS LAB': { code: '23HSCIE01-LAB', name: 'Soft Skills Lab', isLab: true },
  IPR: { code: '23HAC9902', name: 'Technical Paper Writing & IPR' },
  LIB: { code: 'LIB', name: 'Library', isNonCreditActivity: true },
  SPORTS: { code: 'SPORTS', name: 'Sports', isNonCreditActivity: true },
};

function makePeriod(
  day: Exclude<Weekday, 'SUN'>,
  periodNumber: number,
  abbr: string,
  labGroupId?: string
): TimetablePeriod {
  const slot = PERIOD_SLOTS.find((s) => s.periodNumber === periodNumber)!;
  const meta = SUBJECT_CATALOG[abbr] ?? {
    code: abbr,
    name: abbr,
    isLab: abbr.toUpperCase().includes('LAB'),
  };
  return {
    id: `${day}-P${periodNumber}`,
    periodNumber,
    startTime: slot.startTime,
    endTime: slot.endTime,
    abbr,
    subjectName: meta.name,
    subjectCode: meta.code,
    isLabBlock: Boolean(meta.isLab || labGroupId),
    labGroupId,
  };
}

function buildDay(
  day: Exclude<Weekday, 'SUN'>,
  entries: Array<{ abbr: string; labGroupId?: string }>
): TimetablePeriod[] {
  return entries.map((entry, idx) =>
    makePeriod(day, idx + 1, entry.abbr, entry.labGroupId)
  );
}

const SECTION_B_SUBJECTS: SubjectInfo[] = [
  { code: '23HPC3010', abbr: 'BDA', name: 'Big Data Analytics', faculty: 'Ms. K. Saisree', facultyMobile: '9866954405' },
  { code: '23HPC3011', abbr: 'DL', name: 'Deep Learning', faculty: 'Dr. M. Venkata Ramana', facultyMobile: '9885784541' },
  { code: '23A31501', abbr: 'NLP', name: 'Natural Language Processing', faculty: 'Mrs. P. Parimala Kumari', facultyMobile: '9490245948' },
  { code: '23HPE302c', abbr: 'PA', name: 'Predictive Analytics', faculty: 'Mrs. K. Sowmya', facultyMobile: '9059277973' },
  { code: '23HPE333a', abbr: 'IQC', name: 'Introduction to Quantum Computing', faculty: 'Ms. S. Ayesha Begum', facultyMobile: '6281580516' },
  { code: '23HOE0202', abbr: 'RES', name: 'Renewable Energy Sources', faculty: 'Mr. V. Amarnath Reddy', facultyMobile: '7989184381' },
  { code: '23HPE0313', abbr: 'DL LAB-4A', name: 'Deep Learning Lab', faculty: 'Dr. M. Venkata Ramana & Mrs. P. Parimala Kumari', facultyMobile: '9885784541', isLab: true },
  { code: '23HPE0314', abbr: 'BDA LAB-2B', name: 'Big Data Analytics & Data Visualization Lab', faculty: 'Ms. K. Saisree & Mr. K. Chandra Sekhar Reddy', facultyMobile: '9866954405', isLab: true },
  { code: '23HSCIE01-LAB', abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', name: 'Soft Skills Lab', faculty: 'Mrs. G. Sarika & Mrs. S. Sabitha', facultyMobile: '8919072769', isLab: true },
  { code: '23HAC9902', abbr: 'IPR', name: 'Technical Paper Writing & IPR', faculty: 'Dr. K. Kasimpeera', facultyMobile: '9966367517' },
  { code: 'LIB', abbr: 'LIB', name: 'Library', faculty: 'Department Library', isNonCreditActivity: true },
  { code: 'SPORTS', abbr: 'SPORTS', name: 'Sports', faculty: 'Physical Education', isNonCreditActivity: true },
];

const SECTION_C_SUBJECTS: SubjectInfo[] = [
  { code: '23HPC3010', abbr: 'BDA', name: 'Big Data Analytics', faculty: 'Mr. B. Krishna Vamsi', facultyMobile: '7013764236' },
  { code: '23HPC3011', abbr: 'DL', name: 'Deep Learning', faculty: 'Dr. M. Venkata Ramana', facultyMobile: '9885784541' },
  { code: '23A31501', abbr: 'NLP', name: 'Natural Language Processing', faculty: 'Ms. P. Prashanthi', facultyMobile: '9346059016' },
  { code: '23HPE302c', abbr: 'PA', name: 'Predictive Analytics', faculty: 'Mr. K. Chandra Sekhar Reddy', facultyMobile: '7093522916' },
  { code: '23HPE333a', abbr: 'IQC', name: 'Introduction to Quantum Computing', faculty: 'Ms. S. Ayesha Begum', facultyMobile: '6281580516' },
  { code: '23HOE0202', abbr: 'RES', name: 'Renewable Energy Sources', faculty: 'Mrs. S. Renuka', facultyMobile: '9640946004' },
  { code: '23HPE0313', abbr: 'DL LAB-4A', name: 'Deep Learning Lab', faculty: 'Dr. M. Venkata Ramana & Mrs. P. Parimala Kumari', facultyMobile: '9885784541', isLab: true },
  { code: '23HPE0314', abbr: 'BDA LAB-2B', name: 'Big Data Analytics & Data Visualization Lab', faculty: 'Mr. B. Krishna Vamsi & Ms. P. Prashanthi', facultyMobile: '7013764236', isLab: true },
  { code: '23HSCIE01-LAB', abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', name: 'Soft Skills Lab', faculty: 'Dr. S. Mohana & Mrs. S. Sabitha', facultyMobile: '6301760703', isLab: true },
  { code: '23HAC9902', abbr: 'IPR', name: 'Technical Paper Writing & IPR', faculty: 'Mrs. P. M. Swetha', facultyMobile: '9666125853' },
  { code: 'LIB', abbr: 'LIB', name: 'Library', faculty: 'Department Library', isNonCreditActivity: true },
  { code: 'SPORTS', abbr: 'SPORTS', name: 'Sports', faculty: 'Physical Education', isNonCreditActivity: true },
];

export const OFFICIAL_TIMETABLE_B: SectionTimetable = {
  section: 'B',
  branchLabel: 'AI&DS-B (III B.Tech II-Semester)',
  roomNo: '306',
  academicYear: '2025-2026',
  regulation: 'HM23',
  batch: '2024-28',
  effectiveFrom: '30-11-2026',
  subjects: SECTION_B_SUBJECTS,
  days: {
    MON: buildDay('MON', [
      { abbr: 'RES' },
      { abbr: 'DL' },
      { abbr: 'NLP' },
      { abbr: 'LIB' },
      { abbr: 'PA' },
      { abbr: 'IQC' },
      { abbr: 'NLP' },
    ]),
    TUE: buildDay('TUE', [
      { abbr: 'PA' },
      { abbr: 'IQC' },
      { abbr: 'RES' },
      { abbr: 'BDA' },
      { abbr: 'DL' },
      { abbr: 'NLP' },
      { abbr: 'SPORTS' },
    ]),
    WED: buildDay('WED', [
      { abbr: 'IQC' },
      { abbr: 'DL LAB-4A', labGroupId: 'B-WED-DL-LAB' },
      { abbr: 'DL LAB-4A', labGroupId: 'B-WED-DL-LAB' },
      { abbr: 'DL LAB-4A', labGroupId: 'B-WED-DL-LAB' },
      { abbr: 'NLP' },
      { abbr: 'RES' },
      { abbr: 'NLP' },
    ]),
    THU: buildDay('THU', [
      { abbr: 'IQC' },
      { abbr: 'BDA LAB-2B', labGroupId: 'B-THU-BDA-LAB' },
      { abbr: 'BDA LAB-2B', labGroupId: 'B-THU-BDA-LAB' },
      { abbr: 'BDA LAB-2B', labGroupId: 'B-THU-BDA-LAB' },
      { abbr: 'RES' },
      { abbr: 'PA' },
      { abbr: 'DL' },
    ]),
    FRI: buildDay('FRI', [
      { abbr: 'DL' },
      { abbr: 'RES' },
      { abbr: 'BDA' },
      { abbr: 'DL' },
      { abbr: 'BDA' },
      { abbr: 'IQC' },
      { abbr: 'PA' },
    ]),
    SAT: buildDay('SAT', [
      { abbr: 'IPR' },
      { abbr: 'BDA' },
      { abbr: 'PA' },
      { abbr: 'BDA' },
      { abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', labGroupId: 'B-SAT-SS-LAB' },
      { abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', labGroupId: 'B-SAT-SS-LAB' },
      { abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', labGroupId: 'B-SAT-SS-LAB' },
    ]),
  },
};

export const OFFICIAL_TIMETABLE_C: SectionTimetable = {
  section: 'C',
  branchLabel: 'AI&DS-C (III B.Tech II-Semester)',
  roomNo: '334',
  academicYear: '2026-2027',
  regulation: 'HM23',
  batch: '2024-28',
  effectiveFrom: '30-11-2026',
  subjects: SECTION_C_SUBJECTS,
  days: {
    MON: buildDay('MON', [
      { abbr: 'IQC' },
      { abbr: 'PA' },
      { abbr: 'RES' },
      { abbr: 'DL' },
      { abbr: 'NLP' },
      { abbr: 'PA' },
      { abbr: 'RES' },
    ]),
    TUE: buildDay('TUE', [
      { abbr: 'NLP' },
      { abbr: 'DL' },
      { abbr: 'RES' },
      { abbr: 'IQC' },
      { abbr: 'PA' },
      { abbr: 'BDA' },
      { abbr: 'SPORTS' },
    ]),
    WED: buildDay('WED', [
      { abbr: 'PA' },
      { abbr: 'BDA LAB-2B', labGroupId: 'C-WED-BDA-LAB' },
      { abbr: 'BDA LAB-2B', labGroupId: 'C-WED-BDA-LAB' },
      { abbr: 'BDA LAB-2B', labGroupId: 'C-WED-BDA-LAB' },
      { abbr: 'IQC' },
      { abbr: 'NLP' },
      { abbr: 'DL' },
    ]),
    THU: buildDay('THU', [
      { abbr: 'DL' },
      { abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', labGroupId: 'C-THU-SS-LAB' },
      { abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', labGroupId: 'C-THU-SS-LAB' },
      { abbr: 'SOFT SKILLS LAB- ECE -E-CLASS', labGroupId: 'C-THU-SS-LAB' },
      { abbr: 'NLP' },
      { abbr: 'BDA' },
      { abbr: 'IPR' },
    ]),
    FRI: buildDay('FRI', [
      { abbr: 'IQC' },
      { abbr: 'BDA' },
      { abbr: 'RES' },
      { abbr: 'BDA' },
      { abbr: 'DL LAB-4A', labGroupId: 'C-FRI-DL-LAB' },
      { abbr: 'DL LAB-4A', labGroupId: 'C-FRI-DL-LAB' },
      { abbr: 'DL LAB-4A', labGroupId: 'C-FRI-DL-LAB' },
    ]),
    SAT: buildDay('SAT', [
      { abbr: 'BDA' },
      { abbr: 'NLP' },
      { abbr: 'IQC' },
      { abbr: 'LIB' },
      { abbr: 'RES' },
      { abbr: 'DL' },
      { abbr: 'PA' },
    ]),
  },
};

export function getOfficialTimetable(section: SectionId): SectionTimetable {
  const src = section === 'B' ? OFFICIAL_TIMETABLE_B : OFFICIAL_TIMETABLE_C;
  return JSON.parse(JSON.stringify(src)) as SectionTimetable;
}
