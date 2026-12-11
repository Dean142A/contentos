import { useEffect, useRef, useState } from 'react';
import { drawPostImage, HEIGHT, WIDTH } from '../../render/postImage';
import type { CardImage, Settings } from '../../../shared/post';

export interface Rendered { blob: Blob; problems: string[] }

export function PostImage({ image, settings, alt, onRender }: { image: CardImage; settings: Settings; alt: string; onRender?: (r: Rendered | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [problems, setProblems] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    onRender?.(null);
    const work = document.createElement('canvas');
    void drawPostImage(work, image, settings)
      .then((found) => {
        const canvas = ref.current;
        if (!live || !canvas) return;
        canvas.getContext('2d')!.drawImage(work, 0, 0);
        setProblems(found);
        work.toBlob((blob) => live && blob && onRender?.({ blob, problems: found }), 'image/png');
      })
      .catch((e: Error) => live && setProblems([e.message]));
    return () => { live = false; };
  }, [image, settings, onRender]);

  return (
    <>
      <canvas ref={ref} className="preview" width={WIDTH} height={HEIGHT} role="img" aria-label={alt} />
      {problems.map((p) => <p key={p} className="note warn">{p}</p>)}
    </>
  );
}
