import { useEffect, useRef, useState } from 'react';
import { ImageFit, TransitionKind } from '../types';
import styles from './WallpaperBackground.module.css';

interface Props {
  url: string | null;
  fit: ImageFit;
  transition: TransitionKind;
  dim?: number;
}

interface Layer {
  key: number;
  url: string;
}

/**
 * Cross-fades between two layers. Only the incoming and outgoing images are
 * ever in the document, so the slideshow does not accumulate decoded bitmaps.
 */
export function WallpaperBackground({ url, fit, transition, dim = 0 }: Props) {
  const [layers, setLayers] = useState<Layer[]>([]);
  const seq = useRef(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!url) {
      setLayers([]);
      return;
    }
    setFailed(false);
    const key = ++seq.current;
    if (transition === 'none') {
      setLayers([{ key, url }]);
      return;
    }
    setLayers((prev) => [...prev.slice(-1), { key, url }]);
    const t = window.setTimeout(() => setLayers((prev) => prev.slice(-1)), 1400);
    return () => window.clearTimeout(t);
  }, [url, transition]);

  return (
    <div className={styles.root} aria-hidden="true">
      {layers.map((l, i) => (
        <img
          key={l.key}
          src={l.url}
          alt=""
          className={`${styles.layer} ${i === layers.length - 1 ? styles.visible : styles.fading}`}
          style={{ objectFit: fit === 'fit' ? 'contain' : 'cover' }}
          onError={() => setFailed(true)}
          draggable={false}
        />
      ))}
      {(layers.length === 0 || failed) && <div className={styles.fallback} />}
      <div className={styles.gradient} />
      {dim > 0 && <div className={styles.dim} style={{ opacity: dim }} />}
    </div>
  );
}
