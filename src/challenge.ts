// Course rules are deterministic. A replay or retry gets the same turns.
export const difficulties = ["Story", "Pilot", "Ace"] as const;
export type Difficulty = 0 | 1 | 2;
export function level(n: number): Difficulty {
  return n === 0 || n === 2 ? n : 1;
}
export function recordKey(mode: number, difficulty: number, seed: number) {
  const id = mode === 6 ? "day-" + seed : String(mode);
  // Keep pre-difficulty personal bests with the original route.
  return (
    id +
    (difficulty === 0 || mode === 4
      ? ""
      : "-" + difficulties[level(difficulty)])
  );
}
type Check = "bank" | "speed" | "swarm" | "";
type Task = { bank: -1 | 0 | 1; speed: number; swarm: boolean };
const rain: Check[] = [
  "",
  "speed",
  "bank",
  "swarm",
  "bank",
  "swarm",
  "speed",
  "bank",
  "bank",
  "swarm",
  "",
  "",
  "",
  "",
  "bank",
  "swarm",
  "speed",
  "bank",
  "swarm",
  "bank",
  "speed",
  "swarm",
  "bank",
];
const course: Check[] = [
  "bank",
  "swarm",
  "speed",
  "bank",
  "speed",
  "swarm",
  "bank",
];
export function challenge(
  mode: number,
  difficulty: Difficulty,
  index: number,
  kind: string,
  seed: number,
): Task {
  const task: Task = {
    bank: 0,
    speed: 0,
    swarm: kind === "swarm" || (mode === 0 && [15, 18, 21].includes(index)),
  };
  if (!difficulty || mode === 4) return task;
  const type =
    mode === 0
      ? rain[index]
      : kind === "gate" && index > 0
        ? course[(index + Math.floor(index / 3) + (seed % 7)) % course.length]
        : "";
  if (type === "swarm") task.swarm = true;
  if (type === "speed") task.speed = difficulty === 2 ? 258 : 222;
  if (type === "bank") {
    const right =
      mode === 0
        ? [4, 7, 14, 19].includes(index)
        : (index + Math.floor(index / 4) + seed) % 2 === 0;
    task.bank = right ? 1 : -1;
  }
  return task;
}
export function initialClock(mode: number, difficulty: Difficulty) {
  if (!difficulty)
    return mode === 5 ? 24 : mode === 6 ? 235 : mode === 3 ? 228 : 0;
  return (
    (difficulty === 2
      ? [0, 201, 194, 197, 0, 18, 192]
      : [0, 241, 229, 226, 0, 24, 221])[mode] ?? 0
  );
}
