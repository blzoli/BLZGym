// Generate gallery files and a small dated history for the Android flows.
// Every record is synthetic, and all dates are relative to the emulator's day.
const jpeg = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAYABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDtNM0y51i9jtLSPzriTO1NwXOASeSQOgNbv/CtfEn/AEDv/I8f/wAVR8Nf+R207/tp/wCi2r3SvnfFfxXzvgXO6OW5bRpThOlGbc4zbu5zjZcs4q1orpe99Ti4b4bwmcYSWIxEpJqTWjVrWT6p9z5u1PTLnR72S0u4/JuI8bk3BsZAI5BI6EUVu/Er/kdtR/7Z/wDotaK/orhvMaucZJgcyxCSnWpU5ySvZOcFJpXbdrvS7bt1Z8Lj6EcLi62HhtCUkr72Ta1MLTNTudHvY7u0k8m4jztfaGxkEHggjoTW7/wsrxJ/0Ef/ACBH/wDE0UUZjw3kmcVViMywNKtNKylOnCbSu3ZOSbtdt22u33Chj8XhY8mHrSgt7KTSv30ZhanqdzrF7Jd3cnnXEmNz7QucAAcAAdAKKKK9yhQpYWlDD4eChCCSjFJJJJWSSWiSWiS0SOSc5VJOc3dvVt7t92f/2Q==',
  'base64',
);

function dayOffset(day, days) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function historyFixture(day) {
  const name = 'Regression Strength';
  const exercise = 'barbell bench press';
  return {
    format: 'blzgym-backup', version: 1,
    workouts: [{ id: 61, name, exercises: [exercise], active: true, color: '#88C8F8' }],
    sessions: [
      { workoutId: 61, name, startedAt: `${dayOffset(day, -2)}T12:00:00.000Z`, satisfaction: 6, exercises: [
        { name: exercise, templatePosition: 0, comment: 'Earlier session', sets: [{ reps: 6, weight: 20, form: 3 }] },
      ] },
      { workoutId: 61, name, startedAt: `${day}T12:00:00.000Z`, satisfaction: 8, exercises: [
        { name: exercise, templatePosition: 0, comment: 'Today felt strong', sets: [{ reps: 8, weight: 25, form: 4 }] },
      ] },
    ],
    exercises: [{ name: exercise, nickname: 'Fixture press' }],
    bodyWeights: [{ day: dayOffset(day, -185), weight: 92.5 }, { day: dayOffset(day, -1), weight: 81.25 }],
    muscleSoreness: [{ day, muscle: 'chest', level: 2 }],
  };
}

function galleryPhoto(day) {
  if (!day) return jpeg;
  // An APP1 EXIF segment with one DateTimeOriginal ASCII tag. Android's system
  // Photo Picker returns a real URI and BLZGym reads the tag with ExifInterface.
  const tiff = Buffer.alloc(64);
  tiff.write('II');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8769, 10); // EXIF IFD pointer
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt16LE(1, 26);
  tiff.writeUInt16LE(0x9003, 28); // DateTimeOriginal
  tiff.writeUInt16LE(2, 30);
  tiff.writeUInt32LE(20, 32);
  tiff.writeUInt32LE(44, 36);
  tiff.write(`${day.replaceAll('-', ':')} 12:00:00`, 44, 'ascii');
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), tiff]);
  const marker = Buffer.from([0xff, 0xe1, 0, payload.length + 2]);
  return Buffer.concat([jpeg.subarray(0, 2), marker, payload, jpeg.subarray(2)]);
}

module.exports = { dayOffset, galleryPhoto, historyFixture };
