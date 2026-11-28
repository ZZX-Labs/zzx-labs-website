import {createRain} from './common.js';
export function create(p, random) {
  return createRain(p, random, {"chars": "ascii", "direction": "alternate", "asynchronous": true, "scan": false, "pulse": false});
}
