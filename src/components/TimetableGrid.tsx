import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CalendarClock,
  Check,
  ChevronDown,
  Download,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  Lock,
  Play,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import type {
  ScheduledAssignment,
  SolverProblemInput,
  SolverStatus,
} from '../engine/types.ts';
import {
  buildMasterCsv,
  buildMatrixCsvForEntity,
  downloadAllTimetablesZip,
  triggerBlobDownload,
} from '../utils/timetableExport.ts';

interface TimetableGridProps {
  problem: SolverProblemInput;
  assignments: ScheduledAssignment[];
  solverStatus: SolverStatus | 'IDLE' | 'RUNNING';
  onGenerate: () => void;
  onOpenUpload?: () => void;
  onSaveToHistory?: (title: string) => Promise<void> | void;
  onUpdateAssignments?: (nextAssignments: ScheduledAssignment[]) => void;
  onPinFixedAndUpdate?: (assignment: ScheduledAssignment) => void;
}

type ViewPerspective = 'CLASS' | 'TEACHER' | 'ROOM';

export const TimetableGrid: React.FC<TimetableGridProps> = ({
  problem,
  assignments,
  solverStatus,
  onGenerate,
  onOpenUpload,
  onSaveToHistory,
  onUpdateAssignments,
  onPinFixedAndUpdate,
}) => {
  const [perspective, setPerspective] = useState<ViewPerspective>('CLASS');
  const [selectedEntityId, setSelectedEntityId] = useState<string>('');
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [editingVarId, setEditingVarId] = useState<string | null>(null);

  const selectedClasses = useMemo(
    () => problem.classes.filter((c) => problem.selectedClassIds.includes(c.id)),
    [problem.classes, problem.selectedClassIds],
  );

  const entityOptions = useMemo(() => {
    if (perspective === 'CLASS') {
      return selectedClasses.map((c) => ({ id: c.id, label: `${c.name} (${c.studentCount} students)` }));
    }
    if (perspective === 'TEACHER') {
      return problem.teachers.map((t) => ({ id: t.id, label: t.name }));
    }
    return problem.rooms.map((r) => ({
      id: r.id,
      label: `${r.name} · ${r.kind === 'LAB' ? 'Lab' : 'Room'} (Cap ${r.capacity})`,
    }));
  }, [perspective, selectedClasses, problem.teachers, problem.rooms]);

  const activeEntityId = useMemo(() => {
    if (entityOptions.some((e) => e.id === selectedEntityId)) {
      return selectedEntityId;
    }
    return entityOptions[0]?.id ?? '';
  }, [entityOptions, selectedEntityId]);

  const activeEntityLabel =
    entityOptions.find((e) => e.id === activeEntityId)?.label ?? activeEntityId;

  const subjectMap = useMemo(
    () => new Map(problem.subjects.map((s) => [s.id, s])),
    [problem.subjects],
  );
  const teacherMap = useMemo(
    () => new Map(problem.teachers.map((t) => [t.id, t])),
    [problem.teachers],
  );
  const roomMap = useMemo(
    () => new Map(problem.rooms.map((r) => [r.id, r])),
    [problem.rooms],
  );
  const classMap = useMemo(
    () => new Map(problem.classes.map((c) => [c.id, c])),
    [problem.classes],
  );

  const filteredAssignments = useMemo(() => {
    if (!activeEntityId) return [];
    return assignments.filter((a) => {
      if (perspective === 'CLASS') return a.classId === activeEntityId;
      if (perspective === 'TEACHER') return a.teacherId === activeEntityId;
      return a.roomId === activeEntityId;
    });
  }, [assignments, perspective, activeEntityId]);

  const { daysPerWeek, periodsPerDay, dayNames, periodLabels, blockedPeriods, prohibitedBreakAfterPeriods } =
    problem.scheduleConfig;

  const blockedSet = useMemo(() => new Set(blockedPeriods), [blockedPeriods]);
  const breakAfterSet = useMemo(
    () => new Set(prohibitedBreakAfterPeriods),
    [prohibitedBreakAfterPeriods],
  );

  const roomAllocationStats = useMemo(() => {
    const periodsByRoom = new Map<string, number>();
    for (const a of assignments) {
      periodsByRoom.set(a.roomId, (periodsByRoom.get(a.roomId) ?? 0) + a.duration);
    }
    const classrooms = problem.rooms
      .filter((r) => r.kind === 'CLASSROOM')
      .map((r) => ({ room: r, periods: periodsByRoom.get(r.id) ?? 0 }));
    const labs = problem.rooms
      .filter((r) => r.kind === 'LAB')
      .map((r) => ({ room: r, periods: periodsByRoom.get(r.id) ?? 0 }));
    return { classrooms, labs };
  }, [assignments, problem.rooms]);

  const editingAssignment = useMemo(
    () => (editingVarId ? assignments.find((a) => a.variableId === editingVarId) ?? null : null),
    [assignments, editingVarId],
  );

  const activeSemesterName =
    problem.semesters.find((s) => s.id === problem.semesterId)?.name ?? problem.semesterId;

  const handleSaveSnapshot = async () => {
    if (!onSaveToHistory || assignments.length === 0) return;
    const defaultTitle = `${activeSemesterName} (${selectedClasses.length} classes)`;
    await onSaveToHistory(defaultTitle);
    setSaveSuccessMsg('Saved to History');
    window.setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  const exportMasterCsv = () => {
    if (assignments.length === 0) return;
    const csv = buildMasterCsv(problem, assignments);
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `master-timetable-${problem.semesterId}.csv`,
    );
    setDownloadMenuOpen(false);
  };

  const exportCurrentViewCsv = () => {
    if (assignments.length === 0 || !activeEntityId) return;
    const csv = buildMatrixCsvForEntity(problem, assignments, perspective, activeEntityId);
    const slug = activeEntityLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `${slug}-timetable.csv`,
    );
    setDownloadMenuOpen(false);
  };

  const exportAllZip = () => {
    if (assignments.length === 0) return;
    downloadAllTimetablesZip(problem, assignments, problem.semesterId);
    setDownloadMenuOpen(false);
  };

  const exportJsonSnapshot = () => {
    if (assignments.length === 0) return;
    const json = JSON.stringify({ problem, assignments }, null, 2);
    triggerBlobDownload(
      new Blob([json], { type: 'application/json;charset=utf-8;' }),
      `timetable-${problem.semesterId}.json`,
    );
    setDownloadMenuOpen(false);
  };

  const handlePrintPdf = () => {
    setDownloadMenuOpen(false);
    window.print();
  };

  if (assignments.length === 0) {
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-lg p-10 flex flex-col items-center justify-center text-center min-h-[360px]">
          <CalendarClock className="w-8 h-8 text-slate-400 mb-3" strokeWidth={1.5} />
          <h2 className="text-lg font-semibold text-slate-900 mb-1.5">
            {solverStatus === 'RUNNING'
              ? 'Solving Global Timetable Constraints...'
              : 'Ready to Generate Global DS Department Timetable'}
          </h2>
          <p className="text-sm text-slate-600 max-w-lg mb-6">
            {solverStatus === 'INFEASIBLE' ||
            solverStatus === 'INVALID_INPUT' ||
            solverStatus === 'TIMEOUT' ||
            solverStatus === 'CANCELLED'
              ? `Last solver run ended with status ${solverStatus}. Inspect Solver & Diagnostics to review constraint conflicts or adjust academic data.`
              : `Configured for ${selectedClasses.length} classes (${selectedClasses.map((c) => c.name).join(', ')}) with ${roomAllocationStats.classrooms.length} classrooms, ${roomAllocationStats.labs.length} labs, and 2-hour practical blocks.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {onOpenUpload && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                Upload Teaching Load
              </button>
            )}
            <button
              type="button"
              onClick={onGenerate}
              disabled={solverStatus === 'RUNNING'}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              Generate Timetable
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">
              Configured Classrooms ({roomAllocationStats.classrooms.length})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {roomAllocationStats.classrooms.map(({ room }) => (
                <div key={room.id} className="border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50/70">
                  <div className="font-medium text-slate-900 truncate">{room.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">Cap {room.capacity}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">
              Configured Laboratories ({roomAllocationStats.labs.length})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {roomAllocationStats.labs.map(({ room }) => (
                <div key={room.id} className="border border-slate-200 rounded px-2.5 py-1.5 bg-blue-50/40">
                  <div className="font-medium text-slate-900 truncate">{room.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">Cap {room.capacity}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Print-only Header */}
      <div className="hidden print:block pb-3 border-b border-slate-300">
        <div className="text-lg font-bold text-slate-900">
          {activeSemesterName} — {activeEntityLabel}
        </div>
        <div className="text-xs text-slate-600 mt-0.5">
          View: {perspective === 'CLASS' ? 'Class Timetable' : perspective === 'TEACHER' ? 'Faculty Schedule' : 'Room / Lab Schedule'} · Generated {new Date().toLocaleDateString()}
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'CLASS', label: 'Class View' },
                  { id: 'TEACHER', label: 'Faculty View' },
                  { id: 'ROOM', label: 'Room & Lab View' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPerspective(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    perspective === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Select schedule entity"
              value={activeEntityId}
              onChange={(e) => setSelectedEntityId(e.target.value)}
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {entityOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="text-xs text-slate-500 font-mono tabular-nums mr-1">
              <span>{filteredAssignments.length} sessions</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{filteredAssignments.reduce((s, a) => s + a.duration, 0)} periods/wk</span>
            </div>

            {onSaveToHistory && (
              <button
                type="button"
                onClick={() => void handleSaveSnapshot()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {saveSuccessMsg ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">{saveSuccessMsg}</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Save to History
                  </>
                )}
              </button>
            )}

            {/* Download Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download Timetable
                <ChevronDown className="w-3.5 h-3.5 opacity-80" />
              </button>

              {downloadMenuOpen && (
                <div
                  className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-md shadow-lg py-1.5 z-30 text-xs"
                  onMouseLeave={() => setDownloadMenuOpen(false)}
                >
                  <button
                    type="button"
                    onClick={exportCurrentViewCsv}
                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Current View Matrix (.csv)</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportMasterCsv}
                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Master Department Sheet (.csv)</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportAllZip}
                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <FileArchive className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>All Classes, Faculty & Rooms (.zip)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Print / Save as PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={exportJsonSnapshot}
                    className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 border-t border-slate-100 mt-1 pt-2"
                  >
                    <FileJson className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Full Snapshot Backup (.json)</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Class Switcher */}
        {perspective === 'CLASS' && selectedClasses.length > 1 && selectedClasses.length <= 12 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Years / Divisions:</span>
            {selectedClasses.map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedEntityId(cls.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                  activeEntityId === cls.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {cls.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Inline Admin Slot Rescheduler / Pinner */}
      {editingAssignment && onUpdateAssignments && (
        <SessionAdminEditor
          problem={problem}
          assignment={editingAssignment}
          allAssignments={assignments}
          onApply={(updated) => {
            onUpdateAssignments(
              assignments.map((a) => (a.variableId === updated.variableId ? updated : a)),
            );
            setEditingVarId(null);
          }}
          onPinFixed={
            onPinFixedAndUpdate
              ? (updated) => {
                  onPinFixedAndUpdate(updated);
                  setEditingVarId(null);
                }
              : undefined
          }
          onClose={() => setEditingVarId(null)}
        />
      )}

      {/* Classroom & Laboratory Allocation Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 print:hidden">
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Classrooms ({roomAllocationStats.classrooms.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {roomAllocationStats.classrooms.map(({ room, periods }) => (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  setPerspective('ROOM');
                  setSelectedEntityId(room.id);
                }}
                className={`px-2.5 py-1 text-[11px] border rounded text-left transition-colors ${
                  perspective === 'ROOM' && activeEntityId === room.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <span className="font-medium">{room.name}</span>
                <span className="ml-1.5 font-mono tabular-nums opacity-75">
                  {periods}p · Cap {room.capacity}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Laboratories ({roomAllocationStats.labs.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {roomAllocationStats.labs.map(({ room, periods }) => (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  setPerspective('ROOM');
                  setSelectedEntityId(room.id);
                }}
                className={`px-2.5 py-1 text-[11px] border rounded text-left transition-colors ${
                  perspective === 'ROOM' && activeEntityId === room.id
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-blue-50/50 hover:bg-blue-50 text-slate-800 border-blue-200'
                }`}
              >
                <span className="font-medium">{room.name}</span>
                <span className="ml-1.5 font-mono tabular-nums opacity-75">
                  {periods}p · Cap {room.capacity}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto print:border-slate-300">
        <table className="w-full border-collapse min-w-[920px] table-fixed">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th className="w-36 py-2.5 px-3 text-left text-xs font-semibold text-slate-600 border-r border-slate-200">
                Period
              </th>
              {Array.from({ length: daysPerWeek }, (_, day) => (
                <th
                  key={day}
                  className="py-2.5 px-3 text-left text-xs font-semibold text-slate-700 border-r last:border-r-0 border-slate-200"
                >
                  {dayNames[day] ?? `Day ${day + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: periodsPerDay }, (_, period) => {
              const isBlocked = blockedSet.has(period);
              const hasBreakAfter = breakAfterSet.has(period);
              const periodLabel = periodLabels[period] ?? `Period ${period + 1}`;

              return (
                <React.Fragment key={period}>
                  <tr
                    className={`border-b border-slate-200 ${
                      isBlocked ? 'bg-slate-100/70' : 'bg-white'
                    }`}
                  >
                    <td className="py-2.5 px-3 align-top border-r border-slate-200">
                      <div className="text-xs font-medium text-slate-800 font-mono tabular-nums">
                        P{period + 1}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        {periodLabel}
                      </div>
                    </td>

                    {Array.from({ length: daysPerWeek }, (_, day) => {
                      if (isBlocked) {
                        return (
                          <td
                            key={day}
                            className="py-2.5 px-3 text-xs text-slate-500 border-r last:border-r-0 border-slate-200"
                          >
                            Recess / Break
                          </td>
                        );
                      }

                      const covering = filteredAssignments.filter(
                        (a) =>
                          a.day === day &&
                          period >= a.startPeriod &&
                          period < a.startPeriod + a.duration,
                      );

                      const startingHere = covering.filter((a) => a.startPeriod === period);
                      const continuing = covering.filter((a) => a.startPeriod < period);

                      return (
                        <td
                          key={day}
                          className="p-2 align-top border-r last:border-r-0 border-slate-200"
                        >
                          {covering.length === 0 ? (
                            <span className="text-xs text-slate-300">—</span>
                          ) : (
                            <div className="space-y-1.5">
                              {startingHere.map((a) => {
                                const subj = subjectMap.get(a.subjectId);
                                const tch = teacherMap.get(a.teacherId);
                                const rm = roomMap.get(a.roomId);
                                const cls = classMap.get(a.classId);
                                const batch = cls?.batches.find((b) => b.id === a.batchId);
                                const isSelected = editingVarId === a.variableId;

                                return (
                                  <button
                                    key={a.variableId}
                                    type="button"
                                    onClick={() =>
                                      setEditingVarId(isSelected ? null : a.variableId)
                                    }
                                    title="Click to reschedule or pin this session"
                                    className={`w-full text-left p-2 rounded border text-xs transition-colors ${
                                      isSelected
                                        ? 'ring-2 ring-blue-600 border-blue-600 bg-blue-50/80'
                                        : a.kind === 'PRACTICAL'
                                          ? 'bg-blue-50/60 border-blue-200 hover:border-blue-400 text-slate-900'
                                          : 'bg-slate-50 border-slate-200 hover:border-slate-400 text-slate-900'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 font-semibold text-slate-900">
                                      <span className="truncate">
                                        {subj?.code ?? a.subjectId} · {subj?.name ?? ''}
                                      </span>
                                      {a.isFixed && (
                                        <Lock className="w-3 h-3 text-slate-500 shrink-0" aria-label="Fixed activity" />
                                      )}
                                    </div>
                                    <div className="mt-1 text-[11px] text-slate-600 space-y-0.5">
                                      <div className="truncate">
                                        {a.kind === 'PRACTICAL'
                                          ? `${batch?.name ?? a.batchId} (${a.duration}h lab)`
                                          : 'Full Division Lecture'}
                                        {perspective !== 'CLASS' && cls ? ` · ${cls.name}` : ''}
                                      </div>
                                      <div className="truncate text-slate-600">
                                        {perspective !== 'TEACHER' ? (tch?.name ?? a.teacherId) : ''}
                                        {perspective !== 'TEACHER' && perspective !== 'ROOM' ? ' · ' : ''}
                                        {perspective !== 'ROOM'
                                          ? `${rm?.kind === 'LAB' ? 'Lab' : 'Room'}: ${rm?.name ?? a.roomId}`
                                          : ''}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}

                              {continuing.map((a) => {
                                const subj = subjectMap.get(a.subjectId);
                                const cls = classMap.get(a.classId);
                                const batch = cls?.batches.find((b) => b.id === a.batchId);
                                return (
                                  <div
                                    key={`${a.variableId}-cont`}
                                    className="px-2 py-1.5 rounded border border-dashed border-blue-200 bg-blue-50/30 text-[11px] text-slate-600"
                                  >
                                    {subj?.code} · {batch?.name ?? 'Lab'} (cont.)
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  {hasBreakAfter && (
                    <tr className="bg-amber-50/60 border-b border-amber-200">
                      <td
                        colSpan={daysPerWeek + 1}
                        className="py-1 px-3 text-[11px] font-medium text-amber-800"
                      >
                        Short Break after Period {period + 1} (practical blocks cannot span across)
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const SessionAdminEditor: React.FC<{
  problem: SolverProblemInput;
  assignment: ScheduledAssignment;
  allAssignments: ScheduledAssignment[];
  onApply: (updated: ScheduledAssignment) => void;
  onPinFixed?: (updated: ScheduledAssignment) => void;
  onClose: () => void;
}> = ({ problem, assignment, allAssignments, onApply, onPinFixed, onClose }) => {
  const [day, setDay] = useState(assignment.day);
  const [startPeriod, setStartPeriod] = useState(assignment.startPeriod);
  const [teacherId, setTeacherId] = useState(assignment.teacherId);
  const [roomId, setRoomId] = useState(assignment.roomId);

  const subj = problem.subjects.find((s) => s.id === assignment.subjectId);
  const cls = problem.classes.find((c) => c.id === assignment.classId);
  const batch = cls?.batches.find((b) => b.id === assignment.batchId);

  const { periodsPerDay, blockedPeriods, prohibitedBreakAfterPeriods, dayNames } =
    problem.scheduleConfig;

  const candidateRooms = problem.rooms.filter((r) =>
    assignment.kind === 'PRACTICAL' ? r.kind === 'LAB' : r.kind === 'CLASSROOM',
  );

  // Instant conflict check for proposed manual adjustment
  const conflicts = useMemo(() => {
    const msgs: string[] = [];
    if (startPeriod + assignment.duration > periodsPerDay) {
      msgs.push(`Duration (${assignment.duration}p) exceeds end of day.`);
    }
    for (let offset = 0; offset < assignment.duration; offset++) {
      const p = startPeriod + offset;
      if (blockedPeriods.includes(p)) {
        msgs.push(`Period P${p + 1} is marked as Recess / Blocked.`);
      }
      if (offset < assignment.duration - 1 && prohibitedBreakAfterPeriods.includes(p)) {
        msgs.push(`Practical block spans prohibited break after P${p + 1}.`);
      }
    }

    const teacher = problem.teachers.find((t) => t.id === teacherId);
    const room = problem.rooms.find((r) => r.id === roomId);
    for (let offset = 0; offset < assignment.duration; offset++) {
      const p = startPeriod + offset;
      if (teacher?.unavailableSlots.some((u) => u.day === day && u.period === p)) {
        msgs.push(`${teacher.name} is marked unavailable at ${dayNames[day]} P${p + 1}.`);
      }
      if (room?.unavailableSlots.some((u) => u.day === day && u.period === p)) {
        msgs.push(`${room.name} is marked unavailable at ${dayNames[day]} P${p + 1}.`);
      }
    }

    for (const other of allAssignments) {
      if (other.variableId === assignment.variableId) continue;
      if (other.day !== day) continue;
      const overlap =
        startPeriod < other.startPeriod + other.duration &&
        other.startPeriod < startPeriod + assignment.duration;
      if (!overlap) continue;

      if (other.teacherId === teacherId) {
        msgs.push(`Teacher conflict with ${other.subjectId} (${other.classId}).`);
      }
      if (other.roomId === roomId) {
        msgs.push(`Room conflict with ${other.subjectId} (${other.classId}).`);
      }
      if (other.classId === assignment.classId) {
        if (
          assignment.batchId === null ||
          other.batchId === null ||
          assignment.batchId === other.batchId
        ) {
          msgs.push(`Student class/batch conflict with ${other.subjectId}.`);
        }
      }
    }
    return [...new Set(msgs)];
  }, [
    allAssignments,
    assignment,
    blockedPeriods,
    day,
    dayNames,
    periodsPerDay,
    problem.rooms,
    problem.teachers,
    prohibitedBreakAfterPeriods,
    roomId,
    startPeriod,
    teacherId,
  ]);

  const updated: ScheduledAssignment = {
    ...assignment,
    day,
    startPeriod,
    teacherId,
    roomId,
  };

  return (
    <div className="bg-white border border-blue-200 rounded-lg p-4 space-y-3 print:hidden">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Admin Slot Adjustment: {subj?.code ?? assignment.subjectId} · {cls?.name ?? assignment.classId}
            {batch ? ` (${batch.name})` : ' (Full Division)'}
          </h4>
          <p className="text-xs text-slate-500">
            Move this session manually or pin it as a Fixed Activity for future CSP solves.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close session editor"
          className="p-1 text-slate-400 hover:text-slate-700 rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Day
          <select
            value={day}
            onChange={(e) => setDay(Number(e.target.value))}
            className="h-8 px-2.5 border border-slate-300 rounded text-xs bg-white"
          >
            {dayNames.map((name, idx) => (
              <option key={idx} value={idx}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Start Period
          <select
            value={startPeriod}
            onChange={(e) => setStartPeriod(Number(e.target.value))}
            className="h-8 px-2.5 border border-slate-300 rounded text-xs font-mono tabular-nums bg-white"
          >
            {Array.from({ length: Math.max(1, periodsPerDay - assignment.duration + 1) }, (_, idx) => (
              <option key={idx} value={idx}>
                P{idx + 1}
                {assignment.duration > 1 ? `–P${idx + assignment.duration}` : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Teacher
          <select
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className="h-8 px-2.5 border border-slate-300 rounded text-xs bg-white"
          >
            {problem.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          {assignment.kind === 'PRACTICAL' ? 'Laboratory' : 'Classroom'}
          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="h-8 px-2.5 border border-slate-300 rounded text-xs bg-white"
          >
            {candidateRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} (Cap {r.capacity})
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          disabled={conflicts.length > 0}
          onClick={() => onApply(updated)}
          className="h-8 px-3.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 rounded transition-colors whitespace-nowrap"
        >
          Apply Move
        </button>

        {onPinFixed && (
          <button
            type="button"
            disabled={conflicts.length > 0}
            onClick={() => onPinFixed({ ...updated, isFixed: true })}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded transition-colors whitespace-nowrap"
          >
            <Lock className="w-3 h-3" />
            Pin as Fixed Activity
          </button>
        )}
      </div>

      {conflicts.length > 0 && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {conflicts.map((m) => (
              <div key={m}>{m}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
