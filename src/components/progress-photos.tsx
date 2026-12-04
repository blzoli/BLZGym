import { requireOptionalNativeModule } from 'expo';
import { Image } from 'expo-image';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Button, Label, NavigationRow, Panel } from '@/components/workout-ui';
import { appColors } from '@/constants/theme';
import { getProgressPhotos, saveProgressPhoto, type ProgressPhoto } from '@/database';
import { useCachedList } from '@/hooks/use-cached-list';

const picker = requireOptionalNativeModule<{
  isAvailable(): boolean;
  pickPhoto(): Promise<string | null>;
}>('ProgressPhotoPicker');
const photoPreviews = new WeakMap<SQLiteDatabase, ProgressPhoto[][]>();

async function loadPhotos(db: SQLiteDatabase) {
  return [await getProgressPhotos(db)];
}

export default function ProgressPhotos({ day }: { day: string }) {
  const db = useSQLiteContext();
  const { items, loading, error: loadError, refresh } = useCachedList(loadPhotos, photoPreviews);
  const [expanded, setExpanded] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const available = picker?.isAvailable() ?? false;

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
          {!available && <Label>Linking photos requires the ZolGym app build on Android 13 or later.</Label>}
          {error !== '' && <Label>{error}</Label>}
          {viewing && (loading ? <Label>Loading progress photos…</Label> : loadError ? (
            <Label>Could not load progress photos.</Label>
          ) : (
            <ProgressPhotoList photos={items[0] ?? []} onRelink={available && !busy ? linkPhoto : undefined} />
          ))}
        </Panel>
      )}
    </>
  );
}

export function ProgressPhotoList({ photos, onRelink }: {
  photos: ProgressPhoto[];
  onRelink?: (photo: ProgressPhoto) => void;
}) {
  if (!photos.length) return <Label>No linked progress photos.</Label>;
  return photos.map((photo) => <Photo key={`${photo.id}:${photo.uri}`} photo={photo} onRelink={onRelink} />);
}

function Photo({ photo, onRelink }: { photo: ProgressPhoto; onRelink?: (photo: ProgressPhoto) => void }) {
  const [failed, setFailed] = useState(false);
  const label = new Date(photo.day).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <Panel inset>
      <Label>{label}</Label>
      {failed ? (
        <>
          <Label>The linked photo is unavailable.</Label>
          {onRelink && <Button title="Relink photo" onPress={() => onRelink(photo)} />}
        </>
      ) : (
        <Image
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
  photo: { width: '100%', height: 240, borderRadius: 12, backgroundColor: appColors.background },
});
