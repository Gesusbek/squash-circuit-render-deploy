import { isIP } from 'node:net';

function ipv4(value) {
  if (isIP(value)!==4) return null;
  return value.split('.').reduce((n,part)=>(n*256+Number(part))>>>0,0);
}
export function parseLanCidr(value) {
  const [address,prefixText,...extra]=String(value || '').split('/');
  const ip=ipv4(address), prefix=Number(prefixText);
  if (extra.length || ip===null || !/^\d{1,2}$/.test(prefixText || '') || prefix<0 || prefix>32)
    throw new Error('LAN_CIDR должен иметь вид 192.168.1.86/24.');
  const privateMin=address.startsWith('10.') ? 8 :
    (ip>>>20)===0xac1 ? 12 : (ip>>>16)===0xc0a8 ? 16 : null;
  if (privateMin===null || prefix<privateMin) throw new Error('LAN_CIDR должен задавать частную сеть.');
  const mask=prefix===0 ? 0 : (0xffffffff << (32-prefix))>>>0;
  const network=(ip & mask)>>>0;
  const subnet=[24,16,8,0].map(shift=>(network>>>shift)&255).join('.')+'/'+prefix;
  return {address,prefix,subnet,allows(remote) {
    const raw=String(remote || '').replace(/^::ffff:/i,'');
    if (raw==='::1' || raw==='localhost') return true;
    const candidate=ipv4(raw);
    return candidate!==null && ((candidate>>>24)===127 || ((candidate & mask)>>>0)===network);
  },allowsHost(host) {
    const name=String(host || '').split(':')[0].toLowerCase();
    return name===address || name==='localhost' || name==='127.0.0.1';
  }};
}
