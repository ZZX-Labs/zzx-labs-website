// Exact D6 rejection sampling. 252 accepted uint8 values = 42 per face.
export function rollD6(source=globalThis.crypto){if(!source?.getRandomValues)throw Error('Cryptographic RNG unavailable');const a=new Uint8Array(1);do{source.getRandomValues(a);}while(a[0]>=252);const n=1+a[0]%6;a.fill(0);return n;}
export function rollGroup(digits,source=globalThis.crypto){if(![4,5].includes(digits))throw Error('Invalid dice count');return Array.from({length:digits},()=>rollD6(source)).join('');}
export function lookup(list,code){if(typeof code!=='string'||code.length!==list.digits||!/^[1-6]+$/.test(code)||!list.map.has(code))throw Error(`Enter exactly ${list.digits} digits from 1 to 6`);return list.map.get(code);}
export function entropy(digits,count){if(![4,5].includes(digits)||!Number.isInteger(count)||count<4||count>24)throw Error('Invalid entropy parameters');return digits*count*Math.log2(6);}
