import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { clamp, ground, type Flight } from "./sim";

export const cameraLabels = [
  "Chase",
  "Wide chase",
  "Pilot · First person",
] as const;
export type CameraMode = 0 | 1 | 2;
export function cameraMode(value: unknown): CameraMode {
  return value === 1 || value === 2 ? value : 0;
}
export function cycleCamera(current: CameraMode): CameraMode {
  return current === 0 ? 2 : current === 2 ? 1 : 0;
}
export function togglePilot(
  current: CameraMode,
  previous: CameraMode,
): CameraMode {
  return current === 2 ? (previous === 1 ? 1 : 0) : 2;
}

const eye = new Vector3();
// Keep the eyes at the seat even when looking sideways. A pilot naturally
// counters some airframe movement when looking along the flight path.
export function placePilot(
  cam: PerspectiveCamera,
  f: Flight,
  body: Quaternion,
  pos: Vector3,
  pan: number,
  tilt: number,
) {
  const tremor = 0.003 * f.rpm * Math.sin(f.world * 47);
  eye.set(0.04, 0.65 + tremor, -2.25).applyQuaternion(body);
  cam.position.copy(pos).add(eye);
  cam.position.y = Math.max(
    cam.position.y,
    ground(cam.position.x, -cam.position.z, f.area) + 0.75,
  );
  const gaze = -0.03 + 0.26 * f.pitch + clamp(f.vy * 0.002, -0.025, 0.025);
  cam.rotation.set(gaze, -f.yaw, 0.76 * f.bank, "YXZ");
  cam.rotateY(-pan);
  cam.rotateX(tilt);
}
