// PKCS#12 for the EAS certificate backup, in the format ipa-resign's buildPkcs12/parsePkcs12
// (src/core/csr.ts in expo/apple-resign) write and read, which is what sign-web stores in EAS.
// ipa-resign exports them from `ipa-resign/core`, but requiring that bundle takes ~200 ms on
// Hermes and adds ~400 KB to the CLI's bytecode for these two functions; the tests check the two
// stay compatible.
//
// The p12 is encrypted with PBE-SHA1-3DES and MACed with SHA-1 (node-forge's PKCS#12 KDF, 2048
// iterations), not PBKDF2, so it is quick on Hermes, where node-forge's PBKDF2 is slow.

import forge from 'node-forge';

/** The password ipa-resign and sign-web give the p12s they store. */
export const P12_PASSWORD = 'orbit';

const toBinary = (bytes: Uint8Array) => Buffer.from(bytes).toString('binary');
const fromBinary = (binary: string) => new Uint8Array(Buffer.from(binary, 'binary'));

/** A p12 holding the key and the certificate, as ipa-resign's buildPkcs12 builds it. */
export function buildPkcs12(
  privateKeyPem: string,
  certDer: Uint8Array,
  password = P12_PASSWORD
): Uint8Array {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const cert = forge.pki.certificateFromAsn1(
    forge.asn1.fromDer(forge.util.createBuffer(toBinary(certDer)))
  );
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privateKey, [cert], password, {
    algorithm: '3des',
    friendlyName: cert.subject.getField('CN')?.value ?? 'apple-resign',
  });
  return fromBinary(forge.asn1.toDer(p12Asn1).getBytes());
}

/**
 * The key and the certificate in a p12. Throws on a wrong password or a p12 without both.
 */
export function parsePkcs12(
  p12: Uint8Array,
  password = P12_PASSWORD
): { privateKeyPem: string; certDer: Uint8Array } {
  const parsed = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer(forge.util.createBuffer(toBinary(p12))),
    password
  );
  const { pkcs8ShroudedKeyBag, keyBag, certBag } = forge.pki.oids;
  const key =
    parsed.getBags({ bagType: pkcs8ShroudedKeyBag })[pkcs8ShroudedKeyBag]?.[0]?.key ??
    parsed.getBags({ bagType: keyBag })[keyBag]?.[0]?.key;
  const cert = parsed.getBags({ bagType: certBag })[certBag]?.[0]?.cert;
  if (!key || !cert) throw new Error('PKCS#12 has no private key + certificate pair');
  return {
    privateKeyPem: forge.pki.privateKeyToPem(key),
    certDer: fromBinary(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes()),
  };
}
