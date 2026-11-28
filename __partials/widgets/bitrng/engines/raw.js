// Existing conditioned seed engine, plus independent native CSPRNG output.
import {RAW_BITS,DIRECT_BITS,seed} from './config.js';
export const engineRaw={id:'raw',title:'Raw · WebCrypto seed',modes:RAW_BITS.map(n=>`${n}-bit`),async run({mode,entropyBytes}){if(!this.modes.includes(mode))throw Error('Unsupported raw size');const size=parseInt(mode,10)/8;seed(entropyBytes);if(entropyBytes.length<size)throw Error('Insufficient entropy bytes');return entropyBytes.slice(0,size);}};
export const engineDirect={id:'raw-direct',title:'Raw · Direct CSPRNG',modes:DIRECT_BITS.map(n=>`${n}-bit`),async run({mode}){if(!this.modes.includes(mode))throw Error('Unsupported raw size');return crypto.getRandomValues(new Uint8Array(parseInt(mode,10)/8));}};
