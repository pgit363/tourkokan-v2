// Recent phrasebook cards, kept on this phone only (never sent anywhere).
import AsyncStorage from '@react-native-async-storage/async-storage';

export const HISTORY_KEY = 'phrasebook.history.v1';
export const DIALECT_KEY = 'phrasebook.dialect';
export const HISTORY_LIMIT = 15;

const read = async () => {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
};

const write = list => AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(list));

export const getHistory = read;

/** Add a card at the top; returns its id. Keeps the newest HISTORY_LIMIT. */
export const addToHistory = async entry => {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const list = await read();
  const next = [{...entry, id, at: new Date().toISOString(), confirmed: null}, ...list]
    .slice(0, HISTORY_LIMIT);
  await write(next);
  return id;
};

/** Record the other person's answer: true (हो), false (नाही). */
export const setConfirmed = async (id, confirmed) => {
  const list = await read();
  await write(list.map(e => (e.id === id ? {...e, confirmed} : e)));
};

export const clearHistory = () => AsyncStorage.removeItem(HISTORY_KEY);

export const getDialect = async () => {
  try {
    const d = await AsyncStorage.getItem(DIALECT_KEY);
    return d === 'mal' ? 'mal' : 'mr';
  } catch (e) {
    return 'mr';
  }
};

export const saveDialect = d => AsyncStorage.setItem(DIALECT_KEY, d === 'mal' ? 'mal' : 'mr');
