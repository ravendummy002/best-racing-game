// A small seeded random generator (mulberry32): the same seed gives the same race,
// which is what makes the screenshot scenes repeatable and the rivals' behaviour
// deterministic when a seed is given.
export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random integer in [min, max) from a seeded generator. */
export function randomInt(random, min, max) {
  return min + Math.floor(random() * (max - min));
}

/** A random pick from an array, from a seeded generator. */
export function randomPick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/** Clamp a value into [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Wrap an index into [0, length). */
export function wrapIndex(index, length) {
  return ((index % length) + length) % length;
}

/** Format seconds as M:SS.t (1:23.4). */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

/** Ordinal for a race position: 1 -> "1st", 2 -> "2nd", 3 -> "3rd", else "4th". */
export function ordinal(place) {
  if (place === 1) return '1st';
  if (place === 2) return '2nd';
  if (place === 3) return '3rd';
  return `${place}th`;
}
