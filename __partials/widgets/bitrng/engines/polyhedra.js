// __partials/widgets/bitrng/engines/polyhedra.js
// Uniform dice via SHA-256 counter expansion + rejection sampling.
"use strict";
import {integer, LIMITS, seed} from "./config.js";

const enc = new TextEncoder();
const MODES = ["d2","d3","d4","d6","d8","d10","d10%","d12","d16","d20","d32","d64","d100","d14","d24","d30","d50","d60","d120","d256","d1000","dF","custom"];

function concatBytes(parts) {
  const chunks = parts.map((part) => part instanceof Uint8Array ? part : enc.encode(String(part)));
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}

function u32be(bytes, offset) {
  return (
    (bytes[offset] * 0x1000000) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  ) >>> 0;
}

async function uniformRolls(entropyBytes, sides, count, label) {
  const rolls = [];
  const range = 0x100000000;
  const limit = Math.floor(range / sides) * sides;
  let counter = 0;

  while (rolls.length < count) {
    const block = await sha256(concatBytes([
      "zzx-labs.bitrng.polyhedra.v2|",
      entropyBytes,
      "|",
      label,
      "|",
      String(counter++)
    ]));

    for (let i = 0; i + 3 < block.length && rolls.length < count; i += 4) {
      const value = u32be(block, i);
      if (value >= limit) continue;
      rolls.push((value % sides) + 1);
    }
  }

  return rolls;
}

export const enginePolyhedra = {
  id: "polyhedra",
  title: "Polyhedra · Dice",
  modes: MODES,

  async run({ mode, entropyBytes, count = 8, sides: customSides = 20 }) {
    if (!globalThis.crypto?.subtle) {
      throw new Error("Web Crypto digest API unavailable");
    }

    seed(entropyBytes);
    if (!MODES.includes(mode)) throw new Error("Unsupported dice mode");
    count = integer(count, 1, LIMITS.maxRolls, "Roll count");
    const sides = mode === "custom" ? integer(customSides, 2, LIMITS.maxSides, "Sides") : mode === "d10%" ? 100 : mode === "dF" ? 3 : Number(mode.slice(1));
    const label = mode === "custom" ? `d${sides}` : mode;
    const rolls = await uniformRolls(entropyBytes, sides, count, label);
    if (mode === "dF") for (let i=0;i<rolls.length;i++) rolls[i]-=2;

    return {
      type: "dice",
      label,
      sides,
      min: mode === "dF" ? -1 : 1,
      max: mode === "dF" ? 1 : sides,
      rolls,
      bits: null
    };
  }
};
