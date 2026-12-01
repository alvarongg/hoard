import { afterEach, describe, expect, it, vi } from "vitest";

import { CameraError, cameraAvailability, openCamera, setTorch, supportsTorch } from "./camera";

afterEach(() => vi.unstubAllGlobals());

function streamWith(capabilities: Record<string, unknown>) {
  const apply = vi.fn().mockResolvedValue(undefined);
  const track = { getCapabilities: () => capabilities, applyConstraints: apply, stop: vi.fn() };
  return { stream: { getVideoTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream, apply };
}

describe("camera", () => {
  it("reports an insecure context", () => {
    vi.stubGlobal("isSecureContext", false);
    expect(cameraAvailability()).toBe("insecure");
  });

  it("reports unsupported when mediaDevices is missing", () => {
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("navigator", { mediaDevices: undefined });
    expect(cameraAvailability()).toBe("unsupported");
  });

  it("maps NotAllowedError to denied", async () => {
    vi.stubGlobal("isSecureContext", true);
    const getUserMedia = vi.fn().mockRejectedValue(new DOMException("x", "NotAllowedError"));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    await expect(openCamera()).rejects.toMatchObject({ kind: "denied" });
  });

  it("maps NotFoundError to notFound", async () => {
    vi.stubGlobal("isSecureContext", true);
    const getUserMedia = vi.fn().mockRejectedValue(new DOMException("x", "NotFoundError"));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const error = await openCamera().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CameraError);
    expect((error as CameraError).kind).toBe("notFound");
  });

  it("requests the rear camera", async () => {
    vi.stubGlobal("isSecureContext", true);
    const getUserMedia = vi.fn().mockResolvedValue({});
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    await openCamera();
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
  });

  it("detects and toggles the torch", async () => {
    const { stream, apply } = streamWith({ torch: true });
    expect(supportsTorch(stream)).toBe(true);
    expect(await setTorch(stream, true)).toBe(true);
    expect(apply).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
  });

  it("returns false when the torch is unsupported", async () => {
    const { stream } = streamWith({});
    expect(supportsTorch(stream)).toBe(false);
    expect(await setTorch(stream, true)).toBe(false);
  });
});
