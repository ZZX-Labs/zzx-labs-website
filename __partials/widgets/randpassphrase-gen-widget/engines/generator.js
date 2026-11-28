export const MAX_FILE=4_000_000, MAX_WORDS=250_000;
export const SEPARATORS=Object.freeze([{name:'Space',value:' '},{name:'Hyphen',value:'-'},{name:'Underscore',value:'_'},{name:'Colon',value:':'},{name:'Slash',value:'/'}]);
export const CASES=Object.freeze(['Original','Lowercase','Uppercase','Title case']);
const TOKEN=/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}._'’-]{0,127}$/u;
export function parseWordlist(text){
  if(typeof text!=='string'||text.length>MAX_FILE) throw Error('Wordlist exceeds 4 MB');
  const words=[],seen=new Set(),ids=new Set();let style=null,duplicates=0;
  for(const line of text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){
    const s=line.trim();if(!s||s.startsWith('#'))continue;
    const m=s.match(/^(\d+)\s+(\S+)$/u),numbered=Boolean(m);
    if(style===null)style=numbered;
    if(style!==numbered)throw Error('Do not mix numbered and plain entries');
    if(numbered){if(ids.has(m[1]))throw Error('Duplicate entry identifier');ids.add(m[1]);}
    const word=(numbered?m[2]:s).normalize('NFC');
    if(!TOKEN.test(word))throw Error('Invalid word: use one token per line (letters, numbers, or . _ - apostrophe)');
    if(seen.has(word)){duplicates++;continue;}seen.add(word);words.push(word);
    if(words.length>MAX_WORDS)throw Error('Wordlist exceeds 250,000 unique entries');
  }
  if(words.length<2)throw Error('At least two unique entries required');
  return {words,duplicates,numbered:style===true};
}
export function prepare(words,caseIndex,separator){
  if(!Number.isInteger(caseIndex)||!CASES[caseIndex]||!SEPARATORS.some(x=>x.value===separator))throw Error('Invalid format');
  const result=[],seen=new Set();
  for(const word of words){
    const v=(caseIndex===1?word.toLowerCase():caseIndex===2?word.toUpperCase():caseIndex===3?Array.from(word).map((c,i)=>i===0?c.toUpperCase():c.toLowerCase()).join(''):word).normalize('NFC');
    if(v.includes(separator))throw Error('Selected separator appears inside a word; choose another separator');
    if(!seen.has(v)){seen.add(v);result.push(v);}
  }
  if(result.length<2)throw Error('Formatting leaves fewer than two unique entries');
  return result;
}
export function uniformIndex(n,source=globalThis.crypto){
  if(!Number.isSafeInteger(n)||n<2||n>4294967296)throw Error('Invalid selection range');
  if(!source||typeof source.getRandomValues!=='function')throw Error('Native cryptographic RNG unavailable');
  const a=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;
  do{source.getRandomValues(a);}while(a[0]>=limit);
  const value=a[0]%n;a.fill(0);return value;
}
export function entropy(n,count){if(!Number.isInteger(n)||n<2||!Number.isInteger(count)||count<4||count>24)throw Error('Invalid entropy parameters');return count*Math.log2(n);}
export function generate(words,count,separator){
  entropy(words.length,count);
  return Array.from({length:count},()=>words[uniformIndex(words.length)]).join(separator);
}
