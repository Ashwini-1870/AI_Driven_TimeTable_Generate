import assert from 'node:assert/strict';
import test from 'node:test';
import { solveTimetable } from '../../engine/index.ts';
import { createInstitutionalSampleProblem } from '../../engine/sampleDataset.ts';
import {
  buildMasterCsv,
  buildMatrixCsvForEntity,
  buildZipArchive,
} from '../timetableExport.ts';

test('export: master CSV, matrix CSV, and ZIP archive bundle are well-formed', () => {
  const problem = createInstitutionalSampleProblem();
  const result = solveTimetable(problem, { timeLimitMs: 5000 });
  assert.equal(result.status, 'FEASIBLE');
  assert.ok(result.assignments.length > 0);

  const masterCsv = buildMasterCsv(problem, result.assignments);
  const lines = masterCsv.split('\n');
  assert.equal(lines.length, result.assignments.length + 1);
  assert.ok(lines[0].includes('Day,PeriodSlot,TimeRange'));

  const firstClassId = problem.selectedClassIds[0];
  const matrixCsv = buildMatrixCsvForEntity(problem, result.assignments, 'CLASS', firstClassId);
  assert.ok(matrixCsv.includes('Period / Time'));
  assert.ok(matrixCsv.includes('Monday'));

  const zipBytes = buildZipArchive([
    { path: '00_master_timetable.csv', content: masterCsv },
    { path: 'classes/test.csv', content: matrixCsv },
  ]);

  // Verify PKZIP Local File Header signature (PK\x03\x04) and EOCD signature (PK\x05\x06)
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  const eocdOffset = zipBytes.length - 22;
  assert.equal(zipBytes[eocdOffset], 0x50);
  assert.equal(zipBytes[eocdOffset + 1], 0x4b);
  assert.equal(zipBytes[eocdOffset + 2], 0x05);
  assert.equal(zipBytes[eocdOffset + 3], 0x06);
});
