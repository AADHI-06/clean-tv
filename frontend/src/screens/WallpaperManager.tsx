import { Laptop, Pause, Play, Plus, Shuffle, SkipBack, SkipForward, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FocusButton } from '../components/FocusButton';
import { useAppState } from '../hooks/useAppState';
import { ROOT_LAYER, useBackHandler, useFocusContext } from '../hooks/useFocus';
import { importFromManifest, Manifest, readManifest } from '../services/sideload';
import * as store from '../services/storage';
import { WallpaperMeta } from '../types';
import styles from './WallpaperManager.module.css';

const LAYER = 'wallpapers';

export function WallpaperManager({ onBack }: { onBack: () => void }) {
  const {
    config,
    updateConfig,
    collections,
    wallpapers,
    refreshLibrary,
    notify,
    currentWallpaper,
    nextWallpaper,
    previousWallpaper,
    togglePause,
  } = useAppState();
  const { pushLayer, popLayer } = useFocusContext();
  const [selected, setSelected] = useState<WallpaperMeta | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WallpaperMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [importing, setImporting] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const activeCollection = config.wallpaper.activeCollectionId;

  useEffect(() => {
    pushLayer(LAYER, `${LAYER}:collection:all`);
    return () => popLayer(LAYER);
  }, [pushLayer, popLayer]);

  // A published laptop library is optional; most installations have none.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const res = await readManifest();
      if (!alive) return;
      if (res.status === 'ok') setManifest(res.manifest);
      else if (res.status === 'error') notify('warn', res.message);
    })();
    return () => {
      alive = false;
    };
  }, [notify]);

  useBackHandler(LAYER, onBack);
  useBackHandler(ROOT_LAYER, onBack);

  const visible = activeCollection ? wallpapers.filter((w) => w.collectionId === activeCollection) : wallpapers;

  const onFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setBusy(true);
      const target = activeCollection ?? 'personal';
      let added = 0;
      try {
        for (const file of Array.from(files)) {
          const res = await store.addWallpaper(file, target);
          if (res.ok) added++;
          else notify('warn', res.error ?? 'A file could not be added.');
        }
      } catch {
        notify('error', 'Wallpaper storage is unavailable; nothing more was added.');
      } finally {
        // Always release the toolbar, even when storage fails outright.
        await refreshLibrary();
        setBusy(false);
      }
      if (added > 0) notify('info', `Added ${added} wallpaper${added === 1 ? '' : 's'}.`);
    },
    [activeCollection, notify, refreshLibrary],
  );

  const doDelete = useCallback(async () => {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await store.deleteWallpaper(pendingDelete.id);
      await refreshLibrary();
      notify('info', `Deleted “${pendingDelete.name}”.`);
    } catch {
      notify('error', 'The wallpaper could not be deleted.');
    }
    setBusy(false);
    setPendingDelete(null);
    setSelected(null);
  }, [pendingDelete, refreshLibrary, notify]);

  const importLibrary = useCallback(async () => {
    if (!manifest) return;
    setBusy(true);
    let summary;
    try {
      summary = await importFromManifest(manifest, {
        existingCollections: collections,
        onProgress: (p) => setImporting(`${p.done} of ${p.total} — ${p.current}`),
      });
    } catch {
      notify('error', 'The laptop library could not be imported: wallpaper storage is unavailable.');
      return;
    } finally {
      setImporting(null);
      await refreshLibrary();
      setBusy(false);
    }
    const parts = [`Imported ${summary.imported}`];
    if (summary.skipped > 0) parts.push(`${summary.skipped} already here`);
    if (summary.failed.length > 0) parts.push(`${summary.failed.length} failed`);
    notify(summary.failed.length > 0 ? 'warn' : 'info', `${parts.join(', ')}.`);
    if (summary.failed.length > 0) notify('warn', summary.failed[0]);
  }, [manifest, collections, refreshLibrary, notify]);

  const intervals = [1, 5, 10, 30, 60];

  return (
    <div className={styles.root}>
      <header className={styles.head}>
        <h1 className={styles.title}>Wallpapers</h1>
        <p className={styles.sub}>
          {wallpapers.length} stored · showing {visible.length}
          {currentWallpaper ? ` · now showing “${currentWallpaper.name}”` : ''}
        </p>
      </header>

      <div className={styles.body}>
        <aside className={styles.sidebar} aria-label="Collections">
          <FocusButton
            id={`${LAYER}:collection:all`}
            layer={LAYER}
            group="collections"
            variant="ghost"
            className={activeCollection === null ? styles.activeCollection : ''}
            onSelect={() => updateConfig((c) => ({ ...c, wallpaper: { ...c.wallpaper, activeCollectionId: null } }))}
          >
            All wallpapers
          </FocusButton>
          {collections.map((col) => (
            <FocusButton
              key={col.id}
              id={`${LAYER}:collection:${col.id}`}
              layer={LAYER}
              group="collections"
              variant="ghost"
              className={activeCollection === col.id ? styles.activeCollection : ''}
              onSelect={() => updateConfig((c) => ({ ...c, wallpaper: { ...c.wallpaper, activeCollectionId: col.id } }))}
            >
              {col.name}
              <span className={styles.count}>{wallpapers.filter((w) => w.collectionId === col.id).length}</span>
            </FocusButton>
          ))}
        </aside>

        <section className={styles.galleryWrap}>
          <div className={styles.toolbar}>
            <FocusButton id={`${LAYER}:add`} layer={LAYER} group="toolbar" variant="chip" disabled={busy} onSelect={() => fileInput.current?.click()}>
              <Plus size={`calc(24 * var(--u))`} strokeWidth={1.8} /> Add wallpaper
            </FocusButton>
            {manifest && (
              <FocusButton
                id={`${LAYER}:import-library`}
                layer={LAYER}
                group="toolbar"
                variant="chip"
                disabled={busy}
                onSelect={importLibrary}
              >
                <Laptop size={`calc(24 * var(--u))`} strokeWidth={1.8} />
                Import from laptop library ({manifest.items.length})
              </FocusButton>
            )}
            <FocusButton id={`${LAYER}:prev`} layer={LAYER} group="toolbar" variant="chip" onSelect={previousWallpaper}>
              <SkipBack size={`calc(22 * var(--u))`} strokeWidth={1.8} /> Previous
            </FocusButton>
            <FocusButton id={`${LAYER}:next`} layer={LAYER} group="toolbar" variant="chip" onSelect={nextWallpaper}>
              <SkipForward size={`calc(22 * var(--u))`} strokeWidth={1.8} /> Next
            </FocusButton>
            <FocusButton id={`${LAYER}:pause`} layer={LAYER} group="toolbar" variant="chip" onSelect={togglePause}>
              {config.wallpaper.paused ? <Play size={`calc(22 * var(--u))`} /> : <Pause size={`calc(22 * var(--u))`} />}
              {config.wallpaper.paused ? 'Resume' : 'Pause'}
            </FocusButton>
            <FocusButton
              id={`${LAYER}:shuffle`}
              layer={LAYER}
              group="toolbar"
              variant="chip"
              onSelect={() =>
                updateConfig((c) => ({
                  ...c,
                  wallpaper: { ...c.wallpaper, mode: c.wallpaper.mode === 'shuffle' ? 'sequential' : 'shuffle' },
                }))
              }
            >
              <Shuffle size={`calc(22 * var(--u))`} strokeWidth={1.8} />
              {config.wallpaper.mode === 'shuffle' ? 'Shuffle on' : 'Shuffle off'}
            </FocusButton>
            <FocusButton
              id={`${LAYER}:fit`}
              layer={LAYER}
              group="toolbar"
              variant="chip"
              onSelect={() =>
                updateConfig((c) => ({ ...c, wallpaper: { ...c.wallpaper, fit: c.wallpaper.fit === 'fill' ? 'fit' : 'fill' } }))
              }
            >
              {config.wallpaper.fit === 'fill' ? 'Fill' : 'Fit'}
            </FocusButton>
          </div>

          <div className={styles.intervalRow}>
            <span className={styles.intervalLabel}>Change every</span>
            {intervals.map((m) => (
              <FocusButton
                key={m}
                id={`${LAYER}:interval-${m}`}
                layer={LAYER}
                group="interval"
                variant="ghost"
                className={config.wallpaper.intervalMinutes === m ? styles.activeCollection : ''}
                onSelect={() => updateConfig((c) => ({ ...c, wallpaper: { ...c.wallpaper, intervalMinutes: m } }))}
              >
                {m} min
              </FocusButton>
            ))}
          </div>

          {importing && <p className={styles.empty}>Importing {importing}</p>}

          {visible.length === 0 ? (
            <p className={styles.empty}>
              No wallpapers here yet. Choose <strong>Add wallpaper</strong> to pick image files, or publish a library from
              the laptop manager and use <strong>Import from laptop library</strong>.
            </p>
          ) : (
            <div className={styles.gallery} role="list">
              {visible.map((w) => (
                <Thumb
                  key={w.id}
                  meta={w}
                  layer={LAYER}
                  isCurrent={currentWallpaper?.id === w.id}
                  isSelected={selected?.id === w.id}
                  onSelect={() => setSelected((s) => (s?.id === w.id ? null : w))}
                />
              ))}
            </div>
          )}

          {selected && (
            <div className={styles.selectionBar}>
              <span className={styles.selName}>{selected.name}</span>
              <span className={styles.selMeta}>
                {selected.width > 0 ? `${selected.width}×${selected.height} · ` : ''}
                {(selected.size / 1048576).toFixed(1)} MB
              </span>
              <div className={styles.selActions}>
                {collections
                  .filter((c) => c.id !== selected.collectionId)
                  .slice(0, 4)
                  .map((c) => (
                    <FocusButton
                      key={c.id}
                      id={`${LAYER}:move-${c.id}`}
                      layer={LAYER}
                      group="selection"
                      variant="ghost"
                      onSelect={async () => {
                        try {
                          await store.moveWallpaper(selected.id, c.id);
                        } catch {
                          notify('error', 'The wallpaper could not be moved.');
                          return;
                        }
                        await refreshLibrary();
                        // Keep the selection truthful: it now lives in c. If
                        // the gallery is filtered to another collection it is
                        // no longer on screen, so let the selection go.
                        setSelected(activeCollection && activeCollection !== c.id ? null : { ...selected, collectionId: c.id });
                        notify('info', `Moved to ${c.name}.`);
                      }}
                    >
                      Move to {c.name}
                    </FocusButton>
                  ))}
                <FocusButton id={`${LAYER}:delete`} layer={LAYER} group="selection" variant="danger" onSelect={() => setPendingDelete(selected)}>
                  <Trash2 size={`calc(22 * var(--u))`} strokeWidth={1.8} /> Delete
                </FocusButton>
              </div>
            </div>
          )}
        </section>
      </div>

      <footer className={styles.foot}>
        <FocusButton id={`${LAYER}:back`} layer={LAYER} group="foot" variant="chip" onSelect={onBack}>
          Back to dashboard
        </FocusButton>
        <span className={styles.hint}>Back button returns to the dashboard.</span>
      </footer>

      <input
        ref={fileInput}
        type="file"
        accept={store.ACCEPTED_TYPES.join(',')}
        multiple
        hidden
        onChange={(e) => {
          void onFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {pendingDelete && (
        <ConfirmDialog
          layer="delete-wallpaper"
          title="Delete this wallpaper?"
          message={`“${pendingDelete.name}” will be removed from this device. Other wallpapers and your settings are not affected.`}
          confirmLabel="Delete"
          destructive
          busy={busy}
          onCancel={() => setPendingDelete(null)}
          onConfirm={doDelete}
        />
      )}
    </div>
  );
}

/** Loads one thumbnail, revokes its URL on unmount. */
function Thumb({
  meta,
  layer,
  isCurrent,
  isSelected,
  onSelect,
}: {
  meta: WallpaperMeta;
  layer: string;
  isCurrent: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    let revoked = false;
    let objectUrl: string | null = null;
    (async () => {
      try {
        const blob = (await store.getThumbBlob(meta.id)) ?? (await store.getImageBlob(meta.id));
        if (!blob) {
          setBroken(true);
          return;
        }
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch {
        setBroken(true);
      }
    })();
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [meta.id]);

  return (
    <FocusButton
      id={`${layer}:wp:${meta.id}`}
      layer={layer}
      group="gallery"
      variant="tile"
      onSelect={onSelect}
      ariaLabel={meta.name}
      className={`${styles.thumbButton} ${isSelected ? styles.selectedThumb : ''}`}
    >
      <span className={styles.thumb}>
        {url && !broken ? (
          <img src={url} alt="" className={styles.thumbImg} draggable={false} onError={() => setBroken(true)} />
        ) : (
          <span className={styles.thumbBroken}>{broken ? 'Unreadable' : '…'}</span>
        )}
        {isCurrent && <span className={styles.badge}>On screen</span>}
      </span>
      <span className={styles.thumbName}>{meta.name}</span>
    </FocusButton>
  );
}
