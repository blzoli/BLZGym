import { requireOptionalNativeModule } from 'expo';
import { Image } from 'expo-image';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, TouchableRipple, useTheme } from 'react-native-paper';

import { Button, Label, NavigationRow, Panel } from '@/components/workout-ui';
import { appColors, listGap } from '@/constants/theme';
import { getProgressPhotos, linkProgressPhotos, saveProgressPhoto, type ProgressPhoto } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';

type PickedPhoto = Pick<ProgressPhoto, 'day' | 'uri'>
  | { uri: string; failure: 'missingCaptureDate' | 'unreadable' };

const picker = requireOptionalNativeModule<{
  isAvailable(): boolean;
  pickPhoto(): Promise<string | null>;
  pickPhotosWithCaptureDates?(): Promise<PickedPhoto[] | null>;
}>('ProgressPhotoPicker');
const photoPreviews = new WeakMap<SQLiteDatabase, ProgressPhoto[][]>();
const photosPerPage = 5;

async function loadPhotos(db: SQLiteDatabase) {
  return [await getProgressPhotos(db)];
}

export function AutoLinkProgressPhotos() {
  const db = useSQLiteContext();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [missingDates, setMissingDates] = useState(false);
  const available = !!picker?.pickPhotosWithCaptureDates && picker.isAvailable();

  async function autoLink() {
    if (!picker?.pickPhotosWithCaptureDates || !available || pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus('');
    setMissingDates(false);
    try {
      const selection = await picker.pickPhotosWithCaptureDates();
      if (!selection?.length) return;

      const datedPhotos: Pick<ProgressPhoto, 'day' | 'uri'>[] = [];
      let missing = 0;
      let unreadable = 0;
      for (const photo of selection) {
        if ('day' in photo) datedPhotos.push(photo);
        else if (photo.failure === 'missingCaptureDate') missing++;
        else unreadable++;
      }

      const linked = await linkProgressPhotos(db, datedPhotos);
      const duplicates = datedPhotos.length - linked;
      setStatus([
        `${linked} ${linked === 1 ? 'photo' : 'photos'} linked`,
        duplicates > 0 && `${duplicates} already linked`,
        missing > 0 && `${missing} missing a valid capture date`,
        unreadable > 0 && `${unreadable} could not be read`,
      ].filter(Boolean).join(' · '));
      setMissingDates(missing > 0);
    } catch {
      setStatus('Could not link progress pictures. Try picking them again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <Panel>
      <Button title="Auto-link progress pictures" disabled={!available || busy} onPress={() => void autoLink()} />
      <View accessibilityLiveRegion="polite">
        {!available && <Label>Auto-linking requires the latest BLZGym app build on Android 13 or later.</Label>}
        {busy && <Label>Checking photo capture dates…</Label>}
        {status !== '' && <Label>{status}</Label>}
        {missingDates && <Label>To choose a date manually, use Body → Progress photos.</Label>}
      </View>
    </Panel>
  );
}

export default function ProgressPhotos({ day }: { day: string }) {
  const db = useSQLiteContext();
  const { items, loading, error: loadError, refresh } = useCachedList(loadPhotos, photoPreviews);
  const [expanded, setExpanded] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const available = picker?.isAvailable() ?? false;
  const photos = items[0];
  const photoPages = useMemo(() => {
    const pages: ProgressPhoto[][] = [];
    // The database returns photos in day order, with photos from the same day together.
    for (const photo of photos ?? []) {
      const currentPage = pages.at(-1);
      if (currentPage?.[0].day === photo.day && currentPage.length < photosPerPage) {
        currentPage.push(photo);
      } else {
        pages.push([photo]);
      }
    }
    return pages;
  }, [photos]);
  const pageCount = photoPages.length;
  const lastPage = Math.max(0, pageCount - 1);

  if (page > lastPage) setPage(lastPage);

  async function linkPhoto(photo?: ProgressPhoto) {
    if (!picker || !available || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const uri = await picker.pickPhoto();
      if (uri !== null) {
        await saveProgressPhoto(db, photo?.day ?? day, uri, photo?.id);
        await refresh();
        setViewing(true);
      }
    } catch {
      setError('Could not link the photo. Try picking it again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <NavigationRow title="Progress photos" expanded={expanded} onPress={() => setExpanded((current) => !current)} />
      {expanded && (
        <Panel>
          <Button title={viewing ? 'Hide progress photos' : 'View progress photos'} onPress={() => setViewing(!viewing)} />
          <Button title="Add progress photo" disabled={!available || busy} onPress={() => void linkPhoto()} />
          {!available && <Label>Linking photos requires the BLZGym app build on Android 13 or later.</Label>}
          {error !== '' && <Label>{error}</Label>}
          {viewing && (loading ? <Label>Loading progress photos…</Label> : loadError ? (
            <Label>Could not load progress photos.</Label>
          ) : (
            <>
              {pageCount > 1 && (
                <View style={styles.pageControls}>
                  <Button title="‹" accessibilityLabel="Previous photo page" disabled={page === 0}
                    onPress={() => setPage((current) => Math.max(0, current - 1))} />
                  <Text variant="bodyMedium" accessibilityLiveRegion="polite" style={styles.pageLabel}>
                    Page {page + 1} of {pageCount}
                  </Text>
                  <Button title="›" accessibilityLabel="Next photo page" disabled={page === lastPage}
                    onPress={() => setPage((current) => Math.min(lastPage, current + 1))} />
                </View>
              )}
              <ProgressPhotoList
                photos={photoPages[page] ?? []}
                onRelink={available && !busy ? linkPhoto : undefined}
              />
            </>
          ))}
        </Panel>
      )}
    </>
  );
}

type PhotoActions = {
  onRelink?: (photo: ProgressPhoto) => void;
  onUnlink?: (photo: ProgressPhoto) => void;
  unlinkDisabled?: boolean;
};

export function ProgressPhotoList({ photos, ...actions }: PhotoActions & {
  photos: ProgressPhoto[];
}) {
  if (!photos.length) return <Label>No linked progress photos.</Label>;
  return photos.map((photo) => <Photo key={`${photo.id}:${photo.uri}`} photo={photo} {...actions} />);
}

function Photo({ photo, onRelink, onUnlink, unlinkDisabled }: PhotoActions & { photo: ProgressPhoto }) {
  const [failed, setFailed] = useState(false);
  const { colors } = useTheme();
  const label = new Date(photo.day).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <Panel inset>
      <View style={styles.photoHeader}>
        <View style={styles.photoDate}><Label>{label}</Label></View>
        {onUnlink && (
          <TouchableRipple
            accessibilityRole="button"
            accessibilityLabel="Unlink photo"
            accessibilityState={{ disabled: unlinkDisabled }}
            disabled={unlinkDisabled}
            onPress={() => onUnlink(photo)}
            style={styles.unlinkButton}>
            <SymbolView
              name={{ ios: 'trash', android: 'delete', web: 'delete' }}
              tintColor={colors.error}
              size={22}
              accessible={false}
              importantForAccessibility="no"
            />
          </TouchableRipple>
        )}
      </View>
      {failed ? (
        <>
          <Label>The linked photo is unavailable.</Label>
          {onRelink && <Button title="Relink photo" onPress={() => onRelink(photo)} />}
        </>
      ) : (
        <Image
          testID={`progress-photo-${photo.day}`}
          source={{ uri: photo.uri }}
          style={styles.photo}
          contentFit="contain"
          cachePolicy="none"
          accessible
          accessibilityLabel={`Progress photo for ${label}`}
          onError={() => setFailed(true)}
        />
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  pageControls: { flexDirection: 'row', alignItems: 'center', gap: listGap },
  pageLabel: { flex: 1, textAlign: 'center' },
  photoHeader: { flexDirection: 'row', alignItems: 'center' },
  photoDate: { flex: 1 },
  unlinkButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  photo: { width: '100%', height: 240, borderRadius: 12, backgroundColor: appColors.background },
});
