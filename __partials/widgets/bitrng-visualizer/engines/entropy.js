// Visual-only deterministic PRNG seeded from fresh CSPRNG bytes. Not cryptographic output.
export function visualRandom(bytes){let a=0x9e3779b9,b=0x243f6a88,c=0xb7e15162,d=0xdeadbeef;for(let i=0;i<bytes.length;i++){a=Math.imul(a^bytes[i],16777619);b=Math.imul(b+a,2246822519);c^=b>>>13;d=Math.imul(d^c,3266489917);}return ()=>{a|=0;b|=0;c|=0;d|=0;let t=(a+b|0)+d|0;d=d+1|0;a=b^b>>>9;b=c+(c<<3)|0;c=(c<<21|c>>>11)+t|0;return (t>>>0)/4294967296;};}
export function freshSeed(){return crypto.getRandomValues(new Uint8Array(64));}
