// Percentages are whole numbers: 21 means 21%.
export function percentage(cents, percent) {
  return Math.floor((cents * percent) / 100);
}

export function format(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}€${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
