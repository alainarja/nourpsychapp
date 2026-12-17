// Small shared constants and session-time helpers (data itself comes from the API).
import { parseKey } from './date';

export const MOODS = [
  { value: 'good', label: 'Good', emoji: '😊', color: '#F6D58E' },
  { value: 'calm', label: 'Calm', emoji: '😌', color: '#BFD8C6' },
  { value: 'stressed', label: 'Stressed', emoji: '😣', color: '#F2B9A6' },
  { value: 'anxious', label: 'Anxious', emoji: '😟', color: '#C9C2E3' },
  { value: 'sad', label: 'Sad', emoji: '😢', color: '#B9CDE6' },
];

export const LANGUAGES = ['English', 'Arabic', 'French', 'Spanish'];
export const SESSION_LENGTHS = [25, 45];
export const DEFAULT_SESSION_LENGTH = 45;

// A session's start as a local Date ({ date: 'YYYY-MM-DD', time: 'HH:MM' }).
export const apptDateTime = (a) => {
  const d = parseKey(a.date);
  const [h, m] = a.time.split(':').map(Number);
  d.setHours(h, m);
  return d;
};

// Whether cancelling now is inside the professional's free-cancellation window.
export function isLateCancellation(appt, pro) {
  const hours = pro?.cancellationHours ?? 24;
  return apptDateTime(appt) - new Date() < hours * 3600 * 1000;
}
