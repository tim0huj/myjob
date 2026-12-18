"use client";

import { useEffect, useRef, useState } from "react";

export type Photo = { data: string; media_type: "image/jpeg" }; // data: base64

export type PhotoText = {
  upload: string;
  camera: string;
  shoot: string;
  cancel: string;
  change: string;
  remove: string;
  ready: string;
  cameraFailed: string;
  notImage: string;
};

const SIDE = 640; // the longest side sent on; enough to read hair, glasses and skin tone

// Shrinks whatever was chosen to a small JPEG, which also drops the file's
// hidden details (place, time, device).
function shrink(source: CanvasImageSource, width: number, height: number): Photo {
  const scale = Math.min(1, SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL("image/jpeg", 0.85).split(",")[1], media_type: "image/jpeg" };
}

// Takes an ID-style photo from a file or the camera. The photo stays in the
// page's memory only: it is not written to the browser's storage.
export function PhotoPicker({
  photo,
  onChange,
  text,
  disabled,
}: {
  photo: Photo | null;
  onChange: (photo: Photo | null) => void;
  text: PhotoText;
  disabled?: boolean;
}) {
  const [shooting, setShooting] = useState(false);
  const [problem, setProblem] = useState<"cameraFailed" | "notImage" | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const closeCamera = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setShooting(false);
  };
  // Never leave the camera on after the picker goes away.
  useEffect(() => () => stream.current?.getTracks().forEach((track) => track.stop()), []);

  async function fromFile(file: File | undefined) {
    setProblem(null);
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      onChange(shrink(image, image.width, image.height));
      image.close();
    } catch {
      setProblem("notImage");
    }
  }

  async function openCamera() {
    setProblem(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      setShooting(true);
      // The video element appears with the state change above.
      requestAnimationFrame(() => {
        if (video.current) video.current.srcObject = stream.current;
      });
    } catch {
      setProblem("cameraFailed");
    }
  }

  function shoot() {
    const view = video.current;
    if (!view || !view.videoWidth) return;
    onChange(shrink(view, view.videoWidth, view.videoHeight));
    closeCamera();
  }

  if (shooting) {
    return (
      <div className="photo">
        <video ref={video} autoPlay playsInline muted />
        <div className="actions">
          <button type="button" onClick={shoot}>
            {text.shoot}
          </button>
          <button type="button" className="quiet" onClick={closeCamera}>
            {text.cancel}
          </button>
        </div>
      </div>
    );
  }

  const fileInput = (label: string, quiet: boolean) => (
    <label className={quiet ? "button quiet" : "button"} aria-disabled={disabled}>
      <input
        type="file"
        accept="image/*"
        disabled={disabled}
        onChange={(event) => {
          void fromFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {label}
    </label>
  );

  return (
    <div className="photo">
      {photo && (
        <div className="photo-ready">
          {/* A preview of the picture held in memory; nothing to optimise or fetch. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:${photo.media_type};base64,${photo.data}`} alt="" />
          <span>{text.ready}</span>
        </div>
      )}
      <div className="actions">
        {fileInput(photo ? text.change : text.upload, Boolean(photo))}
        <button type="button" className="quiet" disabled={disabled} onClick={openCamera}>
          {text.camera}
        </button>
        {photo && (
          <button type="button" className="quiet" disabled={disabled} onClick={() => onChange(null)}>
            {text.remove}
          </button>
        )}
      </div>
      {problem && (
        <p className="error" role="alert">
          {text[problem]}
        </p>
      )}
    </div>
  );
}
