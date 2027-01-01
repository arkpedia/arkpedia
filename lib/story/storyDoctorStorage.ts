import { doctorName } from './storyDoctor';

// Deliberately outside readerSettings, Story exports and cloud sync.
// A denied or full local store still allows changes in this tab.
export const DOCTOR_NAME_KEY = 'arkpedia.reader-doctor.local.v1';
const changed = 'arkpediaReaderDoctorChanged';
let transient:string | undefined;

export function readDoctorName() {
  if (transient !== undefined) return transient;
  try { return doctorName(window.localStorage.getItem(DOCTOR_NAME_KEY)) ?? ''; }
  catch { return ''; }
}

export function saveDoctorName(input:string) {
  const name = doctorName(input);
  if (name === null || typeof window === 'undefined') return;
  try {
    if (name) window.localStorage.setItem(DOCTOR_NAME_KEY, name);
    else window.localStorage.removeItem(DOCTOR_NAME_KEY);
    transient = undefined;
  } catch { transient = name; }
  window.dispatchEvent(new Event(changed));
}

export function subscribeDoctorName(update:() => void) {
  const storage = (event:StorageEvent) => {
    if (event.key !== null && event.key !== DOCTOR_NAME_KEY) return;
    transient = undefined;
    update();
  };
  window.addEventListener('storage', storage);
  window.addEventListener(changed, update);
  return () => {
    window.removeEventListener('storage', storage);
    window.removeEventListener(changed, update);
  };
}
