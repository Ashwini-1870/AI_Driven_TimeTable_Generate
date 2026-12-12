import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { ScheduledAssignment, SolverProblemInput } from '../engine/types.ts';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';

export interface TimetableHistoryEntry {
  id: string;
  title: string;
  notes: string;
  semesterId: string;
  semesterName: string;
  status: 'FEASIBLE';
  classCount: number;
  sessionCount: number;
  totalPeriods: number;
  elapsedMs: number;
  assignments: ScheduledAssignment[];
  problem: SolverProblemInput;
  createdAtMs: number;
  updatedAtMs: number;
  storageSource: 'cloud' | 'local';
}

export interface AdminProfileEntry {
  id: string;
  name: string;
  semesterName: string;
  problem: SolverProblemInput;
  createdAtMs: number;
  updatedAtMs: number;
  storageSource: 'cloud' | 'local';
}

const LOCAL_HISTORY_KEY = 'chronocsp_timetable_history_v1';
const LOCAL_PROFILES_KEY = 'chronocsp_admin_profiles_v1';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'item';
  const rand = Math.random().toString(36).slice(2, 8);
  const candidate = `${cleanPrefix}_${Date.now()}_${rand}`;
  return VALID_ID_REGEX.test(candidate) ? candidate.slice(0, 128) : `item_${Date.now()}`;
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function clampString(val: string, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function timestampToMs(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = clampString(user.displayName || user.email || 'Administrator', 120, 'Administrator');
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listTimetableHistoryCloud(uid: string): Promise<TimetableHistoryEntry[]> {
  const path = `users/${uid}/timetableHistory`;
  try {
    const q = query(collection(db, 'users', uid, 'timetableHistory'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items: TimetableHistoryEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? 'Saved Timetable'),
        notes: String(data.notes ?? ''),
        semesterId: String(data.semesterId ?? ''),
        semesterName: String(data.semesterName ?? ''),
        status: 'FEASIBLE',
        classCount: Number(data.classCount ?? 0),
        sessionCount: Number(data.sessionCount ?? 0),
        totalPeriods: Number(data.totalPeriods ?? 0),
        elapsedMs: Number(data.elapsedMs ?? 0),
        assignments: (data.assignments ?? []) as ScheduledAssignment[],
        problem: data.problem as SolverProblemInput,
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
        storageSource: 'cloud',
      };
    });
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTimetableHistoryCloud(
  user: User,
  payload: {
    id?: string;
    title: string;
    notes: string;
    semesterId: string;
    semesterName: string;
    elapsedMs: number;
    assignments: ScheduledAssignment[];
    problem: SolverProblemInput;
  },
): Promise<TimetableHistoryEntry> {
  await ensureUserProfile(user);
  const id = payload.id && VALID_ID_REGEX.test(payload.id) ? payload.id.slice(0, 128) : makeSafeId('tt');
  const path = `users/${user.uid}/timetableHistory/${id}`;
  const title = clampString(payload.title, 160, 'Saved Timetable');
  const notes = (payload.notes ?? '').trim().slice(0, 1000);
  const semesterId = clampString(payload.semesterId, 128, 'SEM');
  const semesterName = clampString(payload.semesterName, 160, semesterId);
  const classCount = Math.max(1, Math.min(100, Math.round(payload.problem.selectedClassIds.length)));
  const sessionCount = Math.max(1, Math.min(1000, Math.round(payload.assignments.length)));
  const totalPeriods = Math.max(
    1,
    Math.min(
      5000,
      Math.round(payload.assignments.reduce((sum, a) => sum + (a.duration || 1), 0)),
    ),
  );
  const elapsedMs = Math.max(0, Number(payload.elapsedMs.toFixed(2)));

  const cleanProblem = stripUndefined(payload.problem);
  const cleanAssignments = stripUndefined(payload.assignments);

  try {
    await setDoc(doc(db, 'users', user.uid, 'timetableHistory', id), {
      id,
      ownerId: user.uid,
      title,
      notes,
      semesterId,
      semesterName,
      status: 'FEASIBLE',
      classCount,
      sessionCount,
      totalPeriods,
      elapsedMs,
      assignments: cleanAssignments,
      problem: cleanProblem,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      title,
      notes,
      semesterId,
      semesterName,
      status: 'FEASIBLE',
      classCount,
      sessionCount,
      totalPeriods,
      elapsedMs,
      assignments: cleanAssignments,
      problem: cleanProblem,
      createdAtMs: now,
      updatedAtMs: now,
      storageSource: 'cloud',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTimetableHistoryMetaCloud(
  uid: string,
  id: string,
  updates: { title: string; notes: string },
): Promise<void> {
  const path = `users/${uid}/timetableHistory/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'timetableHistory', id), {
      title: clampString(updates.title, 160, 'Saved Timetable'),
      notes: (updates.notes ?? '').trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTimetableHistoryCloud(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/timetableHistory/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'timetableHistory', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listAdminProfilesCloud(uid: string): Promise<AdminProfileEntry[]> {
  const path = `users/${uid}/adminProfiles`;
  try {
    const q = query(collection(db, 'users', uid, 'adminProfiles'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items: AdminProfileEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? 'Custom Config'),
        semesterName: String(data.semesterName ?? ''),
        problem: data.problem as SolverProblemInput,
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
        storageSource: 'cloud',
      };
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAdminProfileCloud(
  user: User,
  payload: { id?: string; name: string; semesterName: string; problem: SolverProblemInput },
): Promise<AdminProfileEntry> {
  await ensureUserProfile(user);
  const id = payload.id && VALID_ID_REGEX.test(payload.id) ? payload.id.slice(0, 128) : makeSafeId('cfg');
  const path = `users/${user.uid}/adminProfiles/${id}`;
  const name = clampString(payload.name, 160, 'Custom Timetable Configuration');
  const semesterName = clampString(payload.semesterName, 120, 'Active Semester');
  const cleanProblem = stripUndefined(payload.problem);

  try {
    const ref = doc(db, 'users', user.uid, 'adminProfiles', id);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name,
        semesterName,
        problem: cleanProblem,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        ownerId: user.uid,
        name,
        semesterName,
        problem: cleanProblem,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const now = Date.now();
    return {
      id,
      name,
      semesterName,
      problem: cleanProblem,
      createdAtMs: now,
      updatedAtMs: now,
      storageSource: 'cloud',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAdminProfileCloud(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/adminProfiles/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'adminProfiles', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Local storage fallback for signed-out sessions
export function listTimetableHistoryLocal(): TimetableHistoryEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TimetableHistoryEntry[];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.createdAtMs - a.createdAtMs) : [];
  } catch {
    return [];
  }
}

export function saveTimetableHistoryLocal(
  payload: Omit<TimetableHistoryEntry, 'id' | 'status' | 'classCount' | 'sessionCount' | 'totalPeriods' | 'createdAtMs' | 'updatedAtMs' | 'storageSource'>,
): TimetableHistoryEntry {
  const now = Date.now();
  const entry: TimetableHistoryEntry = {
    id: makeSafeId('local_tt'),
    title: clampString(payload.title, 160, 'Saved Timetable'),
    notes: (payload.notes ?? '').trim().slice(0, 1000),
    semesterId: payload.semesterId,
    semesterName: payload.semesterName,
    status: 'FEASIBLE',
    classCount: payload.problem.selectedClassIds.length,
    sessionCount: payload.assignments.length,
    totalPeriods: payload.assignments.reduce((s, a) => s + a.duration, 0),
    elapsedMs: payload.elapsedMs,
    assignments: payload.assignments,
    problem: payload.problem,
    createdAtMs: now,
    updatedAtMs: now,
    storageSource: 'local',
  };
  const next = [entry, ...listTimetableHistoryLocal()].slice(0, 25);
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota overflow
  }
  return entry;
}

export function updateTimetableHistoryMetaLocal(
  id: string,
  updates: { title: string; notes: string },
): TimetableHistoryEntry[] {
  const next = listTimetableHistoryLocal().map((item) =>
    item.id === id
      ? {
          ...item,
          title: clampString(updates.title, 160, item.title),
          notes: (updates.notes ?? '').trim().slice(0, 1000),
          updatedAtMs: Date.now(),
        }
      : item,
  );
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteTimetableHistoryLocal(id: string): TimetableHistoryEntry[] {
  const next = listTimetableHistoryLocal().filter((item) => item.id !== id);
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function listAdminProfilesLocal(): AdminProfileEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AdminProfileEntry[];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.updatedAtMs - a.updatedAtMs) : [];
  } catch {
    return [];
  }
}

export function saveAdminProfileLocal(payload: {
  id?: string;
  name: string;
  semesterName: string;
  problem: SolverProblemInput;
}): AdminProfileEntry {
  const now = Date.now();
  const existing = listAdminProfilesLocal();
  const id = payload.id || makeSafeId('local_cfg');
  const prev = existing.find((p) => p.id === id);
  const entry: AdminProfileEntry = {
    id,
    name: clampString(payload.name, 160, 'Custom Config'),
    semesterName: clampString(payload.semesterName, 120, 'Active Semester'),
    problem: payload.problem,
    createdAtMs: prev?.createdAtMs ?? now,
    updatedAtMs: now,
    storageSource: 'local',
  };
  const next = [entry, ...existing.filter((p) => p.id !== id)].slice(0, 20);
  try {
    localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return entry;
}

export function deleteAdminProfileLocal(id: string): AdminProfileEntry[] {
  const next = listAdminProfilesLocal().filter((p) => p.id !== id);
  try {
    localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
