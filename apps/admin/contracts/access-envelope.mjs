// Offline credential envelope contract. No storage, SDK, route or key source.
// Candidate only: bind the provider access token to the local managed session.
// Never persist refresh tokens, password, OTP or enrollment secrets here.
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
const MAX_AGE=8*60*60*1000;
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const token=x=>typeof x==='string'&&x.length>0&&Buffer.byteLength(x,'utf8')<=16384&&/^[A-Za-z0-9._~-]+$/.test(x);
const keyId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(x);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const bindingKeys=['lifecycleId','handleDigest','userId','providerSessionId','issuedAtMs','expiresAtMs'];
function validBinding(b,now) {
  return exact(b,bindingKeys)&&uuid(b.lifecycleId)&&digest(b.handleDigest)&&uuid(b.userId)&&uuid(b.providerSessionId)&&
    time(b.issuedAtMs)&&time(b.expiresAtMs)&&time(now)&&b.issuedAtMs<=now&&now<b.expiresAtMs&&
    b.expiresAtMs-b.issuedAtMs<=MAX_AGE;
}
function aad(b,id) {
  return Buffer.from(JSON.stringify(['stallight-admin-access-envelope-v1',id,...bindingKeys.map(k=>b[k])]),'utf8');
}
function bytes(value,max,exactSize) {
  if(typeof value!=='string'||value.length>Math.ceil(max*4/3)||!/^[A-Za-z0-9_-]+$/.test(value))return null;
  const b=Buffer.from(value,'base64url');
  return b.length<=max&&(exactSize===undefined||b.length===exactSize)&&b.toString('base64url')===value?b:null;
}
// Keys are supplied explicitly from a separately reviewed server-owned keyring.
// No fallback key, environment discovery, provider network or token refresh.
export function createAccessEnvelope({keys,activeKeyId,now}) {
  if(!(keys instanceof Map)||!keyId(activeKeyId)||typeof now!=='function'||!keys.has(activeKeyId)||
    keys.size<1||keys.size>4)throw Error('Access envelope unavailable');
  const ring=new Map();
  for(const [id,key] of keys) {
    if(!keyId(id)||!Buffer.isBuffer(key)||key.length!==32)throw Error('Access envelope unavailable');
    ring.set(id,Buffer.from(key));
  }
  return Object.freeze({
    seal(input) {
      try {
        if(!exact(input,['binding','accessToken','providerExpiresAtMs'])||
          !validBinding(input.binding,now())||!token(input.accessToken)||
          !time(input.providerExpiresAtMs)||input.binding.expiresAtMs>input.providerExpiresAtMs)return null;
        const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',ring.get(activeKeyId),iv);
        cipher.setAAD(aad(input.binding,activeKeyId));
        const encrypted=Buffer.concat([cipher.update(input.accessToken,'utf8'),cipher.final()]);
        return Object.freeze({version:1,keyId:activeKeyId,nonce:iv.toString('base64url'),
          ciphertext:encrypted.toString('base64url'),tag:cipher.getAuthTag().toString('base64url')});
      }catch{return null;}
    },
    // Caller must obtain current authoritative local binding and revocation state;
    // successful decryption by itself is never identity or authorization.
    open(binding,record) {
      try {
        if(!validBinding(binding,now())||!exact(record,['version','keyId','nonce','ciphertext','tag'])||
          record.version!==1||!keyId(record.keyId)||!ring.has(record.keyId))return null;
        const iv=bytes(record.nonce,12,12),tag=bytes(record.tag,16,16),encrypted=bytes(record.ciphertext,16384);
        if(!iv||!tag||!encrypted)return null;
        const decipher=createDecipheriv('aes-256-gcm',ring.get(record.keyId),iv);
        decipher.setAAD(aad(binding,record.keyId));decipher.setAuthTag(tag);
        const accessToken=Buffer.concat([decipher.update(encrypted),decipher.final()]).toString('utf8');
        return token(accessToken)&&validBinding(binding,now())?accessToken:null;
      }catch{return null;}
    }
  });
}
