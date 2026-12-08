# Working on BLZGym

Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing navigation, storage,
progress calculations, or backup behavior. The [README](README.md) covers
feature usage and Android setup.

## Project conventions

- Keep feature data local in Expo SQLite. Put schema migrations and database
  queries in `src/database.ts`. Preserve existing installations and older
  backups when changing stored data. Keep `zolgym.db` and `com.zolgym.app`
  stable unless an explicit migration is planned.
- Put general-purpose progress calculations in the existing logic modules.
  Reuse shared UI and theme tokens, and keep in-tab views compatible with
  Android Back and the bottom navigation.
- Treat backup files as untrusted input. Validate them before writes and
  preserve transactional imports. Keep [the backup guide](docs/backup-format.md)
  current when the format or merge behavior changes.
- Keep personal imports, exports, databases, and signing credentials out of
  Git. Preserve read-only gallery access for progress photos.
- Run `npx tsc --noEmit` after TypeScript changes. Verify Android bundling for
  route or dependency changes. Use a native Android build for photo-picker
  verification.

## Architecture documentation

Update [ARCHITECTURE.md](ARCHITECTURE.md) when a durable design decision or
data contract changes.

When changing code, review `codebase-map.md` before finishing. Update the diagram or module descriptions when routes, component relationships, responsibilities, or data flows change. Keep the map local and Git-ignored. If the map is missing, recreate it from the current source.
