// Original, deterministic public mapping; NOT an official Diceware/EFF wordlist.
export const MAX_FILE=4_000_000;
const A='amber ancient arctic autumn azure bright brisk bronze calm cedar clear cloud cobalt coral cosmic crimson crystal dawn deep desert distant dusky eastern ember emerald evening faint fern forest frost gentle golden granite green hidden high'.split(' ');
const B='anchor apple arch arrow atlas badger basin beacon birch bloom brook canyon castle cave cliff comet crane creek crown delta dune eagle elm falcon feather field finch flame flute forge fox garden glade globe grove harbor'.split(' ');
const C='moon star sun lake hill sky'.split(' ');
export function keyAt(i,digits){if(![4,5].includes(digits)||!Number.isInteger(i)||i<0||i>=6**digits)throw Error('Invalid dice index');return i.toString(6).padStart(digits,'0').replace(/\d/g,n=>String(Number(n)+1));}
export const BUILTIN={name:'ZZX compound / 5 D6',digits:5,map:new Map(A.flatMap(a=>B.flatMap(b=>C.map(c=>`${a}.${b}.${c}`))).map((w,i)=>[keyAt(i,5),w]))};
if(A.length!==36||B.length!==36||BUILTIN.map.size!==7776||new Set(BUILTIN.map.values()).size!==7776)throw Error('Invalid built-in vocabulary');
const TOKEN=/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}._'’-]{0,127}$/u;
export function parseNumbered(text){
 if(typeof text!=='string'||text.length>MAX_FILE)throw Error('Wordlist exceeds 4 MB');
 const map=new Map(),words=new Set();let digits=0;
 for(const line of text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){
  const s=line.trim();if(!s||s.startsWith('#'))continue;
  const m=s.match(/^([1-6]{4,5})\s+(\S+)$/u);if(!m)throw Error('Expected four or five D6 digits and one word per line');
  if(!digits)digits=m[1].length;if(m[1].length!==digits)throw Error('Mixed dice lengths');
  const w=m[2].normalize('NFC');if(!TOKEN.test(w))throw Error('Invalid wordlist token');
  if(map.has(m[1]))throw Error('Duplicate dice code');if(words.has(w))throw Error('Duplicate word');
  map.set(m[1],w);words.add(w);
 }
 if(!digits||map.size!==6**digits)throw Error('Incomplete wordlist: all dice codes are required');
 return {name:'Imported numbered list',digits,map};
}
export const SEPARATORS=[['Space',' '],['Hyphen','-'],['Underscore','_'],['Colon',':'],['Slash','/']];
export const CASES=['Original','Lowercase','Uppercase','Title case'];
export function formatList(list,caseIndex,sep){
 if(!CASES[caseIndex]||!SEPARATORS.some(s=>s[1]===sep))throw Error('Invalid format');
 const map=new Map(),seen=new Set();for(const [code,w] of list.map){
  const v=(caseIndex===1?w.toLowerCase():caseIndex===2?w.toUpperCase():caseIndex===3?w[0].toUpperCase()+w.slice(1).toLowerCase():w).normalize('NFC');
  if(v.includes(sep))throw Error('Separator collides with a word');if(seen.has(v))throw Error('Formatting creates duplicate words; use another case');
  seen.add(v);map.set(code,v);
 }return {...list,map};
}
