// Waktu disimpan sebagai milidetik bulat; tidak memakai float detik untuk kunci feedback.
export function parseTimestamp(value) {
  const match = String(value).trim().match(/^(?:(\d{1,2}):([0-5]\d):(\d{2})|(\d{1,4}):(\d{2}))(?:\.(\d{1,3}))?$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || match[4] || 0);
  const seconds = Number(match[3] || match[5]);
  if (seconds > 59) return null;
  const result = (hours * 3600 + minutes * 60 + seconds) * 1000 + Number((match[6] || '').padEnd(3, '0'));
  return result <= 86400000 ? result : null;
}

export function formatTimestamp(value) {
  const ms = Math.max(0, Math.round(value));
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor(ms / 60000) % 60;
  const seconds = Math.floor(ms / 1000) % 60;
  const fraction = ms % 1000;
  const clock = `${hours ? `${hours}:` : ''}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return fraction ? `${clock}.${String(fraction).padStart(3, '0')}` : clock;
}
