import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  CalendarDays,
  CheckSquare,
  Cloud,
  Database,
  History,
  LogOut,
  Play,
  SlidersHorizontal,
  Square,
  Upload,
} from 'lucide-react';
import { AcademicDataPanel } from './components/AcademicDataPanel.tsx';
import { HistoryPanel } from './components/HistoryPanel.tsx';
import { SolverPanel } from './components/SolverPanel.tsx';
import { TeachingLoadUploader } from './components/TeachingLoadUploader.tsx';
import { TimetableGrid } from './components/TimetableGrid.tsx';
import type {
  FeasibilityCheckResult,
  ScheduledAssignment,
  SolverProblemInput,
  SolverProgress,
  SolverResult,
  SolverStatus,
} from './engine/types.ts';
import type { SqlDatabaseBundle, TeachingLoadRow } from './engine/index.ts';
import { auth, googleProvider } from './firebase.ts';
import {
  deleteAdminProfileCloud,
  deleteAdminProfileLocal,
  deleteTimetableHistoryCloud,
  deleteTimetableHistoryLocal,
  listAdminProfilesCloud,
  listAdminProfilesLocal,
  listTimetableHistoryCloud,
  listTimetableHistoryLocal,
  saveAdminProfileCloud,
  saveAdminProfileLocal,
  saveTimetableHistoryCloud,
  saveTimetableHistoryLocal,
  updateTimetableHistoryMetaCloud,
  updateTimetableHistoryMetaLocal,
  type AdminProfileEntry,
  type TimetableHistoryEntry,
} from './services/persistenceService.ts';

type WorkspaceSection = 'TIMETABLE' | 'UPLOAD' | 'DATA' | 'HISTORY' | 'SOLVER';

export default function App() {
  const [section, setSection] = useState<WorkspaceSection>('TIMETABLE');
  const [problem, setProblem] = useState<SolverProblemInput | null>(null);
  const [uploadedRows, setUploadedRows] = useState<TeachingLoadRow[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Auth & Persistent Storage
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [historyEntries, setHistoryEntries] = useState<TimetableHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [savedProfiles, setSavedProfiles] = useState<AdminProfileEntry[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [localUnsyncedCount, setLocalUnsyncedCount] = useState(0);
  const [autoSaveHistory, setAutoSaveHistory] = useState(true);

  // Solver configuration
  const [timeLimitMs, setTimeLimitMs] = useState<number>(15000);
  const [enableFailureCaching, setEnableFailureCaching] = useState<boolean>(true);
  const [preventSameDayDuplicate, setPreventSameDayDuplicate] = useState<boolean>(true);

  // Execution state
  const [feasibility, setFeasibility] = useState<FeasibilityCheckResult | null>(null);
  const [solverStatus, setSolverStatus] = useState<SolverStatus | 'IDLE' | 'RUNNING'>('IDLE');
  const [progress, setProgress] = useState<SolverProgress | null>(null);
  const [result, setResult] = useState<SolverResult | null>(null);
  const [assignments, setAssignments] = useState<ScheduledAssignment[]>([]);

  const activeJobIdRef = useRef<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const problemRef = useRef<SolverProblemInput | null>(null);
  const userRef = useRef<User | null>(null);
  const autoSaveRef = useRef<boolean>(true);

  useEffect(() => {
    problemRef.current = problem;
  }, [problem]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    autoSaveRef.current = autoSaveHistory;
  }, [autoSaveHistory]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshPersistence = useCallback(async (currentUser: User | null) => {
    setHistoryLoading(true);
    try {
      const localHistory = listTimetableHistoryLocal();
      const localProfiles = listAdminProfilesLocal();
      setLocalUnsyncedCount(localHistory.length);

      if (currentUser) {
        const [cloudHistory, cloudProfiles] = await Promise.all([
          listTimetableHistoryCloud(currentUser.uid),
          listAdminProfilesCloud(currentUser.uid),
        ]);
        setHistoryEntries(cloudHistory);
        setSavedProfiles(cloudProfiles);
      } else {
        setHistoryEntries(localHistory);
        setSavedProfiles(localProfiles);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load saved history.');
      setHistoryEntries(listTimetableHistoryLocal());
      setSavedProfiles(listAdminProfilesLocal());
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      void refreshPersistence(nextUser);
    });
    return () => unsub();
  }, [refreshPersistence]);

  const handleSignIn = async () => {
    try {
      setLoadError(null);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!message.includes('popup-closed-by-user')) {
        setLoadError(message);
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  };

  const saveSnapshotToHistory = useCallback(
    async (
      title: string,
      notes: string,
      targetProblem: SolverProblemInput,
      targetAssignments: ScheduledAssignment[],
      elapsedMs: number,
    ) => {
      if (targetAssignments.length === 0) return;
      const semesterName =
        targetProblem.semesters.find((s) => s.id === targetProblem.semesterId)?.name ??
        targetProblem.semesterId;

      const currentUser = userRef.current;
      if (currentUser) {
        const saved = await saveTimetableHistoryCloud(currentUser, {
          title,
          notes,
          semesterId: targetProblem.semesterId,
          semesterName,
          elapsedMs,
          assignments: targetAssignments,
          problem: targetProblem,
        });
        setHistoryEntries((prev) => [saved, ...prev.filter((e) => e.id !== saved.id)]);
      } else {
        const saved = saveTimetableHistoryLocal({
          title,
          notes,
          semesterId: targetProblem.semesterId,
          semesterName,
          elapsedMs,
          assignments: targetAssignments,
          problem: targetProblem,
        });
        setHistoryEntries((prev) => [saved, ...prev.filter((e) => e.id !== saved.id)]);
        setLocalUnsyncedCount(listTimetableHistoryLocal().length);
      }
    },
    [],
  );

  const loadSampleProblem = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/problem/sample');
      if (!res.ok) throw new Error(`Failed to load dataset (${res.status})`);
      const data = (await res.json()) as SolverProblemInput;
      setProblem(data);
      setUploadedRows(undefined);
      setFeasibility(null);
      setResult(null);
      setAssignments([]);
      setSolverStatus('IDLE');
      setProgress(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load academic dataset.');
    }
  }, []);

  const loadDSAllYearsProblem = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/teaching-load/ds-all-years');
      if (res.ok) {
        const bundle = (await res.json()) as SqlDatabaseBundle;
        setProblem(bundle.problem);
        setUploadedRows(bundle.rows);
        setFeasibility(null);
        setResult(null);
        setAssignments([]);
        setSolverStatus('IDLE');
        setProgress(null);
        return;
      }
      await loadSampleProblem();
    } catch {
      await loadSampleProblem();
    }
  }, [loadSampleProblem]);

  useEffect(() => {
    void loadDSAllYearsProblem();
    return () => stopPolling();
  }, [loadDSAllYearsProblem, stopPolling]);

  const handleCheckFeasibility = async () => {
    if (!problem) return;
    try {
      const res = await fetch('/api/timetable/feasibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problem,
          options: { preventSameDayDuplicateActivities: preventSameDayDuplicate },
        }),
      });
      const data = (await res.json()) as FeasibilityCheckResult;
      setFeasibility(data);
      setSection('SOLVER');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Feasibility check request failed.');
    }
  };

  const handleGenerateTimetable = async (problemOverride?: SolverProblemInput) => {
    const activeProblem = problemOverride ?? problem;
    if (!activeProblem || solverStatus === 'RUNNING') return;
    stopPolling();
    setSolverStatus('RUNNING');
    setResult(null);
    setProgress({
      nodesExplored: 0,
      backtracks: 0,
      assignedCount: 0,
      totalVariables: 0,
      cacheHits: 0,
      elapsedMs: 0,
    });

    try {
      const feasRes = await fetch('/api/timetable/feasibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problem: activeProblem,
          options: { preventSameDayDuplicateActivities: preventSameDayDuplicate },
        }),
      });
      const feasData = (await feasRes.json()) as FeasibilityCheckResult;
      setFeasibility(feasData);

      const jobRes = await fetch('/api/timetable/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problem: activeProblem,
          options: {
            timeLimitMs,
            enableFailureCaching,
            preventSameDayDuplicateActivities: preventSameDayDuplicate,
          },
        }),
      });
      if (!jobRes.ok) {
        throw new Error(`Failed to start solver job (${jobRes.status})`);
      }
      const { jobId } = (await jobRes.json()) as { jobId: string };
      activeJobIdRef.current = jobId;

      const pollJob = async () => {
        try {
          const statusRes = await fetch(`/api/timetable/jobs/${jobId}`);
          if (!statusRes.ok) return;
          const payload = (await statusRes.json()) as {
            status: 'RUNNING' | SolverStatus;
            progress: SolverProgress;
            result: SolverResult | null;
          };
          setProgress(payload.progress);
          if (payload.status !== 'RUNNING' && payload.result) {
            stopPolling();
            activeJobIdRef.current = null;
            setSolverStatus(payload.result.status);
            setResult(payload.result);
            const nextAssignments =
              payload.result.status === 'FEASIBLE' ? payload.result.assignments : [];
            setAssignments(nextAssignments);

            if (payload.result.status === 'FEASIBLE' && autoSaveRef.current && nextAssignments.length > 0) {
              const semName =
                activeProblem.semesters.find((s) => s.id === activeProblem.semesterId)?.name ??
                activeProblem.semesterId;
              const autoTitle = `${semName} · ${activeProblem.selectedClassIds.length} classes (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
              void saveSnapshotToHistory(
                autoTitle,
                'Auto-saved after feasible CSP generation',
                activeProblem,
                nextAssignments,
                payload.result.stats.elapsedMs,
              );
            }

            if (payload.result.status !== 'FEASIBLE') {
              setSection('SOLVER');
            }
          }
        } catch {
          // ignore transient poll error
        }
      };

      await pollJob();
      pollTimerRef.current = window.setInterval(() => {
        void pollJob();
      }, 150);
    } catch (err) {
      stopPolling();
      setSolverStatus('ERROR');
      setLoadError(err instanceof Error ? err.message : 'Timetable generation failed.');
    }
  };

  const handleCancelGeneration = async () => {
    const jobId = activeJobIdRef.current;
    if (!jobId) return;
    try {
      await fetch(`/api/timetable/jobs/${jobId}/cancel`, { method: 'POST' });
    } catch {
      // ignore cancel network error
    }
  };

  const handleSaveProfile = async (name: string) => {
    if (!problem) return;
    setSavingProfile(true);
    try {
      const semesterName =
        problem.semesters.find((s) => s.id === problem.semesterId)?.name ?? problem.semesterId;
      if (user) {
        const saved = await saveAdminProfileCloud(user, {
          name,
          semesterName,
          problem,
        });
        setSavedProfiles((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      } else {
        const saved = saveAdminProfileLocal({
          name,
          semesterName,
          problem,
        });
        setSavedProfiles((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLoadProfile = (profile: AdminProfileEntry) => {
    setProblem(profile.problem);
    setFeasibility(null);
    setResult(null);
    setAssignments([]);
    setSolverStatus('IDLE');
  };

  const handleDeleteProfile = async (id: string) => {
    if (user) {
      await deleteAdminProfileCloud(user.uid, id);
      setSavedProfiles((prev) => prev.filter((p) => p.id !== id));
    } else {
      setSavedProfiles(deleteAdminProfileLocal(id));
    }
  };

  const handleRestoreHistory = (entry: TimetableHistoryEntry) => {
    setProblem(entry.problem);
    setAssignments(entry.assignments);
    setSolverStatus('FEASIBLE');
    setFeasibility(null);
    setResult(null);
    setSection('TIMETABLE');
  };

  const handleUpdateHistoryMeta = async (
    entry: TimetableHistoryEntry,
    title: string,
    notes: string,
  ) => {
    if (entry.storageSource === 'cloud' && user) {
      await updateTimetableHistoryMetaCloud(user.uid, entry.id, { title, notes });
      setHistoryEntries((prev) =>
        prev.map((item) =>
          item.id === entry.id ? { ...item, title, notes, updatedAtMs: Date.now() } : item,
        ),
      );
    } else {
      setHistoryEntries(updateTimetableHistoryMetaLocal(entry.id, { title, notes }));
    }
  };

  const handleDeleteHistory = async (entry: TimetableHistoryEntry) => {
    if (entry.storageSource === 'cloud' && user) {
      await deleteTimetableHistoryCloud(user.uid, entry.id);
      setHistoryEntries((prev) => prev.filter((item) => item.id !== entry.id));
    } else {
      const next = deleteTimetableHistoryLocal(entry.id);
      setHistoryEntries(next);
      setLocalUnsyncedCount(next.length);
    }
  };

  const handleSyncLocalToCloud = async () => {
    if (!user) return;
    const localEntries = listTimetableHistoryLocal();
    for (const item of localEntries) {
      await saveTimetableHistoryCloud(user, {
        title: item.title,
        notes: item.notes,
        semesterId: item.semesterId,
        semesterName: item.semesterName,
        elapsedMs: item.elapsedMs,
        assignments: item.assignments,
        problem: item.problem,
      });
      deleteTimetableHistoryLocal(item.id);
    }
    await refreshPersistence(user);
  };

  const handlePinFixedAndUpdate = (updated: ScheduledAssignment) => {
    if (!problem) return;
    const fixedId = `fix_pin_${Date.now()}`;
    const nextFixed = {
      id: fixedId,
      semesterId: updated.semesterId,
      classId: updated.classId,
      batchId: updated.batchId,
      subjectId: updated.subjectId,
      teacherId: updated.teacherId,
      roomId: updated.roomId,
      kind: updated.kind,
      day: updated.day,
      startPeriod: updated.startPeriod,
      duration: updated.duration,
    };
    setProblem({
      ...problem,
      fixedActivities: [...problem.fixedActivities, nextFixed],
    });
    setAssignments((prev) =>
      prev.map((a) => (a.variableId === updated.variableId ? { ...updated, isFixed: true } : a)),
    );
  };

  const activeSemesterName =
    problem?.semesters.find((s) => s.id === problem.semesterId)?.name ?? problem?.semesterId ?? '';

  const sectionLabel =
    section === 'TIMETABLE'
      ? 'Timetable Grid'
      : section === 'UPLOAD'
        ? 'Upload Teaching Load'
        : section === 'DATA'
          ? 'Admin Rules & Data'
          : section === 'HISTORY'
            ? 'Saved History'
            : 'Solver & Diagnostics';

  const handleApplyUploadedProblem = (
    nextProblem: SolverProblemInput,
    autoGenerate: boolean,
    rowsSnapshot?: TeachingLoadRow[],
  ) => {
    setProblem(nextProblem);
    if (rowsSnapshot) {
      setUploadedRows(rowsSnapshot);
    }
    setFeasibility(null);
    setResult(null);
    setAssignments([]);
    setSolverStatus('IDLE');
    setProgress(null);
    setSection('TIMETABLE');
    if (autoGenerate) {
      void handleGenerateTimetable(nextProblem);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar (256px) */}
      <aside className="w-[256px] shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between p-4 print:hidden">
        <div>
          <div className="px-2 py-2 mb-4">
            <div className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              ChronoCSP
            </div>
          </div>

          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => setSection('TIMETABLE')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'TIMETABLE'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              Timetable Grid
            </button>

            <button
              type="button"
              onClick={() => setSection('UPLOAD')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'UPLOAD'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Upload className="w-4 h-4 shrink-0" />
              Upload Teaching Load
            </button>

            <button
              type="button"
              onClick={() => setSection('DATA')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'DATA'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Database className="w-4 h-4 shrink-0" />
              Admin Rules & Data
            </button>

            <button
              type="button"
              onClick={() => setSection('HISTORY')}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'HISTORY'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <History className="w-4 h-4 shrink-0" />
                Saved History
              </span>
              {historyEntries.length > 0 && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {historyEntries.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSection('SOLVER')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                section === 'SOLVER'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              Solver & Diagnostics
            </button>
          </nav>

          <div className="mt-6 px-2 pt-4 border-t border-slate-100">
            <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSaveHistory}
                onChange={(e) => setAutoSaveHistory(e.target.checked)}
                className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-blue-700"
              />
              <span>Auto-save generated timetables to history</span>
            </label>
          </div>
        </div>

        <div className="space-y-4">
          {problem && (
            <div className="border-t border-slate-200 pt-4 px-2 space-y-2 text-xs text-slate-600">
              <div className="font-medium text-slate-800 truncate">{activeSemesterName}</div>
              <div className="font-mono tabular-nums space-y-1 text-slate-500">
                <div>{problem.selectedClassIds.length} classes in global scope</div>
                <div>
                  {problem.teachers.length} faculty ·{' '}
                  {problem.rooms.filter((r) => r.kind === 'CLASSROOM').length} classrooms ·{' '}
                  {problem.rooms.filter((r) => r.kind === 'LAB').length} labs
                </div>
                <div>
                  {problem.scheduleConfig.daysPerWeek}d × {problem.scheduleConfig.periodsPerDay}p ·{' '}
                  {problem.fixedActivities.length} fixed
                </div>
              </div>
            </div>
          )}

          {/* Account Sync Panel */}
          <div className="border-t border-slate-200 pt-3 px-2">
            {!authReady ? (
              <div className="text-xs text-slate-400">Checking account...</div>
            ) : user ? (
              <div className="space-y-2">
                <div className="text-xs text-slate-700 truncate font-medium">
                  {user.displayName || user.email}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>Cloud sync enabled</span>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
                  >
                    <LogOut className="w-3 h-3" />
                    Sign out
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" />
                Sign In to Sync Cloud
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Contextual Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0 print:hidden">
          <div className="flex items-center gap-2 text-sm text-slate-600 truncate">
            <span className="font-medium text-slate-900 whitespace-nowrap">Academic Scheduling</span>
            <span aria-hidden="true">/</span>
            <span className="truncate">{activeSemesterName || 'Loading...'}</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-900 font-medium whitespace-nowrap">{sectionLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCheckFeasibility}
              disabled={!problem || solverStatus === 'RUNNING'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Check Feasibility
            </button>

            {solverStatus === 'RUNNING' ? (
              <button
                type="button"
                onClick={handleCancelGeneration}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                Cancel Generation
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGenerateTimetable()}
                disabled={!problem}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Generate Timetable
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto print:p-0 print:max-w-none">
          {loadError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 print:hidden">
              {loadError}
            </div>
          )}

          {!problem ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">
              Loading institutional academic dataset...
            </div>
          ) : (
            <>
              {section === 'TIMETABLE' && (
                <TimetableGrid
                  problem={problem}
                  assignments={assignments}
                  solverStatus={solverStatus}
                  onGenerate={() => void handleGenerateTimetable()}
                  onOpenUpload={() => setSection('UPLOAD')}
                  onSaveToHistory={(title) =>
                    saveSnapshotToHistory(
                      title,
                      '',
                      problem,
                      assignments,
                      result?.stats.elapsedMs ?? 0,
                    )
                  }
                  onUpdateAssignments={setAssignments}
                  onPinFixedAndUpdate={handlePinFixedAndUpdate}
                />
              )}

              {section === 'UPLOAD' && (
                <TeachingLoadUploader
                  initialRows={uploadedRows}
                  initialRooms={problem.rooms}
                  initialSemesterName={activeSemesterName}
                  onApplyProblem={handleApplyUploadedProblem}
                />
              )}

              {section === 'DATA' && (
                <AcademicDataPanel
                  problem={problem}
                  onChange={(next) => {
                    setProblem(next);
                    setFeasibility(null);
                  }}
                  onResetSample={() => void loadDSAllYearsProblem()}
                  savedProfiles={savedProfiles}
                  onSaveProfile={handleSaveProfile}
                  onLoadProfile={handleLoadProfile}
                  onDeleteProfile={handleDeleteProfile}
                  savingProfile={savingProfile}
                />
              )}

              {section === 'HISTORY' && (
                <HistoryPanel
                  entries={historyEntries}
                  loading={historyLoading}
                  user={user}
                  localUnsyncedCount={localUnsyncedCount}
                  hasActiveFeasible={assignments.length > 0}
                  activeProblem={problem}
                  activeAssignments={assignments}
                  onSaveCurrent={(title, notes) =>
                    saveSnapshotToHistory(
                      title,
                      notes,
                      problem,
                      assignments,
                      result?.stats.elapsedMs ?? 0,
                    )
                  }
                  onRestoreEntry={handleRestoreHistory}
                  onUpdateEntryMeta={handleUpdateHistoryMeta}
                  onDeleteEntry={handleDeleteHistory}
                  onSyncLocalToCloud={handleSyncLocalToCloud}
                  onSignIn={handleSignIn}
                />
              )}

              {section === 'SOLVER' && (
                <SolverPanel
                  timeLimitMs={timeLimitMs}
                  onChangeTimeLimitMs={setTimeLimitMs}
                  enableFailureCaching={enableFailureCaching}
                  onChangeFailureCaching={setEnableFailureCaching}
                  preventSameDayDuplicate={preventSameDayDuplicate}
                  onChangePreventSameDayDuplicate={setPreventSameDayDuplicate}
                  feasibility={feasibility}
                  solverStatus={solverStatus}
                  progress={progress}
                  result={result}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
