import {seed} from './config.js';
// Domain-separated HMAC of a public label with the secret conditioned seed as key.
export const engineHMAC={id:'hmac',title:'HMAC · SHA-2',modes:['SHA-256','SHA-384','SHA-512'],async run({mode,entropyBytes}){if(!this.modes.includes(mode))throw Error('Unsupported HMAC algorithm');const key=await crypto.subtle.importKey('raw',seed(entropyBytes),{name:'HMAC',hash:mode},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('zzx-labs.bitrng.hmac.v1|'+mode)));}};
