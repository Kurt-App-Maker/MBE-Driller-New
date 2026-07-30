// IndexedDB wrapper for attempts + sessions. Promise-based, no dependencies.

const DB_NAME = "mbe-drill";
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("attempts")) {
        const attempts = db.createObjectStore("attempts", { keyPath: "id" });
        attempts.createIndex("subject", "subject");
        attempts.createIndex("subtopic", "subtopic");
        attempts.createIndex("sessionId", "sessionId");
        attempts.createIndex("timestamp", "timestamp");
      }
      if (!db.objectStoreNames.contains("sessions")) {
        db.createObjectStore("sessions", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeName, mode) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(storeName, mode);
        const store = t.objectStore(storeName);
        resolve({ t, store });
        t.onerror = () => reject(t.error);
      })
  );
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function genId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function addAttempt(attempt) {
  const { store } = await tx("attempts", "readwrite");
  await reqToPromise(store.put(attempt));
  return attempt;
}

export async function getAllAttempts() {
  const { store } = await tx("attempts", "readonly");
  return reqToPromise(store.getAll());
}

export async function addSession(session) {
  const { store } = await tx("sessions", "readwrite");
  await reqToPromise(store.put(session));
  return session;
}

export async function updateSession(session) {
  return addSession(session);
}

export async function getSession(id) {
  const { store } = await tx("sessions", "readonly");
  return reqToPromise(store.get(id));
}

export async function getAllSessions() {
  const { store } = await tx("sessions", "readonly");
  return reqToPromise(store.getAll());
}

export async function exportAll() {
  const [attempts, sessions] = await Promise.all([getAllAttempts(), getAllSessions()]);
  return {
    exportedAt: new Date().toISOString(),
    version: DB_VERSION,
    attempts,
    sessions,
  };
}

export async function importAll(data) {
  if (!data || !Array.isArray(data.attempts) || !Array.isArray(data.sessions)) {
    throw new Error("Invalid backup file");
  }
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const t = db.transaction(["attempts", "sessions"], "readwrite");
    const attemptsStore = t.objectStore("attempts");
    const sessionsStore = t.objectStore("sessions");
    attemptsStore.clear();
    sessionsStore.clear();
    for (const a of data.attempts) attemptsStore.put(a);
    for (const s of data.sessions) sessionsStore.put(s);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}
