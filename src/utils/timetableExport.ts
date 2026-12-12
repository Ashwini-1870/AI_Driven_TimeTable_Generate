import type { ScheduledAssignment, SolverProblemInput } from '../engine/types.ts';

function escapeCsvCell(value: string): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'schedule';
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function buildMasterCsv(
  problem: SolverProblemInput,
  assignments: ScheduledAssignment[],
): string {
  const classMap = new Map(problem.classes.map((c) => [c.id, c]));
  const subjectMap = new Map(problem.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(problem.teachers.map((t) => [t.id, t]));
  const roomMap = new Map(problem.rooms.map((r) => [r.id, r]));
  const { dayNames, periodLabels } = problem.scheduleConfig;

  const headers = [
    'Day',
    'PeriodSlot',
    'TimeRange',
    'DurationPeriods',
    'Class',
    'Batch',
    'SubjectCode',
    'SubjectName',
    'ActivityKind',
    'Teacher',
    'Room',
    'RoomType',
    'Fixed',
  ];

  const sorted = [...assignments].sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    if (a.startPeriod !== b.startPeriod) return a.startPeriod - b.startPeriod;
    return a.classId.localeCompare(b.classId);
  });

  const rows = sorted.map((a) => {
    const cls = classMap.get(a.classId);
    const batch = cls?.batches.find((b) => b.id === a.batchId);
    const subj = subjectMap.get(a.subjectId);
    const tch = teacherMap.get(a.teacherId);
    const rm = roomMap.get(a.roomId);
    const timeRange =
      a.duration > 1
        ? `${periodLabels[a.startPeriod] ?? `P${a.startPeriod + 1}`} .. ${periodLabels[a.startPeriod + a.duration - 1] ?? `P${a.startPeriod + a.duration}`}`
        : (periodLabels[a.startPeriod] ?? `P${a.startPeriod + 1}`);

    return [
      dayNames[a.day] ?? `Day ${a.day + 1}`,
      a.duration > 1
        ? `P${a.startPeriod + 1}-P${a.startPeriod + a.duration}`
        : `P${a.startPeriod + 1}`,
      timeRange,
      String(a.duration),
      cls?.name ?? a.classId,
      batch?.name ?? 'Full Division',
      subj?.code ?? a.subjectId,
      subj?.name ?? '',
      a.kind,
      tch?.name ?? a.teacherId,
      rm?.name ?? a.roomId,
      rm?.kind ?? '',
      a.isFixed ? 'Yes' : 'No',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export function buildMatrixCsvForEntity(
  problem: SolverProblemInput,
  assignments: ScheduledAssignment[],
  perspective: 'CLASS' | 'TEACHER' | 'ROOM',
  entityId: string,
): string {
  const classMap = new Map(problem.classes.map((c) => [c.id, c]));
  const subjectMap = new Map(problem.subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(problem.teachers.map((t) => [t.id, t]));
  const roomMap = new Map(problem.rooms.map((r) => [r.id, r]));
  const { daysPerWeek, periodsPerDay, dayNames, periodLabels, blockedPeriods, prohibitedBreakAfterPeriods } =
    problem.scheduleConfig;

  const blockedSet = new Set(blockedPeriods);
  const breakAfterSet = new Set(prohibitedBreakAfterPeriods);

  const entityAssignments = assignments.filter((a) => {
    if (perspective === 'CLASS') return a.classId === entityId;
    if (perspective === 'TEACHER') return a.teacherId === entityId;
    return a.roomId === entityId;
  });

  const headerRow = [
    'Period / Time',
    ...Array.from({ length: daysPerWeek }, (_, d) => dayNames[d] ?? `Day ${d + 1}`),
  ]
    .map(escapeCsvCell)
    .join(',');

  const lines: string[] = [headerRow];

  for (let p = 0; p < periodsPerDay; p++) {
    const label = `P${p + 1} (${periodLabels[p] ?? ''})`;
    const isBlocked = blockedSet.has(p);

    const rowCells: string[] = [label];
    for (let d = 0; d < daysPerWeek; d++) {
      if (isBlocked) {
        rowCells.push('RECESS / BLOCKED');
        continue;
      }
      const covering = entityAssignments.filter(
        (a) => a.day === d && p >= a.startPeriod && p < a.startPeriod + a.duration,
      );
      if (covering.length === 0) {
        rowCells.push('');
        continue;
      }
      const cellParts = covering.map((a) => {
        const subj = subjectMap.get(a.subjectId);
        const cls = classMap.get(a.classId);
        const batch = cls?.batches.find((b) => b.id === a.batchId);
        const tch = teacherMap.get(a.teacherId);
        const rm = roomMap.get(a.roomId);
        const contSuffix = a.startPeriod < p ? ' (cont.)' : '';
        const batchLabel = a.kind === 'PRACTICAL' ? `[${batch?.name ?? a.batchId}]` : '[Lecture]';
        const classLabel = perspective !== 'CLASS' ? ` (${cls?.name ?? a.classId})` : '';
        const teacherLabel = perspective !== 'TEACHER' ? ` - ${tch?.name ?? a.teacherId}` : '';
        const roomLabel = perspective !== 'ROOM' ? ` @ ${rm?.name ?? a.roomId}` : '';
        return `${subj?.code ?? a.subjectId} ${batchLabel}${classLabel}${teacherLabel}${roomLabel}${contSuffix}`;
      });
      rowCells.push(cellParts.join(' | '));
    }

    lines.push(rowCells.map(escapeCsvCell).join(','));

    if (breakAfterSet.has(p)) {
      const breakRow = [
        `Break after P${p + 1}`,
        ...Array.from({ length: daysPerWeek }, () => '--- SHORT BREAK ---'),
      ];
      lines.push(breakRow.map(escapeCsvCell).join(','));
    }
  }

  return lines.join('\n');
}

// Pure TypeScript uncompressed (STORE method 0) PKZIP archive builder with IEEE 802.3 CRC-32
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipFileEntry {
  path: string;
  content: string | Uint8Array;
}

export function buildZipArchive(entries: ZipFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(localHeader.buffer);
    ldv.setUint32(0, 0x04034b50, true); // signature
    ldv.setUint16(4, 20, true); // version needed
    ldv.setUint16(6, 0x0800, true); // UTF-8 flag
    ldv.setUint16(8, 0, true); // STORE (no compression)
    ldv.setUint16(10, dosTime, true);
    ldv.setUint16(12, dosDate, true);
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, dataBytes.length, true);
    ldv.setUint32(22, dataBytes.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDirOffset = offset;
  const centralDirSize = centralChunks.reduce((s, c) => s + c.length, 0);

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, centralDirSize, true);
  edv.setUint32(16, centralDirOffset, true);
  edv.setUint16(20, 0, true);

  const totalSize = centralDirOffset + centralDirSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of localChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  out.set(eocd, pos);
  return out;
}

export function downloadAllTimetablesZip(
  problem: SolverProblemInput,
  assignments: ScheduledAssignment[],
  baseName?: string,
): void {
  const entries: ZipFileEntry[] = [
    {
      path: '00_master_timetable.csv',
      content: buildMasterCsv(problem, assignments),
    },
    {
      path: 'timetable_snapshot.json',
      content: JSON.stringify({ problem, assignments }, null, 2),
    },
  ];

  const selectedSet = new Set(problem.selectedClassIds);
  for (const cls of problem.classes) {
    if (!selectedSet.has(cls.id)) continue;
    entries.push({
      path: `classes/${sanitizeFilename(cls.name)}.csv`,
      content: buildMatrixCsvForEntity(problem, assignments, 'CLASS', cls.id),
    });
  }

  for (const tch of problem.teachers) {
    if (!assignments.some((a) => a.teacherId === tch.id)) continue;
    entries.push({
      path: `faculty/${sanitizeFilename(tch.name)}.csv`,
      content: buildMatrixCsvForEntity(problem, assignments, 'TEACHER', tch.id),
    });
  }

  for (const rm of problem.rooms) {
    if (!assignments.some((a) => a.roomId === rm.id)) continue;
    entries.push({
      path: `rooms/${sanitizeFilename(rm.name)}.csv`,
      content: buildMatrixCsvForEntity(problem, assignments, 'ROOM', rm.id),
    });
  }

  const zipBytes = buildZipArchive(entries);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const slug = sanitizeFilename(baseName || problem.semesterId || 'timetables');
  triggerBlobDownload(blob, `${slug}_bundle.zip`);
}
