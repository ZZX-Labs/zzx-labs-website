import {createRain} from './common.js';
export function create(p, random) {
  return createRain(p, random, {"chars": "binary", "direction": "down", "asynchronous": true, "scan": false, "pulse": false});
}
