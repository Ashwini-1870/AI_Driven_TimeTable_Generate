import React, { useState } from 'react';
import { BookmarkCheck, FolderOpen, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import type {
  AcademicClass,
  ActivityKind,
  FixedActivity,
  Room,
  RoomKind,
  SolverProblemInput,
  Subject,
  Teacher,
} from '../engine/types.ts';
import type { AdminProfileEntry } from '../services/persistenceService.ts';

interface AcademicDataPanelProps {
  problem: SolverProblemInput;
  onChange: (next: SolverProblemInput) => void;
  onResetSample: () => void;
  savedProfiles?: AdminProfileEntry[];
  onSaveProfile?: (name: string) => Promise<void> | void;
  onLoadProfile?: (profile: AdminProfileEntry) => void;
  onDeleteProfile?: (id: string) => Promise<void> | void;
  savingProfile?: boolean;
}

type DataTab = 'CONFIG' | 'CLASSES' | 'SUBJECTS' | 'FACULTY' | 'ROOMS' | 'FIXED';

const DEFAULT_DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function defaultPeriodLabel(index: number): string {
  const startMinutes = 9 * 60 + 20 + index * 50;
  const endMinutes = startMinutes + 50;
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return `${fmt(startMinutes)} - ${fmt(endMinutes)}`;
}

export const AcademicDataPanel: React.FC<AcademicDataPanelProps> = ({
  problem,
  onChange,
  onResetSample,
  savedProfiles = [],
  onSaveProfile,
  onLoadProfile,
  onDeleteProfile,
  savingProfile = false,
}) => {
  const [activeTab, setActiveTab] = useState<DataTab>('CONFIG');
  const [profileName, setProfileName] = useState('');
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  const activeSemesterName =
    problem.semesters.find((s) => s.id === problem.semesterId)?.name ?? problem.semesterId;

  const updateScheduleDimensions = (nextDays: number, nextPeriods: number) => {
    const daysPerWeek = Math.max(1, Math.min(7, nextDays));
    const periodsPerDay = Math.max(2, Math.min(14, nextPeriods));

    const dayNames = Array.from({ length: daysPerWeek }, (_, idx) => {
      return problem.scheduleConfig.dayNames[idx] || DEFAULT_DAY_NAMES[idx] || `Day ${idx + 1}`;
    });

    const periodLabels = Array.from({ length: periodsPerDay }, (_, idx) => {
      return problem.scheduleConfig.periodLabels[idx] || defaultPeriodLabel(idx);
    });

    const blockedPeriods = problem.scheduleConfig.blockedPeriods.filter((p) => p >= 0 && p < periodsPerDay);
    const prohibitedBreakAfterPeriods = problem.scheduleConfig.prohibitedBreakAfterPeriods.filter(
      (p) => p >= 0 && p < periodsPerDay - 1,
    );

    const filterSlots = (slots: { day: number; period: number }[]) =>
      slots.filter((s) => s.day >= 0 && s.day < daysPerWeek && s.period >= 0 && s.period < periodsPerDay);

    onChange({
      ...problem,
      scheduleConfig: {
        ...problem.scheduleConfig,
        daysPerWeek,
        periodsPerDay,
        dayNames,
        periodLabels,
        blockedPeriods,
        prohibitedBreakAfterPeriods,
      },
      teachers: problem.teachers.map((t) => ({
        ...t,
        unavailableSlots: filterSlots(t.unavailableSlots),
      })),
      rooms: problem.rooms.map((r) => ({
        ...r,
        unavailableSlots: filterSlots(r.unavailableSlots),
      })),
      fixedActivities: problem.fixedActivities.filter(
        (fa) =>
          fa.day >= 0 &&
          fa.day < daysPerWeek &&
          fa.startPeriod >= 0 &&
          fa.startPeriod + fa.duration <= periodsPerDay,
      ),
    });
  };

  const updateDayName = (dayIdx: number, name: string) => {
    const dayNames = [...problem.scheduleConfig.dayNames];
    dayNames[dayIdx] = name;
    onChange({
      ...problem,
      scheduleConfig: { ...problem.scheduleConfig, dayNames },
    });
  };

  const updatePeriodLabel = (periodIdx: number, label: string) => {
    const periodLabels = [...problem.scheduleConfig.periodLabels];
    periodLabels[periodIdx] = label;
    onChange({
      ...problem,
      scheduleConfig: { ...problem.scheduleConfig, periodLabels },
    });
  };

  const toggleBreakAfter = (period: number) => {
    const current = problem.scheduleConfig.prohibitedBreakAfterPeriods;
    const next = current.includes(period)
      ? current.filter((p) => p !== period)
      : [...current, period].sort((a, b) => a - b);
    onChange({
      ...problem,
      scheduleConfig: { ...problem.scheduleConfig, prohibitedBreakAfterPeriods: next },
    });
  };

  const toggleBlockedPeriod = (period: number) => {
    const current = problem.scheduleConfig.blockedPeriods;
    const next = current.includes(period)
      ? current.filter((p) => p !== period)
      : [...current, period].sort((a, b) => a - b);
    onChange({
      ...problem,
      scheduleConfig: { ...problem.scheduleConfig, blockedPeriods: next },
    });
  };

  const toggleSelectedClass = (classId: string) => {
    const exists = problem.selectedClassIds.includes(classId);
    const nextIds = exists
      ? problem.selectedClassIds.filter((id) => id !== classId)
      : [...problem.selectedClassIds, classId];
    onChange({ ...problem, selectedClassIds: nextIds });
  };

  const updateClassStudentCount = (classId: string, count: number) => {
    onChange({
      ...problem,
      classes: problem.classes.map((c) =>
        c.id === classId ? { ...c, studentCount: Math.max(1, Math.floor(count || 1)) } : c,
      ),
    });
  };

  const toggleClassSubject = (classId: string, subjectId: string) => {
    onChange({
      ...problem,
      classes: problem.classes.map((c) => {
        if (c.id !== classId) return c;
        const exists = c.subjectIds.includes(subjectId);
        return {
          ...c,
          subjectIds: exists
            ? c.subjectIds.filter((sid) => sid !== subjectId)
            : [...c.subjectIds, subjectId],
        };
      }),
    });
  };

  const updateBatch = (classId: string, batchId: string, patch: { name?: string; studentCount?: number }) => {
    onChange({
      ...problem,
      classes: problem.classes.map((c) =>
        c.id === classId
          ? {
              ...c,
              batches: c.batches.map((b) =>
                b.id === batchId
                  ? {
                      ...b,
                      name: patch.name !== undefined ? patch.name : b.name,
                      studentCount:
                        patch.studentCount !== undefined
                          ? Math.max(1, Math.floor(patch.studentCount || 1))
                          : b.studentCount,
                    }
                  : b,
              ),
            }
          : c,
      ),
    });
  };

  const addBatchToClass = (cls: AcademicClass) => {
    const nextNum = cls.batches.length + 1;
    const batchId = `${cls.id}-B${nextNum}-${Date.now().toString(36).slice(-3)}`;
    onChange({
      ...problem,
      classes: problem.classes.map((c) =>
        c.id === cls.id
          ? {
              ...c,
              batches: [
                ...c.batches,
                {
                  id: batchId,
                  name: `${cls.name}-B${nextNum}`,
                  classId: cls.id,
                  studentCount: Math.max(15, Math.round(cls.studentCount / 3)),
                },
              ],
            }
          : c,
      ),
    });
  };

  const removeBatchFromClass = (classId: string, batchId: string) => {
    onChange({
      ...problem,
      classes: problem.classes.map((c) =>
        c.id === classId ? { ...c, batches: c.batches.filter((b) => b.id !== batchId) } : c,
      ),
      approvedMappings: problem.approvedMappings.filter((m) => m.batchId !== batchId),
      fixedActivities: problem.fixedActivities.filter((fa) => fa.batchId !== batchId),
    });
  };

  const addNewClass = (name: string, studentCount: number, batchCount: number) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const id = `CLS_${cleanName.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}_${Date.now().toString(36).slice(-4)}`;
    const deptId = problem.departments[0]?.id ?? 'DS';
    const perBatch = Math.max(10, Math.round(studentCount / Math.max(1, batchCount)));
    const batches = Array.from({ length: batchCount }, (_, idx) => ({
      id: `${id}_B${idx + 1}`,
      name: `${cleanName}-B${idx + 1}`,
      classId: id,
      studentCount: perBatch,
    }));
    const newClass: AcademicClass = {
      id,
      name: cleanName,
      departmentId: deptId,
      semesterId: problem.semesterId,
      studentCount,
      subjectIds: [],
      batches,
    };
    onChange({
      ...problem,
      classes: [...problem.classes, newClass],
      selectedClassIds: [...problem.selectedClassIds, id],
    });
  };

  const removeClass = (classId: string) => {
    onChange({
      ...problem,
      classes: problem.classes.filter((c) => c.id !== classId),
      selectedClassIds: problem.selectedClassIds.filter((id) => id !== classId),
      teachers: problem.teachers.map((t) => ({
        ...t,
        eligibleClassIds: t.eligibleClassIds.filter((cid) => cid !== classId),
      })),
      approvedMappings: problem.approvedMappings.filter((m) => m.classId !== classId),
      fixedActivities: problem.fixedActivities.filter((fa) => fa.classId !== classId),
    });
  };

  const updateSubject = (
    subjectId: string,
    patch: Partial<Pick<Subject, 'code' | 'name' | 'lecturePeriodsPerWeek' | 'practicalPeriodsPerWeek' | 'practicalBlockDuration' | 'requiredLabType'>>,
  ) => {
    onChange({
      ...problem,
      subjects: problem.subjects.map((s) => (s.id === subjectId ? { ...s, ...patch } : s)),
    });
  };

  const addSubject = (payload: {
    code: string;
    name: string;
    lecturePeriodsPerWeek: number;
    practicalPeriodsPerWeek: number;
    practicalBlockDuration: number;
    requiredLabType: string;
  }) => {
    const id = `SUB_${payload.code.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}_${Date.now().toString(36).slice(-4)}`;
    const newSubj: Subject = {
      id,
      code: payload.code.trim(),
      name: payload.name.trim(),
      departmentId: problem.departments[0]?.id ?? 'DS',
      semesterId: problem.semesterId,
      lecturePeriodsPerWeek: Math.max(0, payload.lecturePeriodsPerWeek),
      practicalPeriodsPerWeek: Math.max(0, payload.practicalPeriodsPerWeek),
      practicalBlockDuration: Math.max(1, payload.practicalBlockDuration),
      requiredLabType: payload.requiredLabType.trim() || undefined,
    };
    onChange({
      ...problem,
      subjects: [...problem.subjects, newSubj],
    });
  };

  const removeSubject = (subjectId: string) => {
    onChange({
      ...problem,
      subjects: problem.subjects.filter((s) => s.id !== subjectId),
      classes: problem.classes.map((c) => ({
        ...c,
        subjectIds: c.subjectIds.filter((sid) => sid !== subjectId),
      })),
      teachers: problem.teachers.map((t) => ({
        ...t,
        eligibleSubjectIds: t.eligibleSubjectIds.filter((sid) => sid !== subjectId),
      })),
      approvedMappings: problem.approvedMappings.filter((m) => m.subjectId !== subjectId),
      fixedActivities: problem.fixedActivities.filter((fa) => fa.subjectId !== subjectId),
    });
  };

  const updateTeacher = (
    teacherId: string,
    patch: Partial<Pick<Teacher, 'name' | 'maxWeeklyPeriods'>>,
  ) => {
    onChange({
      ...problem,
      teachers: problem.teachers.map((t) => (t.id === teacherId ? { ...t, ...patch } : t)),
    });
  };

  const toggleTeacherUnavailable = (teacherId: string, day: number, period: number) => {
    onChange({
      ...problem,
      teachers: problem.teachers.map((t) => {
        if (t.id !== teacherId) return t;
        const exists = t.unavailableSlots.some((u) => u.day === day && u.period === period);
        return {
          ...t,
          unavailableSlots: exists
            ? t.unavailableSlots.filter((u) => !(u.day === day && u.period === period))
            : [...t.unavailableSlots, { day, period }],
        };
      }),
    });
  };

  const toggleTeacherAssignment = (
    teacherId: string,
    classId: string,
    subjectId: string,
    batchId: string | null,
  ) => {
    const existing = problem.approvedMappings.find(
      (m) =>
        m.teacherId === teacherId &&
        m.classId === classId &&
        m.subjectId === subjectId &&
        (m.batchId ?? null) === batchId,
    );

    let nextMappings = existing
      ? problem.approvedMappings.filter((m) => m.id !== existing.id)
      : [
          ...problem.approvedMappings,
          {
            id: `MAP_${teacherId}_${classId}_${subjectId}_${batchId ?? 'ALL'}_${Date.now().toString(36).slice(-3)}`,
            teacherId,
            classId,
            subjectId,
            batchId,
          },
        ];

    const nextTeachers = problem.teachers.map((t) => {
      if (t.id !== teacherId) return t;
      const teacherMappings = nextMappings.filter((m) => m.teacherId === teacherId);
      const subjSet = new Set(t.eligibleSubjectIds);
      const clsSet = new Set(t.eligibleClassIds);
      if (!existing) {
        subjSet.add(subjectId);
        clsSet.add(classId);
      } else {
        if (!teacherMappings.some((m) => m.subjectId === subjectId)) subjSet.delete(subjectId);
        if (!teacherMappings.some((m) => m.classId === classId)) clsSet.delete(classId);
      }
      return {
        ...t,
        eligibleSubjectIds: [...subjSet],
        eligibleClassIds: [...clsSet],
      };
    });

    onChange({
      ...problem,
      approvedMappings: nextMappings,
      teachers: nextTeachers,
    });
  };

  const addTeacher = (name: string, maxWeeklyPeriods?: number) => {
    const clean = name.trim();
    if (!clean) return;
    const id = `TCH_${clean.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}_${Date.now().toString(36).slice(-4)}`;
    const newTeacher: Teacher = {
      id,
      name: clean,
      departmentId: problem.departments[0]?.id ?? 'DS',
      eligibleSubjectIds: [],
      eligibleClassIds: [],
      unavailableSlots: [],
      maxWeeklyPeriods,
    };
    onChange({
      ...problem,
      teachers: [...problem.teachers, newTeacher],
    });
  };

  const removeTeacher = (teacherId: string) => {
    onChange({
      ...problem,
      teachers: problem.teachers.filter((t) => t.id !== teacherId),
      approvedMappings: problem.approvedMappings.filter((m) => m.teacherId !== teacherId),
      fixedActivities: problem.fixedActivities.filter((fa) => fa.teacherId !== teacherId),
    });
  };

  const updateRoom = (
    roomId: string,
    patch: Partial<Pick<Room, 'name' | 'kind' | 'capacity' | 'labTypes'>>,
  ) => {
    onChange({
      ...problem,
      rooms: problem.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)),
    });
  };

  const toggleRoomUnavailable = (roomId: string, day: number, period: number) => {
    onChange({
      ...problem,
      rooms: problem.rooms.map((r) => {
        if (r.id !== roomId) return r;
        const exists = r.unavailableSlots.some((u) => u.day === day && u.period === period);
        return {
          ...r,
          unavailableSlots: exists
            ? r.unavailableSlots.filter((u) => !(u.day === day && u.period === period))
            : [...r.unavailableSlots, { day, period }],
        };
      }),
    });
  };

  const addRoom = (name: string, kind: RoomKind, capacity: number, labTypesText: string) => {
    const clean = name.trim();
    if (!clean) return;
    const id = `RM_${clean.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase()}_${Date.now().toString(36).slice(-4)}`;
    const labTypes =
      kind === 'LAB'
        ? labTypesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    const newRoom: Room = {
      id,
      name: clean,
      departmentId: problem.departments[0]?.id ?? 'DS',
      kind,
      capacity: Math.max(1, capacity),
      labTypes: labTypes && labTypes.length > 0 ? labTypes : undefined,
      unavailableSlots: [],
    };
    onChange({
      ...problem,
      rooms: [...problem.rooms, newRoom],
    });
  };

  const removeRoom = (roomId: string) => {
    onChange({
      ...problem,
      rooms: problem.rooms.filter((r) => r.id !== roomId),
      fixedActivities: problem.fixedActivities.filter((fa) => fa.roomId !== roomId),
    });
  };

  const removeFixedActivity = (id: string) => {
    onChange({
      ...problem,
      fixedActivities: problem.fixedActivities.filter((f) => f.id !== id),
    });
  };

  const addFixedActivity = (fa: FixedActivity) => {
    onChange({
      ...problem,
      fixedActivities: [...problem.fixedActivities, fa],
    });
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveProfile) return;
    const label = profileName.trim() || `${activeSemesterName} Custom Setup`;
    await onSaveProfile(label);
    setProfileName('');
    setProfileFeedback(`Saved configuration "${label}".`);
    window.setTimeout(() => setProfileFeedback(null), 3500);
  };

  return (
    <div className="space-y-4">
      {/* Top Admin Control Header & Saved Configurations */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'CONFIG', label: 'Bell & Breaks' },
                { id: 'CLASSES', label: 'Classes & Batches' },
                { id: 'SUBJECTS', label: 'Subjects & Load' },
                { id: 'FACULTY', label: 'Faculty & Mapping' },
                { id: 'ROOMS', label: 'Rooms & Labs' },
                { id: 'FIXED', label: 'Fixed Slots' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onResetSample}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Institutional Dataset
          </button>
        </div>

        {/* Saved Configuration Presets Bar */}
        {onSaveProfile && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <form onSubmit={(e) => void handleSavePreset(e)} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Config name (e.g., 6-Day Lab Split)"
                maxLength={120}
                className="h-8 px-2.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 w-60"
              />
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {savingProfile ? 'Saving...' : 'Save Admin Config'}
              </button>
              {profileFeedback && (
                <span className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1">
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  {profileFeedback}
                </span>
              )}
            </form>

            {savedProfiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 whitespace-nowrap">Saved Configs:</span>
                {savedProfiles.slice(0, 4).map((prof) => (
                  <div
                    key={prof.id}
                    className="inline-flex items-center border border-slate-200 rounded-md bg-slate-50 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => onLoadProfile?.(prof)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                    >
                      <FolderOpen className="w-3 h-3 text-slate-500" />
                      {prof.name}
                    </button>
                    {onDeleteProfile && (
                      <button
                        type="button"
                        onClick={() => void onDeleteProfile(prof.id)}
                        aria-label={`Delete saved config ${prof.name}`}
                        className="px-1.5 py-1 text-slate-400 hover:text-red-600 hover:bg-red-50 border-l border-slate-200"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: BELL SCHEDULE, DAYS & BREAKS */}
      {activeTab === 'CONFIG' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Institutional Bell Schedule & Working Days
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize working days, total periods per day, exact period timings, recess slots, and break boundaries.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                  Days / Week
                  <select
                    value={problem.scheduleConfig.daysPerWeek}
                    onChange={(e) =>
                      updateScheduleDimensions(
                        Number(e.target.value),
                        problem.scheduleConfig.periodsPerDay,
                      )
                    }
                    className="h-9 px-3 border border-slate-300 rounded-md text-sm font-mono tabular-nums bg-white text-slate-900"
                  >
                    {[5, 6, 4, 7].map((d) => (
                      <option key={d} value={d}>
                        {d} Days ({d === 5 ? 'Mon–Fri' : d === 6 ? 'Mon–Sat' : `1–${d}`})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                  <span>Periods / Day</span>
                  <div className="inline-flex items-center border border-slate-300 rounded-md overflow-hidden bg-white h-9">
                    <button
                      type="button"
                      onClick={() =>
                        updateScheduleDimensions(
                          problem.scheduleConfig.daysPerWeek,
                          problem.scheduleConfig.periodsPerDay - 1,
                        )
                      }
                      disabled={problem.scheduleConfig.periodsPerDay <= 2}
                      className="px-3 h-full text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 border-r border-slate-200"
                    >
                      −
                    </button>
                    <span className="px-3 font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {problem.scheduleConfig.periodsPerDay}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateScheduleDimensions(
                          problem.scheduleConfig.daysPerWeek,
                          problem.scheduleConfig.periodsPerDay + 1,
                        )
                      }
                      disabled={problem.scheduleConfig.periodsPerDay >= 14}
                      className="px-3 h-full text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 border-l border-slate-200"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Editable Day Names */}
            <div className="border-t border-slate-200 pt-5">
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Working Day Labels</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {Array.from({ length: problem.scheduleConfig.daysPerWeek }, (_, dayIdx) => (
                  <label key={dayIdx} className="flex flex-col gap-1 text-[11px] text-slate-500">
                    Day {dayIdx + 1}
                    <input
                      type="text"
                      value={problem.scheduleConfig.dayNames[dayIdx] ?? ''}
                      onChange={(e) => updateDayName(dayIdx, e.target.value)}
                      maxLength={24}
                      className="h-8 px-2.5 text-xs font-medium text-slate-900 border border-slate-300 rounded bg-white"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Editable Period Time Labels + Blocked Recess Toggles + Break Boundary Toggles */}
            <div className="border-t border-slate-200 pt-5">
              <h4 className="text-xs font-semibold text-slate-700 mb-1">
                Period Timings, Recess Slots & Break Boundaries
              </h4>
              <p className="text-xs text-slate-500 mb-3">
                Edit each slot&apos;s clock timing, mark dedicated Lunch / Recess periods (no classes scheduled), or add a short break boundary between consecutive periods so 2-hour labs cannot cross it.
              </p>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2 px-3 w-20">Slot</th>
                      <th className="py-2 px-3">Clock Time Range</th>
                      <th className="py-2 px-3">Dedicated Recess / Lunch Block</th>
                      <th className="py-2 px-3">Short Break After This Period</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {Array.from({ length: problem.scheduleConfig.periodsPerDay }, (_, p) => {
                      const isBlocked = problem.scheduleConfig.blockedPeriods.includes(p);
                      const hasBreakAfter = problem.scheduleConfig.prohibitedBreakAfterPeriods.includes(p);
                      const isLast = p === problem.scheduleConfig.periodsPerDay - 1;

                      return (
                        <tr key={p} className={isBlocked ? 'bg-slate-100/70' : 'bg-white'}>
                          <td className="py-2 px-3 font-mono tabular-nums font-semibold text-slate-900">
                            P{p + 1}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={problem.scheduleConfig.periodLabels[p] ?? ''}
                              onChange={(e) => updatePeriodLabel(p, e.target.value)}
                              placeholder="e.g. 09:20 - 10:10"
                              maxLength={40}
                              className="h-8 px-2.5 w-48 font-mono tabular-nums text-xs border border-slate-300 rounded bg-white text-slate-900"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => toggleBlockedPeriod(p)}
                              className={`px-3 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                                isBlocked
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {isBlocked ? 'Blocked (Lunch / Recess)' : 'Active Teaching Slot'}
                            </button>
                          </td>
                          <td className="py-2 px-3">
                            {isLast ? (
                              <span className="text-xs text-slate-400">End of college day</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleBreakAfter(p)}
                                className={`px-3 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                                  hasBreakAfter
                                    ? 'bg-amber-700 text-white border-amber-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {hasBreakAfter
                                  ? `Break after P${p + 1} (Labs split forbidden)`
                                  : `Continuous into P${p + 2}`}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CLASSES, BATCHES & SCOPE */}
      {activeTab === 'CLASSES' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Global Generation Scope ({problem.selectedClassIds.length} of {problem.classes.length} selected)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Adjust class strength, practical batches, assigned subjects, or add new divisions.
                </p>
              </div>
              <select
                aria-label="Active Academic Semester"
                value={problem.semesterId}
                onChange={(e) => onChange({ ...problem, semesterId: e.target.value })}
                className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900"
              >
                {problem.semesters.map((sem) => (
                  <option key={sem.id} value={sem.id}>
                    {sem.name} ({sem.academicYear})
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-slate-200">
              {problem.classes.map((cls) => {
                const selected = problem.selectedClassIds.includes(cls.id);
                return (
                  <div key={cls.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleSelectedClass(cls.id)}
                          aria-label={`Include ${cls.name}`}
                          className="w-4 h-4 rounded border-slate-300 text-blue-700"
                        />
                        <span className="text-sm font-semibold text-slate-900">{cls.name}</span>
                        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                          Students
                          <input
                            type="number"
                            min={1}
                            max={400}
                            value={cls.studentCount}
                            onChange={(e) => updateClassStudentCount(cls.id, Number(e.target.value))}
                            className="w-16 h-7 px-2 text-right font-mono tabular-nums border border-slate-300 rounded text-xs"
                          />
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => addBatchToClass(cls)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded"
                        >
                          <Plus className="w-3 h-3" />
                          Add Batch
                        </button>
                        <button
                          type="button"
                          onClick={() => removeClass(cls.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>

                    {/* Batches */}
                    <div className="flex flex-wrap items-center gap-2 pl-7">
                      <span className="text-xs text-slate-500">Batches:</span>
                      {cls.batches.map((b) => (
                        <div
                          key={b.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 border border-slate-200 rounded bg-slate-50 text-xs"
                        >
                          <input
                            type="text"
                            value={b.name}
                            onChange={(e) => updateBatch(cls.id, b.id, { name: e.target.value })}
                            className="w-24 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs font-medium"
                          />
                          <input
                            type="number"
                            min={1}
                            max={200}
                            value={b.studentCount}
                            onChange={(e) =>
                              updateBatch(cls.id, b.id, { studentCount: Number(e.target.value) })
                            }
                            className="w-12 bg-white border border-slate-200 rounded px-1 py-0.5 text-right font-mono tabular-nums text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => removeBatchFromClass(cls.id, b.id)}
                            aria-label={`Remove batch ${b.name}`}
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Subject Selection */}
                    <div className="flex flex-wrap items-center gap-1.5 pl-7">
                      <span className="text-xs text-slate-500 mr-1">Subjects:</span>
                      {problem.subjects.map((sub) => {
                        const active = cls.subjectIds.includes(sub.id);
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => toggleClassSubject(cls.id, sub.id)}
                            className={`px-2 py-0.5 text-[11px] rounded border transition-colors ${
                              active
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {sub.code}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <NewClassForm onAdd={addNewClass} />
        </div>
      )}

      {/* TAB 3: SUBJECTS & WORKLOAD */}
      {activeTab === 'SUBJECTS' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Subject Name</th>
                  <th className="py-2.5 px-3">Required Lab Type</th>
                  <th className="py-2.5 px-3 text-right">Lectures / Wk</th>
                  <th className="py-2.5 px-3 text-right">Practicals / Wk</th>
                  <th className="py-2.5 px-3 text-right">Block Size</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {problem.subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={sub.code}
                        onChange={(e) => updateSubject(sub.id, { code: e.target.value })}
                        className="w-28 h-8 px-2 font-mono text-xs font-medium border border-slate-300 rounded bg-white"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={sub.name}
                        onChange={(e) => updateSubject(sub.id, { name: e.target.value })}
                        className="w-full min-w-[180px] h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={sub.requiredLabType ?? ''}
                        placeholder="Any / None"
                        onChange={(e) =>
                          updateSubject(sub.id, {
                            requiredLabType: e.target.value.trim() || undefined,
                          })
                        }
                        className="w-32 h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={15}
                        value={sub.lecturePeriodsPerWeek}
                        onChange={(e) =>
                          updateSubject(sub.id, {
                            lecturePeriodsPerWeek: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-16 h-8 px-2 text-right font-mono tabular-nums border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={12}
                        value={sub.practicalPeriodsPerWeek}
                        onChange={(e) =>
                          updateSubject(sub.id, {
                            practicalPeriodsPerWeek: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                          })
                        }
                        className="w-16 h-8 px-2 text-right font-mono tabular-nums border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        min={1}
                        max={4}
                        value={sub.practicalBlockDuration}
                        onChange={(e) =>
                          updateSubject(sub.id, {
                            practicalBlockDuration: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                          })
                        }
                        className="w-16 h-8 px-2 text-right font-mono tabular-nums border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => removeSubject(sub.id)}
                        aria-label={`Remove subject ${sub.code}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-700 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <NewSubjectForm onAdd={addSubject} />
        </div>
      )}

      {/* TAB 4: FACULTY AVAILABILITY & LOAD */}
      {activeTab === 'FACULTY' && (
        <div className="space-y-4">
          <NewTeacherForm onAdd={addTeacher} />

          {problem.teachers.map((t) => {
            const teacherMappings = problem.approvedMappings.filter((m) => m.teacherId === t.id);
            return (
              <div key={t.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={t.name}
                      onChange={(e) => updateTeacher(t.id, { name: e.target.value })}
                      className="h-8 px-2.5 text-sm font-semibold text-slate-900 border border-slate-300 rounded bg-white w-64"
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                      Max Weekly Periods
                      <input
                        type="number"
                        min={0}
                        max={60}
                        placeholder="Auto"
                        value={t.maxWeeklyPeriods ?? ''}
                        onChange={(e) =>
                          updateTeacher(t.id, {
                            maxWeeklyPeriods:
                              e.target.value === ''
                                ? undefined
                                : Math.max(0, Math.floor(Number(e.target.value))),
                          })
                        }
                        className="w-16 h-8 px-2 text-right font-mono tabular-nums border border-slate-300 rounded text-xs"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeTeacher(t.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove Faculty
                  </button>
                </div>

                <div className="text-xs text-slate-500">
                  <span>{teacherMappings.length} approved class/batch mappings</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>
                    Subjects:{' '}
                    {t.eligibleSubjectIds
                      .map((sid) => problem.subjects.find((s) => s.id === sid)?.code ?? sid)
                      .join(', ') || 'None mapped'}
                  </span>
                </div>

                {/* Quick Assign Class+Subject+Batch */}
                <TeacherMappingAdder
                  problem={problem}
                  teacher={t}
                  onToggleMapping={(classId, subjectId, batchId) =>
                    toggleTeacherAssignment(t.id, classId, subjectId, batchId)
                  }
                />

                {/* Availability Matrix */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2">
                  {Array.from({ length: problem.scheduleConfig.daysPerWeek }, (_, day) => (
                    <div key={day} className="border border-slate-200 rounded p-2">
                      <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                        {problem.scheduleConfig.dayNames[day]}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {Array.from({ length: problem.scheduleConfig.periodsPerDay }, (_, period) => {
                          const isBlocked = problem.scheduleConfig.blockedPeriods.includes(period);
                          const isUnavail = t.unavailableSlots.some(
                            (u) => u.day === day && u.period === period,
                          );
                          return (
                            <button
                              key={period}
                              type="button"
                              disabled={isBlocked}
                              onClick={() => toggleTeacherUnavailable(t.id, day, period)}
                              className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors ${
                                isBlocked
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : isUnavail
                                    ? 'bg-red-50 text-red-700 border-red-300 font-semibold'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                              }`}
                            >
                              P{period + 1}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 5: ROOMS & LABS */}
      {activeTab === 'ROOMS' && (
        <div className="space-y-4">
          <NewRoomForm onAdd={addRoom} />

          {problem.rooms.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={r.name}
                    onChange={(e) => updateRoom(r.id, { name: e.target.value })}
                    className="h-8 px-2.5 text-sm font-semibold text-slate-900 border border-slate-300 rounded bg-white w-44"
                  />
                  <select
                    value={r.kind}
                    onChange={(e) => updateRoom(r.id, { kind: e.target.value as RoomKind })}
                    className="h-8 px-2 text-xs border border-slate-300 rounded bg-white text-slate-800"
                  >
                    <option value="CLASSROOM">Classroom</option>
                    <option value="LAB">Laboratory</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    Capacity
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={r.capacity}
                      onChange={(e) =>
                        updateRoom(r.id, { capacity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })
                      }
                      className="w-16 h-8 px-2 text-right font-mono tabular-nums border border-slate-300 rounded text-xs"
                    />
                  </label>
                  {r.kind === 'LAB' && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                      Lab Tags
                      <input
                        type="text"
                        value={(r.labTypes ?? []).join(', ')}
                        placeholder="e.g. COMPUTING, DS"
                        onChange={(e) => {
                          const list = e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          updateRoom(r.id, { labTypes: list.length > 0 ? list : undefined });
                        }}
                        className="w-40 h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                      />
                    </label>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => removeRoom(r.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2">
                {Array.from({ length: problem.scheduleConfig.daysPerWeek }, (_, day) => (
                  <div key={day} className="border border-slate-200 rounded p-2">
                    <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                      {problem.scheduleConfig.dayNames[day]}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {Array.from({ length: problem.scheduleConfig.periodsPerDay }, (_, period) => {
                        const isBlocked = problem.scheduleConfig.blockedPeriods.includes(period);
                        const isUnavail = r.unavailableSlots.some(
                          (u) => u.day === day && u.period === period,
                        );
                        return (
                          <button
                            key={period}
                            type="button"
                            disabled={isBlocked}
                            onClick={() => toggleRoomUnavailable(r.id, day, period)}
                            className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded border transition-colors ${
                              isBlocked
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                : isUnavail
                                  ? 'bg-red-50 text-red-700 border-red-300 font-semibold'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            P{period + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 6: FIXED ACTIVITIES */}
      {activeTab === 'FIXED' && (
        <FixedActivitiesEditor
          problem={problem}
          onAdd={addFixedActivity}
          onRemove={removeFixedActivity}
        />
      )}
    </div>
  );
};

const NewClassForm: React.FC<{ onAdd: (name: string, students: number, batches: number) => void }> = ({
  onAdd,
}) => {
  const [name, setName] = useState('');
  const [students, setStudents] = useState(60);
  const [batches, setBatches] = useState(3);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name, students, batches);
    setName('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3"
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        New Class / Division Name
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. TY-DS-C"
          className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white w-44"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Students
        <input
          type="number"
          min={1}
          max={400}
          value={students}
          onChange={(e) => setStudents(Number(e.target.value))}
          className="h-9 px-2.5 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-24"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Practical Batches
        <input
          type="number"
          min={0}
          max={6}
          value={batches}
          onChange={(e) => setBatches(Number(e.target.value))}
          className="h-9 px-2.5 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-28"
        />
      </label>
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Class
      </button>
    </form>
  );
};

const NewSubjectForm: React.FC<{
  onAdd: (payload: {
    code: string;
    name: string;
    lecturePeriodsPerWeek: number;
    practicalPeriodsPerWeek: number;
    practicalBlockDuration: number;
    requiredLabType: string;
  }) => void;
}> = ({ onAdd }) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [lectures, setLectures] = useState(3);
  const [practicals, setPracticals] = useState(2);
  const [blockDuration, setBlockDuration] = useState(2);
  const [labType, setLabType] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    onAdd({
      code,
      name,
      lecturePeriodsPerWeek: lectures,
      practicalPeriodsPerWeek: practicals,
      practicalBlockDuration: blockDuration,
      requiredLabType: labType,
    });
    setCode('');
    setName('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3"
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Code
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="DS401"
          className="h-9 px-2.5 border border-slate-300 rounded text-sm font-mono bg-white w-28"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Subject Name
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Deep Learning"
          className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white w-56"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Lectures/Wk
        <input
          type="number"
          min={0}
          max={15}
          value={lectures}
          onChange={(e) => setLectures(Number(e.target.value))}
          className="h-9 px-2 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-20"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Practicals/Wk
        <input
          type="number"
          min={0}
          max={12}
          value={practicals}
          onChange={(e) => setPracticals(Number(e.target.value))}
          className="h-9 px-2 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-24"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Block Hrs
        <input
          type="number"
          min={1}
          max={4}
          value={blockDuration}
          onChange={(e) => setBlockDuration(Number(e.target.value))}
          className="h-9 px-2 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-20"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Lab Tag (optional)
        <input
          type="text"
          value={labType}
          onChange={(e) => setLabType(e.target.value)}
          placeholder="DS-LAB"
          className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white w-28"
        />
      </label>
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Subject
      </button>
    </form>
  );
};

const NewTeacherForm: React.FC<{ onAdd: (name: string, maxWeekly?: number) => void }> = ({
  onAdd,
}) => {
  const [name, setName] = useState('');
  const [maxWeekly, setMaxWeekly] = useState<string>('20');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name, maxWeekly === '' ? undefined : Number(maxWeekly));
    setName('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3"
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Faculty Name
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Prof. A. K. Sharma"
          className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white w-60"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Max Weekly Load
        <input
          type="number"
          min={1}
          max={50}
          value={maxWeekly}
          onChange={(e) => setMaxWeekly(e.target.value)}
          className="h-9 px-2.5 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-28"
        />
      </label>
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Faculty
      </button>
    </form>
  );
};

const TeacherMappingAdder: React.FC<{
  problem: SolverProblemInput;
  teacher: Teacher;
  onToggleMapping: (classId: string, subjectId: string, batchId: string | null) => void;
}> = ({ problem, teacher, onToggleMapping }) => {
  const [classId, setClassId] = useState(problem.classes[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState(problem.subjects[0]?.id ?? '');
  const [batchId, setBatchId] = useState<string>('');

  const cls = problem.classes.find((c) => c.id === classId);
  const myMappings = problem.approvedMappings.filter((m) => m.teacherId === teacher.id);

  return (
    <div className="bg-slate-50 border border-slate-200 rounded p-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-slate-600">Assign Load:</span>
        <select
          value={classId}
          onChange={(e) => {
            setClassId(e.target.value);
            setBatchId('');
          }}
          className="h-7 px-2 text-xs border border-slate-300 rounded bg-white"
        >
          {problem.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="h-7 px-2 text-xs border border-slate-300 rounded bg-white"
        >
          {problem.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code} · {s.name}
            </option>
          ))}
        </select>
        <select
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          className="h-7 px-2 text-xs border border-slate-300 rounded bg-white"
        >
          <option value="">Full Division (Lecture)</option>
          {(cls?.batches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              Batch: {b.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onToggleMapping(classId, subjectId, batchId || null)}
          className="h-7 px-2.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded whitespace-nowrap"
        >
          Toggle Mapping
        </button>
      </div>

      {myMappings.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {myMappings.map((m) => {
            const c = problem.classes.find((x) => x.id === m.classId);
            const s = problem.subjects.find((x) => x.id === m.subjectId);
            const b = c?.batches.find((x) => x.id === m.batchId);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onToggleMapping(m.classId, m.subjectId, m.batchId ?? null)}
                title="Click to remove mapping"
                className="px-2 py-0.5 text-[11px] bg-white border border-slate-300 hover:border-red-300 hover:text-red-700 rounded text-slate-700"
              >
                {c?.name ?? m.classId} · {s?.code ?? m.subjectId} · {b ? b.name : 'Lecture'} ×
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const NewRoomForm: React.FC<{
  onAdd: (name: string, kind: RoomKind, capacity: number, labTypes: string) => void;
}> = ({ onAdd }) => {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RoomKind>('CLASSROOM');
  const [capacity, setCapacity] = useState(70);
  const [labTypes, setLabTypes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name, kind, capacity, labTypes);
    setName('');
    setLabTypes('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3"
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Room / Lab Name
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Room 107 or DS-LAB-3"
          className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white w-48"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Type
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as RoomKind)}
          className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
        >
          <option value="CLASSROOM">Classroom</option>
          <option value="LAB">Laboratory</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
        Capacity
        <input
          type="number"
          min={1}
          max={500}
          value={capacity}
          onChange={(e) => setCapacity(Number(e.target.value))}
          className="h-9 px-2.5 border border-slate-300 rounded text-sm font-mono tabular-nums bg-white w-24"
        />
      </label>
      {kind === 'LAB' && (
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Lab Tags (comma separated)
          <input
            type="text"
            value={labTypes}
            onChange={(e) => setLabTypes(e.target.value)}
            placeholder="COMPUTING, DS"
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white w-44"
          />
        </label>
      )}
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Room / Lab
      </button>
    </form>
  );
};

const FixedActivitiesEditor: React.FC<{
  problem: SolverProblemInput;
  onAdd: (fa: FixedActivity) => void;
  onRemove: (id: string) => void;
}> = ({ problem, onAdd, onRemove }) => {
  const [classId, setClassId] = useState(problem.classes[0]?.id ?? '');
  const [kind, setKind] = useState<ActivityKind>('LECTURE');
  const [batchId, setBatchId] = useState<string>('');
  const [subjectId, setSubjectId] = useState(problem.subjects[0]?.id ?? '');
  const [teacherId, setTeacherId] = useState(problem.teachers[0]?.id ?? '');
  const [roomId, setRoomId] = useState(problem.rooms[0]?.id ?? '');
  const [day, setDay] = useState(0);
  const [startPeriod, setStartPeriod] = useState(0);

  const selectedClass = problem.classes.find((c) => c.id === classId);
  const selectedSubject = problem.subjects.find((s) => s.id === subjectId);
  const filteredRooms = problem.rooms.filter((r) =>
    kind === 'PRACTICAL' ? r.kind === 'LAB' : r.kind === 'CLASSROOM',
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const duration =
      kind === 'PRACTICAL' ? Math.max(1, selectedSubject?.practicalBlockDuration ?? 2) : 1;
    const effectiveRoom =
      filteredRooms.find((r) => r.id === roomId)?.id ?? filteredRooms[0]?.id ?? roomId;

    onAdd({
      id: `fix-${Date.now()}`,
      semesterId: problem.semesterId,
      classId,
      batchId: kind === 'PRACTICAL' ? batchId || selectedClass?.batches[0]?.id || null : null,
      subjectId,
      teacherId,
      roomId: effectiveRoom,
      kind,
      day,
      startPeriod,
      duration,
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Fixed Academic Activities</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pre-pinned lecture or practical slots enforced as singleton CSP variables before backtracking begins.
          </p>
        </div>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Class / Batch</th>
              <th className="py-2.5 px-4">Subject</th>
              <th className="py-2.5 px-4">Teacher</th>
              <th className="py-2.5 px-4">Room / Lab</th>
              <th className="py-2.5 px-4">Slot</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {problem.fixedActivities.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                  No fixed activities defined.
                </td>
              </tr>
            ) : (
              problem.fixedActivities.map((fa) => {
                const cls = problem.classes.find((c) => c.id === fa.classId);
                const batch = cls?.batches.find((b) => b.id === fa.batchId);
                const subj = problem.subjects.find((s) => s.id === fa.subjectId);
                const tch = problem.teachers.find((t) => t.id === fa.teacherId);
                const rm = problem.rooms.find((r) => r.id === fa.roomId);
                return (
                  <tr key={fa.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {cls?.name ?? fa.classId}
                      {batch ? ` · ${batch.name}` : ' · Full Division'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {subj?.code ?? fa.subjectId} ({fa.kind === 'PRACTICAL' ? 'Lab' : 'Lecture'})
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{tch?.name ?? fa.teacherId}</td>
                    <td className="py-2.5 px-4 text-slate-700">{rm?.name ?? fa.roomId}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                      {problem.scheduleConfig.dayNames[fa.day]} · P{fa.startPeriod + 1} ({fa.duration}p)
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onRemove(fa.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3"
      >
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Activity Type
          <select
            value={kind}
            onChange={(e) => {
              const nextKind = e.target.value as ActivityKind;
              setKind(nextKind);
              if (nextKind === 'PRACTICAL') {
                setBatchId(selectedClass?.batches[0]?.id ?? '');
                const firstLab = problem.rooms.find((r) => r.kind === 'LAB');
                if (firstLab) setRoomId(firstLab.id);
              } else {
                setBatchId('');
                const firstRoom = problem.rooms.find((r) => r.kind === 'CLASSROOM');
                if (firstRoom) setRoomId(firstRoom.id);
              }
            }}
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            <option value="LECTURE">Lecture (1p)</option>
            <option value="PRACTICAL">Practical Lab Block</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Class
          <select
            value={classId}
            onChange={(e) => {
              const cid = e.target.value;
              setClassId(cid);
              const nextCls = problem.classes.find((c) => c.id === cid);
              setBatchId(nextCls?.batches[0]?.id ?? '');
            }}
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            {problem.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        {kind === 'PRACTICAL' && (
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
            Batch
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
            >
              {(selectedClass?.batches ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Subject
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            {problem.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Teacher
          <select
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            {problem.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          {kind === 'PRACTICAL' ? 'Laboratory' : 'Classroom'}
          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            {filteredRooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
          Day
          <select
            value={day}
            onChange={(e) => setDay(Number(e.target.value))}
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            {problem.scheduleConfig.dayNames.map((name, idx) => (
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
            className="h-9 px-2.5 border border-slate-300 rounded text-sm bg-white"
          >
            {Array.from({ length: problem.scheduleConfig.periodsPerDay }, (_, idx) => (
              <option key={idx} value={idx}>
                P{idx + 1}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Pin Fixed Activity
        </button>
      </form>
    </div>
  );
};
