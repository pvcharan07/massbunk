export function generateAllowedRollNumbers() {
  const list = [];
  for (let i = 1; i <= 99; i++) {
    list.push(`24HM1A30${String(i).padStart(2, '0')}`);
  }
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (const letter of letters) {
    for (let d = 0; d <= 9; d++) {
      list.push(`24HM1A30${letter}${d}`);
    }
  }
  for (let d = 0; d <= 7; d++) {
    list.push(`24HM1A30G${d}`);
  }
  for (let i = 1; i <= 11; i++) {
    list.push(`25HM1A30${String(i).padStart(2, '0')}`);
  }
  return list;
}

const ALLOWED_SET = new Set(generateAllowedRollNumbers());

export function normalizeRollNumber(input) {
  return String(input || '').trim().toUpperCase();
}

export function isValidAllowedRollNumber(roll) {
  return ALLOWED_SET.has(normalizeRollNumber(roll));
}

export function isValidEmail(email) {
  const norm = String(email || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm);
}
