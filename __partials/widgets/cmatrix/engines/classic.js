import {createRain} from './common.js';
export function create(p, random) {
  return createRain(p, random, {"chars": "ascii", "direction": "down", "asynchronous": false, "scan": false, "pulse": false});
}
