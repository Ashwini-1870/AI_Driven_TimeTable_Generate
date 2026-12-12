import React, { useMemo, useState } from 'react';
import {
  Cloud,
  Download,
  Edit3,
  FileArchive,
  History,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ScheduledAssignment, SolverProblemInput } from '../engine/types.ts';
import type { TimetableHistoryEntry } from '../services/persistenceService.ts';
import {
  buildMasterCsv,
  downloadAllTimetablesZip,
  triggerBlobDownload,
} from '../utils/timetableExport.ts';

interface HistoryPanelProps {
  entries: TimetableHistoryEntry[];
  loading: boolean;
  user: User | null;
  localUnsyncedCount: number;
  hasActiveFeasible: boolean;
  activeProblem: SolverProblemInput | null;
  activeAssignments: ScheduledAssignment[];
  onSaveCurrent: (title: string, notes: string) => Promise<void>;
  onRestoreEntry: (entry: TimetableHistoryEntry) => void;
  onUpdateEntryMeta: (entry: TimetableHistoryEntry, title: string, notes: string) => Promise<void>;
  onDeleteEntry: (entry: TimetableHistoryEntry) => Promise<void>;
  onSyncLocalToCloud: () => Promise<void>;
  onSignIn: () => Promise<void>;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  entries,
  loading,
  user,
  localUnsyncedCount,
  hasActiveFeasible,
  activeProblem,
  onSaveCurrent,
  onRestoreEntry,
  onUpdateEntryMeta,
  onDeleteEntry,
  onSyncLocalToCloud,
  onSignIn,
}) => {
  const [search, setSearch] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const activeSemesterName =
    activeProblem?.semesters.find((s) => s.id === activeProblem.semesterId)?.name ??
    activeProblem?.semesterId ??
    'DS Department';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.semesterName.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q),
    );
  }, [entries, search]);

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasActiveFeasible || saving) return;
    setSaving(true);
    try {
      const title =
        newTitle.trim() ||
        `${activeSemesterName} · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
      await onSaveCurrent(title, newNotes.trim());
      setNewTitle('');
      setNewNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCsv = (entry: TimetableHistoryEntry) => {
    const csv = buildMasterCsv(entry.problem, entry.assignments);
    const slug = entry.title.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'timetable';
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${slug}.csv`);
  };

  return (
    <div className="space-y-4">
      {/* Cloud Sync Banner & Save Current Snapshot */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Saved Timetable History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {user
                ? `Cloud sync active for ${user.email ?? user.displayName ?? 'signed-in administrator'}. Restore, rename, or export any historical timetable.`
                : 'Currently storing history in browser storage. Sign in with Google to sync saved timetables and admin presets across devices.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user && localUnsyncedCount > 0 && (
              <button
                type="button"
                onClick={() => void onSyncLocalToCloud()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Sync {localUnsyncedCount} Local Entry to Cloud
              </button>
            )}
            {!user && (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" />
                Sign In with Google for Cloud Sync
              </button>
            )}
          </div>
        </div>

        {/* Save Active Feasible Timetable */}
        <form
          onSubmit={(e) => void handleSaveSubmit(e)}
          className="pt-4 border-t border-slate-100 flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700 flex-1 min-w-[200px]">
            Snapshot Title
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={`${activeSemesterName} · Revision 1`}
              maxLength={160}
              disabled={!hasActiveFeasible}
              className="h-9 px-3 text-sm border border-slate-300 rounded-md bg-white text-slate-900 disabled:bg-slate-50"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-700 flex-1 min-w-[220px]">
            Admin Notes (Optional)
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="e.g. Adjusted lunch recess and TY-DS-B labs"
              maxLength={1000}
              disabled={!hasActiveFeasible}
              className="h-9 px-3 text-sm border border-slate-300 rounded-md bg-white text-slate-900 disabled:bg-slate-50"
            />
          </label>
          <button
            type="submit"
            disabled={!hasActiveFeasible || saving}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Current Timetable'}
          </button>
        </form>
        {!hasActiveFeasible && (
          <div className="text-xs text-slate-500">
            Generate a feasible timetable first to save a new snapshot to history.
          </div>
        )}
      </div>

      {/* Filter & List */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-900">
            Archived Runs ({filtered.length})
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, semester, notes..."
              className="h-8 pl-8 pr-3 text-xs border border-slate-300 rounded-md bg-white text-slate-900 w-64"
            />
          </div>
        </div>

        {loading ? (
          <div className="divide-y divide-slate-200">
            {[1, 2, 3].map((row) => (
              <div key={row} className="p-4 animate-pulse flex justify-between items-center">
                <div className="space-y-2">
                  <div className="h-4 w-56 bg-slate-200 rounded" />
                  <div className="h-3 w-80 bg-slate-100 rounded" />
                </div>
                <div className="h-8 w-36 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-7 h-7 text-slate-300 mx-auto" strokeWidth={1.5} />
            <div className="text-sm font-medium text-slate-800">No saved timetables yet</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Generate a timetable and click &ldquo;Save to History&rdquo; to keep previous revisions with their exact break timings, classrooms, and schedules.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filtered.map((entry) => {
              const isEditing = editingId === entry.id;
              return (
                <div key={entry.id} className="p-4 hover:bg-slate-50/70 transition-colors">
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-3">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          maxLength={160}
                          className="h-8 px-2.5 text-sm font-medium border border-slate-300 rounded flex-1 min-w-[200px] bg-white"
                        />
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          maxLength={1000}
                          placeholder="Notes..."
                          className="h-8 px-2.5 text-sm border border-slate-300 rounded flex-1 min-w-[220px] bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await onUpdateEntryMeta(entry, editTitle, editNotes);
                            setEditingId(null);
                          }}
                          className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800"
                        >
                          Save Details
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {entry.title}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{new Date(entry.createdAtMs).toLocaleString()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.semesterName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.classCount} classes</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.sessionCount} sessions</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.totalPeriods} periods</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.elapsedMs.toFixed(1)} ms</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.storageSource === 'cloud' ? 'Cloud' : 'Local'}</span>
                        </div>
                        {entry.notes && (
                          <div className="text-xs text-slate-600">{entry.notes}</div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRestoreEntry(entry)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore to Grid
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAllTimetablesZip(entry.problem, entry.assignments, entry.title)
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                        >
                          <FileArchive className="w-3.5 h-3.5" />
                          ZIP
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadCsv(entry)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(entry.id);
                            setEditTitle(entry.title);
                            setEditNotes(entry.notes);
                          }}
                          aria-label={`Rename ${entry.title}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteEntry(entry)}
                          aria-label={`Delete ${entry.title}`}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
