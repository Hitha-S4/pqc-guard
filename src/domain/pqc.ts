/**
 * Post-quantum posture classification for one TLS observation.
 *
 * Pure functions, shared by the background job (worker) and the UI (labels,
 * colors). The rules follow the threat model that matters today:
 * "harvest now, decrypt later". Recorded traffic is exposed once a
 * cryptographically relevant quantum computer exists, so the KEY EXCHANGE is
 * what decides urgency. Certificate signatures only need to be quantum-safe
 * before such a computer exists, so a classical signature is reported as a
 * note, not as the finding's risk.
 */

export type Posture = 'pqc' | 'hybrid' | 'classical' | 'legacy' | 'unknown'
export type Risk = 'critical' | 'high' | 'medium' | 'low'
export type Confidence = 'observed' | 'inferred'

/** One TLS handshake as parsed from a log line or scan row. */
export interface TlsObservation {
  host: string
  ip?: string
  port: number
  tlsVersion?: string
  /** Negotiated key-exchange group, by name or IANA code (e.g. "X25519MLKEM768" or "0x11ec"). */
  group?: string
  cipher?: string
  sigAlg?: string
  /** ClientHello size in bytes; only used when the group was not logged. */
  clientHelloBytes?: number
  timestamp?: string
}

export interface Classification {
  posture: Posture
  risk: Risk
  confidence: Confidence
  /** Canonical group name when we recognised it. */
  groupName?: string
  reason: string
  remediation: string
  /** True when the certificate signature is itself post-quantum (ML-DSA / SLH-DSA). */
  pqcSignature: boolean
}

type GroupKind = 'pqc' | 'hybrid' | 'hybrid-draft' | 'classical'

/** IANA TLS Supported Groups registry entries we recognise. */
const GROUPS: Record<string, { name: string; kind: GroupKind }> = {
  '0x0200': { name: 'MLKEM512', kind: 'pqc' },
  '0x0201': { name: 'MLKEM768', kind: 'pqc' },
  '0x0202': { name: 'MLKEM1024', kind: 'pqc' },
  '0x11eb': { name: 'SecP256r1MLKEM768', kind: 'hybrid' },
  '0x11ec': { name: 'X25519MLKEM768', kind: 'hybrid' },
  '0x11ed': { name: 'SecP384r1MLKEM1024', kind: 'hybrid' },
  '0x6399': { name: 'X25519Kyber768Draft00', kind: 'hybrid-draft' },
  '0x0017': { name: 'secp256r1', kind: 'classical' },
  '0x0018': { name: 'secp384r1', kind: 'classical' },
  '0x0019': { name: 'secp521r1', kind: 'classical' },
  '0x001d': { name: 'x25519', kind: 'classical' },
  '0x001e': { name: 'x448', kind: 'classical' },
  '0x0100': { name: 'ffdhe2048', kind: 'classical' },
  '0x0101': { name: 'ffdhe3072', kind: 'classical' },
  '0x0102': { name: 'ffdhe4096', kind: 'classical' },
  '0x0103': { name: 'ffdhe6144', kind: 'classical' },
  '0x0104': { name: 'ffdhe8192', kind: 'classical' },
}

/** Aliases tools print for the same groups (OpenSSL, Go, BoringSSL, Wireshark). */
const ALIASES: Record<string, string> = {
  mlkem512: '0x0200',
  mlkem768: '0x0201',
  mlkem1024: '0x0202',
  secp256r1mlkem768: '0x11eb',
  p256mlkem768: '0x11eb',
  x25519mlkem768: '0x11ec',
  secp384r1mlkem1024: '0x11ed',
  p384mlkem1024: '0x11ed',
  x25519kyber768draft00: '0x6399',
  x25519kyber768: '0x6399',
  secp256r1: '0x0017',
  prime256v1: '0x0017',
  p256: '0x0017',
  secp384r1: '0x0018',
  p384: '0x0018',
  secp521r1: '0x0019',
  p521: '0x0019',
  x25519: '0x001d',
  x448: '0x001e',
  ffdhe2048: '0x0100',
  ffdhe3072: '0x0101',
  ffdhe4096: '0x0102',
  ffdhe6144: '0x0103',
  ffdhe8192: '0x0104',
}

export function lookupGroup(raw: string | undefined): { name: string; kind: GroupKind } | null {
  if (!raw) return null
  const s = raw.trim().toLowerCase()
  if (!s) return null
  // Numeric forms: "0x11ec", "11ec", "4588".
  const hex = /^0x[0-9a-f]{1,4}$/.test(s)
    ? s
    : /^[0-9a-f]{4}$/.test(s) && (/[a-f]/.test(s) || s.startsWith('0'))
      ? `0x${s}`
      : /^\d+$/.test(s)
        ? `0x${Number(s).toString(16).padStart(4, '0')}`
        : null
  if (hex) {
    const padded = `0x${hex.slice(2).padStart(4, '0')}`
    return GROUPS[padded] ?? null
  }
  const key = ALIASES[s.replace(/[\s_-]/g, '')]
  return key ? GROUPS[key] : null
}

/** "TLS 1.3", "TLSv1.3", "tls1_3", "0x0304" all normalise to "1.3". */
export function normalizeTlsVersion(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const s = raw.trim().toLowerCase()
  if (s.includes('ssl')) return s.includes('2') ? 'SSLv2' : 'SSLv3'
  const codes: Record<string, string> = { '0x0301': '1.0', '0x0302': '1.1', '0x0303': '1.2', '0x0304': '1.3' }
  if (codes[s]) return codes[s]
  const m = s.match(/1[._]?([0-3])/)
  return m ? `1.${m[1]}` : undefined
}

/** TLS 1.2 suites named TLS_RSA_WITH_* use static RSA key transport: no forward secrecy. */
function isStaticRsaKeyExchange(cipher: string | undefined): boolean {
  if (!cipher) return false
  const c = cipher.toUpperCase().replace(/-/g, '_')
  return c.startsWith('TLS_RSA_WITH') || /^(AES|DES|RC4|CAMELLIA)/.test(c)
}

function isPqcSignature(sigAlg: string | undefined): boolean {
  if (!sigAlg) return false
  const s = sigAlg.toLowerCase().replace(/[\s_-]/g, '')
  return s.includes('mldsa') || s.includes('slhdsa') || s.includes('dilithium') || s.includes('sphincs')
}

/** An X25519MLKEM768 key share alone is 1,216 bytes, so a ClientHello this big almost always carries one. */
export const PQC_CLIENT_HELLO_THRESHOLD = 1200

export function classify(obs: TlsObservation): Classification {
  const version = normalizeTlsVersion(obs.tlsVersion)
  const group = lookupGroup(obs.group)
  const pqcSignature = isPqcSignature(obs.sigAlg)
  const sigNote = pqcSignature
    ? ' The certificate is signed with a post-quantum algorithm.'
    : ' Certificate authentication is still classical, which is lower urgency: it only has to be replaced before a quantum computer exists, not before traffic is recorded.'

  if (version === 'SSLv2' || version === 'SSLv3' || version === '1.0' || version === '1.1') {
    return {
      posture: 'legacy',
      risk: 'critical',
      confidence: 'observed',
      groupName: group?.name,
      reason: `Negotiated ${version.startsWith('SSL') ? version : `TLS ${version}`}, a deprecated protocol that is weak even against classical attackers.`,
      remediation: 'Disable TLS 1.1 and below, then enable TLS 1.3 with the X25519MLKEM768 hybrid group.',
      pqcSignature,
    }
  }

  if (!group && isStaticRsaKeyExchange(obs.cipher)) {
    return {
      posture: 'legacy',
      risk: 'critical',
      confidence: 'observed',
      reason: `Cipher ${obs.cipher} uses static RSA key transport: no forward secrecy, and one future key break exposes every recorded session.`,
      remediation: 'Remove TLS_RSA_* suites, prefer TLS 1.3, and enable the X25519MLKEM768 hybrid group.',
      pqcSignature,
    }
  }

  if (group) {
    switch (group.kind) {
      case 'pqc':
        return {
          posture: 'pqc',
          risk: 'low',
          confidence: 'observed',
          groupName: group.name,
          reason: `Key exchange uses ${group.name} (FIPS 203 ML-KEM), which is quantum-resistant.${sigNote}`,
          remediation: pqcSignature
            ? 'No action needed.'
            : 'No action needed for key exchange. Plan the move to ML-DSA certificates as CAs start issuing them.',
          pqcSignature,
        }
      case 'hybrid':
        return {
          posture: 'hybrid',
          risk: 'low',
          confidence: 'observed',
          groupName: group.name,
          reason: `Key exchange uses the hybrid group ${group.name}: an attacker must break both the classical curve and ML-KEM, so recorded traffic stays protected.${sigNote}`,
          remediation: 'No action needed for key exchange.',
          pqcSignature,
        }
      case 'hybrid-draft':
        return {
          posture: 'hybrid',
          risk: 'medium',
          confidence: 'observed',
          groupName: group.name,
          reason: `Key exchange uses ${group.name}, a pre-standard Kyber draft. It is quantum-resistant, but clients are dropping support for it.`,
          remediation: 'Upgrade the TLS library and switch to the standardized X25519MLKEM768 group (codepoint 0x11EC).',
          pqcSignature,
        }
      case 'classical':
        return {
          posture: 'classical',
          risk: 'high',
          confidence: 'observed',
          groupName: group.name,
          reason: `Key exchange uses ${group.name}, which Shor's algorithm breaks. Traffic recorded today can be decrypted later ("harvest now, decrypt later").${sigNote}`,
          remediation:
            version === '1.3'
              ? 'The server already speaks TLS 1.3, so this is a configuration change: enable X25519MLKEM768 (OpenSSL 3.5+, BoringSSL, Go 1.24+, or a CDN toggle).'
              : 'Upgrade to TLS 1.3 first (hybrid groups are TLS 1.3 only), then enable X25519MLKEM768.',
          pqcSignature,
        }
    }
  }

  if (obs.clientHelloBytes && obs.clientHelloBytes >= PQC_CLIENT_HELLO_THRESHOLD) {
    return {
      posture: 'hybrid',
      risk: 'medium',
      confidence: 'inferred',
      reason: `The negotiated group was not logged, but the ${obs.clientHelloBytes}-byte ClientHello is large enough to carry an ML-KEM key share. Treat this as likely hybrid until confirmed.`,
      remediation: 'Confirm with a scan that logs the negotiated group (see scripts/pqc-scan.sh).',
      pqcSignature,
    }
  }

  return {
    posture: 'unknown',
    risk: 'medium',
    confidence: 'inferred',
    reason: 'The log does not say which key-exchange group was negotiated, so quantum safety cannot be determined.',
    remediation: 'Re-scan this endpoint with a tool that records the negotiated group (see scripts/pqc-scan.sh).',
    pqcSignature,
  }
}

export const POSTURE_LABEL: Record<Posture, string> = {
  pqc: 'Post-quantum',
  hybrid: 'Hybrid PQC',
  classical: 'Classical',
  legacy: 'Legacy',
  unknown: 'Unknown',
}

export const RISK_ORDER: Record<Risk, number> = { critical: 0, high: 1, medium: 2, low: 3 }

/** Quantum-safe postures: recorded traffic stays confidential. */
export function isQuantumSafe(p: Posture): boolean {
  return p === 'pqc' || p === 'hybrid'
}
