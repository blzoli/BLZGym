// Check catalog search and muscle mapping against bundled metadata, and check
// the unit boundary shared by bodyweight and the session editor.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getExerciseCatalog, getMuscleGroups, isBundledExercise, loadCustomExercises, searchExercises } = require('@/exercise-catalog');
const { anatomyGroupsForTag, indexExerciseMuscles, isBodyGroup, suggestSoreMuscles } = require('@/muscle-soreness');
const { formatWeightInput, parseWeightInKilograms, toDisplayWeight } = require('@/weight-units');
const { getSavedExercises, saveCustomExercise } = require('@/database');
const { bench, createDatabase } = require('../support/fixtures.cjs');

test('catalog search matches canonical names, nicknames, and broad muscle groups in the requested mode', () => {
  const nickname = 'Regress bench alias';
  const catalog = getExerciseCatalog([{ name: bench.toUpperCase(), nickname }]);
  const benchEntry = catalog.find(({ name }) => name === bench);
  assert.ok(benchEntry);
  assert.equal(benchEntry.nickname, nickname);
  assert.equal(benchEntry.target, 'pectorals');
  assert.equal(catalog.filter(({ name }) => name.toLowerCase() === bench).length, 1);
  assert.equal(searchExercises(catalog, '  REGRESS  ALIAS  ', 'name')[0], benchEntry);
  assert.equal(searchExercises(catalog, 'barbell pectorals', 'both').includes(benchEntry), true);
  assert.equal(searchExercises(catalog, 'alias', 'muscle').includes(benchEntry), false);
  assert.equal(searchExercises(catalog, 'pectorals', 'name').includes(benchEntry), false);
  assert.equal(isBundledExercise(bench.toUpperCase()), true);

  const back = searchExercises(catalog, 'back', 'muscle');
  assert.ok(back.some(({ target, name }) => target === 'lats' && !name.includes('back')), 'Broad Back search should find a lat exercise by target');
  assert.ok(getMuscleGroups(benchEntry).includes('Chest'));
  assert.equal(catalog[0].name, bench, 'Empty-query catalog starts with the curated bench press entry');
});

test('creating a custom variation preserves instructions and rejects a case-insensitive duplicate name', async (t) => {
  const db = await createDatabase(t);
  const variation = {
    name: 'Regression incline variation', nickname: 'Short press', target: 'pectorals', bodyPart: 'chest',
    equipment: 'dumbbell', muscleGroups: ['Chest'], secondaryMuscles: ['triceps'], steps: ['Lower slowly.', 'Press upward.'],
  };
  assert.equal(await saveCustomExercise(db, variation, { createOnly: true }), variation.name);
  assert.equal(await saveCustomExercise(db, { name: variation.name.toUpperCase(), nickname: 'Duplicate' }, { createOnly: true }), null);
  await saveCustomExercise(db, { name: bench, nickname: 'Flat press' });

  const custom = await loadCustomExercises(db);
  assert.deepEqual(custom, [variation], 'Bundled nickname metadata stays out of the custom-only list');
  const catalog = getExerciseCatalog(await getSavedExercises(db));
  const entry = searchExercises(catalog, 'short press', 'name')[0];
  assert.deepEqual(entry, { ...variation, id: `custom:${variation.name}` });
});

test('recognized muscle aliases map to installed anatomy regions and the newest workout wins each suggestion', () => {
  assert.deepEqual(anatomyGroupsForTag(' Latissimus_dorsi '), ['upper-back']);
  assert.deepEqual(anatomyGroupsForTag('back'), ['upper-back', 'lower-back']);
  assert.deepEqual(anatomyGroupsForTag('cardiovascular system'), []);
  assert.equal(isBodyGroup('not-a-muscle'), false);
  const muscles = indexExerciseMuscles([
    { name: bench, target: 'pectorals', secondaryMuscles: ['triceps'], muscleGroups: ['Back'] },
    { name: 'Row fixture', target: 'not-a-muscle', muscleGroups: ['Back'] },
    { name: 'Old fixture', target: 'quadriceps' },
    { name: 'Future fixture', target: 'biceps' },
  ]);
  const suggestions = suggestSoreMuscles([
    { name: bench, startedAt: '2026-12-08T12:00:00.000Z' },
    { name: 'Row fixture', startedAt: '2026-12-08T12:00:00.000Z' },
    { name: bench.toUpperCase(), startedAt: '2026-12-10T12:00:00.000Z' },
    { name: 'Old fixture', startedAt: '2026-12-07T12:00:00.000Z' },
    { name: 'Future fixture', startedAt: '2026-12-11T12:00:00.000Z' },
  ], muscles, new Date(2026, 11, 10, 12));
  assert.deepEqual(suggestions, new Map([['chest', 0], ['triceps', 0], ['upper-back', 2], ['lower-back', 2]]));
});

test('weight entry converts pounds to unrounded kilograms while preserving zero and distinguishing blank from invalid input', () => {
  const kilograms = parseWeightInKilograms(' 185,25 ', 'lbs');
  assert.equal(kilograms, 185.25 * 0.45359237);
  assert.notEqual(kilograms, Number(kilograms.toFixed(2)), 'Stored kilograms preserve conversion precision');
  assert.equal(formatWeightInput(kilograms, 'lbs'), '185.25');
  assert.equal(toDisplayWeight(kilograms, 'kg'), kilograms);
  assert.equal(parseWeightInKilograms(formatWeightInput(kilograms, 'kg'), 'kg'), kilograms);
  assert.equal(parseWeightInKilograms('0', 'kg'), 0);
  assert.equal(parseWeightInKilograms('  ', 'kg'), null);
  for (const invalid of ['-2', '1e3', '1.2.3', '12 lb', 'Infinity']) {
    assert.ok(Number.isNaN(parseWeightInKilograms(invalid, 'kg')), `${invalid} should be rejected`);
  }
});
