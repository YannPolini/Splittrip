import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Pressable } from "react-native";

export type PhotoPickerProps = { onPhoto: (photo: string) => void; onError: (message: string) => void; disabled: boolean; children: ReactNode };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function PhotoCrop({ photo, onUse, onCancel }: { photo: HTMLImageElement; onUse: (value: string) => void; onCancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const grip = useRef<{ id: number; x: number; y: number; originX: number; originY: number } | null>(null);
  const width = photo.naturalWidth, height = photo.naturalHeight;
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: width / 2, y: height / 2 });
  const [error, setError] = useState("");
  const side = Math.min(width, height) / zoom;
  const x = clamp(center.x - side / 2, 0, width - side);
  const y = clamp(center.y - side / 2, 0, height - side);
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useLayoutEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context) return;
    context.fillStyle = "#fff"; context.fillRect(0, 0, surface.width, surface.height);
    context.drawImage(photo, x, y, side, side, 0, 0, surface.width, surface.height);
  }, [photo, side, x, y]);
  function move(left: number, top: number) {
    setCenter({ x: clamp(left, 0, width - side) + side / 2, y: clamp(top, 0, height - side) + side / 2 });
  }
  function apply() {
    try {
      if (!canvas.current?.getContext("2d")) throw new Error();
      onUse(canvas.current.toDataURL("image/jpeg", .85));
    } catch { setError("Could not crop this photo. Try a different image."); }
  }
  const pixels = Math.max(1, Math.min(384, Math.round(side)));
  return <dialog ref={dialog} className="photo-crop" aria-labelledby="crop-heading" onCancel={event => { event.preventDefault(); onCancel(); }}>
    <h2 id="crop-heading">Frame your photo</h2>
    <p id="crop-help">Drag the photo or use the arrow keys to position it.</p>
    <button type="button" className="crop-window" aria-label="Position photo" aria-describedby="crop-help"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        grip.current = { id: event.pointerId, x: event.clientX, y: event.clientY, originX: x, originY: y };
      }}
      onPointerMove={event => {
        const start = grip.current;
        if (!start || start.id !== event.pointerId) return;
        const scale = side / event.currentTarget.getBoundingClientRect().width;
        move(start.originX - (event.clientX - start.x) * scale, start.originY - (event.clientY - start.y) * scale);
      }}
      onLostPointerCapture={() => { grip.current = null; }}
      onKeyDown={event => {
        const step = side / (event.shiftKey ? 8 : 64);
        const delta: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
        if (!Object.hasOwn(delta, event.key)) return;
        event.preventDefault(); const [dx, dy] = delta[event.key]; move(x + dx, y + dy);
      }}>
      <canvas ref={canvas} width={pixels} height={pixels} aria-hidden="true" />
    </button>
    <label className="crop-zoom">Zoom <output>{Math.round(zoom * 100)}%</output>
      <input type="range" min="1" max="4" step=".05" value={zoom} aria-label="Zoom photo"
        onChange={event => { setCenter({ x: x + side / 2, y: y + side / 2 }); setZoom(Number(event.target.value)); }} /></label>
    {error && <p role="alert">{error}</p>}
    <div className="settings-actions"><button type="button" onClick={onCancel}>Cancel</button><button type="button" className="primary" onClick={apply}>Use photo</button></div>
  </dialog>;
}

export function PhotoPicker({ onPhoto, onError, disabled, children }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  async function choose(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) {
      onError("Choose a JPEG, PNG or WebP under 20 MB."); return;
    }
    const url = URL.createObjectURL(file);
    setReading(true);
    try {
      const image = new Image(); image.src = url; await image.decode(); setPhoto(image);
    } catch { onError("Could not read this photo. Try a different image."); }
    finally { URL.revokeObjectURL(url); setReading(false); }
  }
  return <><input ref={input} hidden type="file" aria-label="Profile photo" accept="image/jpeg,image/png,image/webp"
    onChange={event => { const selected = event.target.files?.[0]; event.target.value = ""; void choose(selected); }} />
    <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" disabled={disabled || reading}
      onPress={() => input.current?.click()} style={{ borderRadius: 48, opacity: reading ? .6 : 1 }}>{children}</Pressable>
    {photo && <PhotoCrop photo={photo} onCancel={() => setPhoto(null)} onUse={value => { onPhoto(value); setPhoto(null); }} />}
  </>;
}
