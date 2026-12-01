/** Camera access helpers (getUserMedia needs HTTPS or localhost). */

export type CameraErrorKind =
  | "insecure"
  | "unsupported"
  | "denied"
  | "notFound"
  | "unknown";

export class CameraError extends Error {
  readonly kind: CameraErrorKind;

  constructor(kind: CameraErrorKind, message: string) {
    super(message);
    this.name = "CameraError";
    this.kind = kind;
  }
}

interface TorchCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface TorchConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

/** True when the page may use the camera (secure context + API present). */
export function cameraAvailability(): CameraErrorKind | "ok" {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "insecure";
  }
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  return "ok";
}

function classify(error: unknown): CameraError {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new CameraError("denied", name);
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return new CameraError("notFound", name);
  }
  return new CameraError("unknown", name || String(error));
}

/** Opens the rear camera when available. Throws {@link CameraError}. */
export async function openCamera(
  extra: MediaTrackConstraints = {},
): Promise<MediaStream> {
  const availability = cameraAvailability();
  if (availability !== "ok") {
    throw new CameraError(availability, availability);
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, ...extra },
      audio: false,
    });
  } catch (error) {
    throw classify(error);
  }
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Whether the active video track exposes a flashlight. */
export function supportsTorch(stream: MediaStream | null): boolean {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== "function") return false;
  return Boolean((track.getCapabilities() as TorchCapabilities).torch);
}

export async function setTorch(
  stream: MediaStream | null,
  on: boolean,
): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || !supportsTorch(stream)) return false;
  const constraint: TorchConstraintSet = { torch: on };
  try {
    await track.applyConstraints({ advanced: [constraint] });
    return true;
  } catch {
    return false;
  }
}

/** Grabs the current video frame as a JPEG blob. */
export function captureFrame(
  video: HTMLVideoElement,
  quality = 0.85,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context || canvas.width === 0) return Promise.resolve(null);
  context.drawImage(video, 0, 0);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}
