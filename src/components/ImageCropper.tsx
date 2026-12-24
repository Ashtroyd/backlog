"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Modal } from "./Modal";
import { SheetBar } from "./ui/SheetBar";
import { SpinnerIcon } from "./icons";

type Props = {
  file: File;
  /** Crop frame ratio, width / height. */
  aspect: number;
  /** Width of the exported JPEG; height follows the aspect. */
  outputWidth: number;
  label: string;
  /** Show the frame as a circle (avatars). */
  round?: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
};

const MAX_ZOOM = 5;

/** A thin track, dark up to a round white thumb, in WebKit and Firefox. */
const SLIDER =
  "h-11 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--bar-strong)_var(--at),var(--fill-strong)_var(--at))] [&::-webkit-slider-thumb]:-mt-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-7 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-0 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_2px_6px_rgb(0_0_0/0.25)] [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[linear-gradient(to_right,var(--bar-strong)_var(--at),var(--fill-strong)_var(--at))] [&::-moz-range-thumb]:h-7 [&::-moz-range-thumb]:w-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-[0_2px_6px_rgb(0_0_0/0.25)]";

/**
 * Lets you position and zoom an image inside a fixed crop frame before it's
 * uploaded. The image is constrained to always cover the frame, so a crop can
 * never contain empty space.
 */
export function ImageCropper({
  file,
  aspect,
  outputWidth,
  label,
  round = false,
  onCancel,
  onConfirm,
}: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frameW, setFrameW] = useState(0);
  const [scale, setScale] = useState(1);
  const [minScale, setMinScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);

  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(
    null,
  );

  const frameH = frameW / aspect;

  // A new file clears the old one straight away.
  const [prevFile, setPrevFile] = useState(file);
  if (file !== prevFile) {
    setPrevFile(file);
    setImg(null);
    setError(null);
  }

  // Decode the picked file. The `alive` guard stops a superseded load (the
  // cleanup revokes its URL, firing onerror) from clobbering current state.
  useEffect(() => {
    let alive = true;
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      setUrl(objectUrl);
      setImg(image);
    };
    image.onerror = () => {
      if (alive) setError("That file isn't a readable image.");
    };
    image.src = objectUrl;
    return () => {
      alive = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // Track the frame's rendered width.
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => setFrameW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [url]);

  // Start centred, scaled just enough to cover the frame — again whenever the
  // image or the frame's size changes.
  const [fittedTo, setFittedTo] = useState<{ img: HTMLImageElement; frameW: number } | null>(
    null,
  );
  if (img && frameW && (fittedTo?.img !== img || fittedTo.frameW !== frameW)) {
    setFittedTo({ img, frameW });
    const cover = Math.max(
      frameW / img.naturalWidth,
      frameH / img.naturalHeight,
    );
    setMinScale(cover);
    setScale(cover);
    setPos({
      x: (frameW - img.naturalWidth * cover) / 2,
      y: (frameH - img.naturalHeight * cover) / 2,
    });
  }

  /** Keep the image covering the frame — no gaps at any edge. */
  const clamp = useCallback(
    (p: { x: number; y: number }, s: number) => {
      if (!img) return p;
      const w = img.naturalWidth * s;
      const h = img.naturalHeight * s;
      return {
        x: Math.min(0, Math.max(frameW - w, p.x)),
        y: Math.min(0, Math.max(frameH - h, p.y)),
      };
    },
    [img, frameW, frameH],
  );

  /** Zoom about the centre of the frame so the focus point stays put. */
  const zoomTo = useCallback(
    (next: number) => {
      if (!img) return;
      const s = Math.min(minScale * MAX_ZOOM, Math.max(minScale, next));
      const cx = frameW / 2;
      const cy = frameH / 2;
      const ix = (cx - pos.x) / scale;
      const iy = (cy - pos.y) / scale;
      setScale(s);
      setPos(clamp({ x: cx - ix * s, y: cy - iy * s }, s));
    },
    [img, minScale, frameW, frameH, pos, scale, clamp],
  );

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety; dragging still works without it.
    }
    drag.current = { px: e.clientX, py: e.clientY, ox: pos.x, oy: pos.y };
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    setPos(
      clamp(
        {
          x: drag.current.ox + (e.clientX - drag.current.px),
          y: drag.current.oy + (e.clientY - drag.current.py),
        },
        scale,
      ),
    );
  }
  function endDrag() {
    drag.current = null;
  }

  function apply() {
    if (!img) return;
    setBusy(true);
    const outW = outputWidth;
    const outH = Math.round(outputWidth / aspect);
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setBusy(false);
      setError("Canvas isn't supported here.");
      return;
    }
    // The frame, expressed in the source image's own pixels.
    ctx.drawImage(
      img,
      -pos.x / scale,
      -pos.y / scale,
      frameW / scale,
      frameH / scale,
      0,
      0,
      outW,
      outH,
    );
    canvas.toBlob(
      (blob) => {
        setBusy(false);
        if (blob) onConfirm(blob);
        else setError("Couldn't process that image.");
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <Modal open onClose={onCancel} sheet>
      <SheetBar title={`Frame your ${label}`} onClose={onCancel} />
      <div className="px-4 pb-6 pt-1 lg:px-6">
        <p className="type-secondary text-center">
          Drag to reposition, and zoom to get it just right.
        </p>

        {error ? (
          <p role="alert" className="mt-6 text-center text-footnote text-danger">
            {error}
          </p>
        ) : (
          <>
            <div
              className={round ? "mx-auto mt-5 max-w-[300px]" : "mt-5"}
              style={{ touchAction: "none" }}
            >
              <div
                ref={frameRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onWheel={(e) => zoomTo(scale * (1 - e.deltaY * 0.0015))}
                style={{ aspectRatio: String(aspect) }}
                className={`relative w-full cursor-grab select-none overflow-hidden bg-fill active:cursor-grabbing ${
                  round ? "rounded-full" : "rounded-poster"
                }`}
              >
                {url && img && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={url}
                    alt=""
                    draggable={false}
                    className="absolute max-w-none"
                    style={{
                      left: pos.x,
                      top: pos.y,
                      width: img.naturalWidth * scale,
                      height: img.naturalHeight * scale,
                    }}
                  />
                )}
                {!img && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <SpinnerIcon className="h-6 w-6 animate-spin text-muted" />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-4">
              <span aria-hidden className="type-body text-ink">Zoom</span>
              <input
                type="range"
                min={minScale}
                max={minScale * MAX_ZOOM}
                step="any"
                value={scale}
                disabled={!img}
                onChange={(e) => zoomTo(Number(e.target.value))}
                aria-label="Zoom"
                style={{ "--at": `${((scale / minScale - 1) / (MAX_ZOOM - 1)) * 100}%` } as React.CSSProperties}
                className={SLIDER}
              />
            </div>
          </>
        )}

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button type="button" onClick={onCancel} className="btn btn-large">
            Cancel
          </button>
          <button
            type="button"
            onClick={apply}
            disabled={!img || busy || Boolean(error)}
            className="btn btn-prominent btn-large"
          >
            {busy && <SpinnerIcon className="h-4 w-4 animate-spin" />}
            Apply
          </button>
        </div>
      </div>
    </Modal>
  );
}
