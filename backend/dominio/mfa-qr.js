// Vendored qrcode-generator (MIT), no network requests.
import qrcode from "../vendor/qrcode-generator.cjs";
export function qrAutenticador(segredo,usuario){
  if(!/^[A-Z2-7]{32}$/.test(segredo))throw Error("Chave TOTP inválida.");
  const issuer="Central Zen",label=encodeURIComponent(issuer+":"+String(usuario).slice(0,150));
  const uri="otpauth://totp/"+label+"?secret="+segredo+"&issuer="+encodeURIComponent(issuer)+"&algorithm=SHA1&digits=6&period=30";
  const qr=qrcode(0,"M");qr.addData(uri);qr.make();
  return qr.createDataURL(5,20);
}
