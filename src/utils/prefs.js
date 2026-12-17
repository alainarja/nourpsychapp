// Device-only preferences (e.g. the chosen language), kept in AsyncStorage.
// Uses the same keys as the old offline store, so saved choices carry over.
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (name) => `@st/meta:${name}`;

export async function getPref(name) {
  try {
    const raw = await AsyncStorage.getItem(key(name));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function setPref(name, value) {
  if (value === null) await AsyncStorage.removeItem(key(name));
  else await AsyncStorage.setItem(key(name), JSON.stringify(value));
}

// The app used to keep every record on the device under `@st/<collection>`.
// Everything now lives on the server, so remove that old copy (it holds personal
// data) once after upgrading. Preferences (`@st/meta:*`) are kept.
export async function clearLegacyData() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const old = keys.filter((k) => k.startsWith('@st/') && !k.startsWith('@st/meta:'));
    if (old.length) await AsyncStorage.multiRemove(old);
    await AsyncStorage.removeItem('@st/meta:seedVersion');
  } catch {
    // Not critical; try again next launch.
  }
}
