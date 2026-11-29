'use client';

import { useCallback, useState } from 'react';
import Cropper from 'react-easy-crop';
import type { Area } from 'react-easy-crop';
import { ArrowLeft, Loader2 } from 'lucide-react';

export type CropKind = 'avatar' | 'cover';

const OUT = { avatar: { w: 512, h: 512 }, cover: { w: 1500, h: 500 } } as const;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the image'));
    img.src = src;
  });
}

async function cropToFile(src: string, area: Area, kind: CropKind): Promise<File> {
  const img = await loadImage(src);
  const { w, h } = OUT[kind];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, w, h);
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Crop failed');
  return new File([blob], kind + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });
}

export default function ImageCropper({
  src,
  kind,
  onCancel,
  onApply,
}: {
  src: string;
  kind: CropKind;
  onCancel: () => void;
  onApply: (file: File) => void;
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const round = kind === 'avatar';

  const onComplete = useCallback((_: Area, px: Area) => setArea(px), []);

  async function apply() {
    if (!area || busy) return;
    setBusy(true);
    setErr('');
    try {
      onApply(await cropToFile(src, area, kind));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Crop failed');
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <button type="button" onClick={onCancel} aria-label="Cancel" className="flex h-10 w-10 items-center justify-center rounded-full active:bg-white/10">
          <ArrowLeft className="h-6 w-6" />
        </button>
        <p className="text-sm font-semibold">{round ? 'Profile photo' : 'Cover photo'}</p>
        <button type="button" onClick={() => void apply()} disabled={!area || busy} className="flex h-10 min-w-[64px] items-center justify-end text-[16px] font-bold text-sky-400 disabled:opacity-40">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : round ? 'Done' : 'Apply'}
        </button>
      </div>

      <div className="relative flex-1">
        <Cropper
          image={src}
          crop={crop}
          zoom={zoom}
          minZoom={1}
          maxZoom={4}
          aspect={round ? 1 : 3}
          cropShape={round ? 'round' : 'rect'}
          showGrid={!round}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={onComplete}
        />
      </div>

      <div className="px-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
        {err && <p className="mb-2 text-center text-xs text-rose-400">{err}</p>}
        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          aria-label="Zoom"
          className="w-full accent-sky-400"
        />
        <p className="mt-2 text-center text-[11px] text-white/60">Drag to move. Pinch or use the slider to zoom.</p>
      </div>
    </div>
  );
}
