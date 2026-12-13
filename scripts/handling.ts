// Compare identical maneuvers on the fixed-step simulation, independent of GPU speed.
import { Flight, defaults, step } from "../src/sim";
function setup(thrust: number) {
  const f = new Flight({ ...defaults(), assist: false }, 4, 1, () => {});
  f.y = f.alt = 100;
  for (let i = 0; i < 15 / step; i++)
    f.update({ thrust, turn: 0, lift: 0, burn: false });
  return f;
}
const results = [0.3, 0.6, 1].map((thrust) => {
  const brake = setup(thrust);
  const startD = brake.d,
    startSpeed = brake.speed;
  let ticks = 0;
  while (Math.abs(brake.speed) > 1 && ticks < 20 / step) {
    brake.update({ thrust: 0, turn: 0, lift: 0, burn: false });
    ticks++;
  }
  const turn = setup(thrust),
    yaw = turn.yaw;
  let length = 0;
  for (let i = 0; i < 4 / step; i++) {
    turn.update({ thrust, turn: 0.7, lift: 0, burn: false });
    length += Math.hypot(turn.vx, turn.vz) * step;
  }
  return {
    thrust,
    speedMps: startSpeed.toFixed(1),
    stopSeconds: (ticks * step).toFixed(2),
    stopMeters: (brake.d - startD).toFixed(1),
    turnRadiusMeters: (length / (turn.yaw - yaw)).toFixed(1),
  };
});
console.table(results);
