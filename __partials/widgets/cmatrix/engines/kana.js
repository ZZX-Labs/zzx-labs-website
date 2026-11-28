import {createRain} from './common.js';
export function create(p, random) {
  return createRain(p, random, {"chars": "kana", "direction": "down", "asynchronous": true, "scan": false, "pulse": false});
}
