/**
 * The analyst's reference library, indexed into the app's managed knowledge
 * base (folder "guidance") by src/server/guidance.ts.
 *
 * Written for this app as short summaries of public standards; each doc names
 * its primary source so the analyst can point a reader at the original.
 * Bump GUIDANCE_VERSION when any text changes so the index is refreshed.
 */

export const GUIDANCE_VERSION = 'v1'

export interface GuidanceDoc {
  /** File name in the knowledge base, also the citation label. */
  file: string
  title: string
  source: string
  body: string
}

export const GUIDANCE_DOCS: GuidanceDoc[] = [
  {
    file: 'fips-203-ml-kem.md',
    title: 'FIPS 203: ML-KEM key encapsulation',
    source: 'NIST FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard (August 2024)',
    body: `NIST published FIPS 203 on 13 August 2024. It standardizes ML-KEM, derived from CRYSTALS-Kyber, as the primary post-quantum key-encapsulation mechanism (KEM). A KEM replaces Diffie-Hellman style key agreement: one side encapsulates a shared secret to the other side's public key.

Parameter sets:
- ML-KEM-512: NIST security category 1 (comparable to AES-128).
- ML-KEM-768: category 3 (comparable to AES-192). This is the default choice for TLS and general use.
- ML-KEM-1024: category 5 (comparable to AES-256). Required by CNSA 2.0 for US national security systems.

Sizes for ML-KEM-768: encapsulation (public) key 1,184 bytes, ciphertext 1,088 bytes, shared secret 32 bytes. These are much larger than an X25519 key share (32 bytes), which is why post-quantum TLS handshakes have noticeably larger ClientHello messages.

Security basis: the hardness of the Module Learning With Errors (MLWE) problem, for which no efficient quantum algorithm is known. Shor's algorithm, which breaks RSA, finite-field Diffie-Hellman and elliptic-curve cryptography, does not apply.

In March 2025 NIST also selected HQC, a code-based KEM, as a backup to ML-KEM in case a weakness is found in lattice schemes; a draft standard for it is expected later.`,
  },
  {
    file: 'fips-204-205-signatures.md',
    title: 'FIPS 204 and 205: post-quantum signatures',
    source: 'NIST FIPS 204 (ML-DSA) and FIPS 205 (SLH-DSA), August 2024',
    body: `Alongside FIPS 203, NIST published two signature standards on 13 August 2024.

FIPS 204, ML-DSA (from CRYSTALS-Dilithium): a lattice-based signature and the general-purpose replacement for RSA and ECDSA signatures. Parameter sets ML-DSA-44, ML-DSA-65 and ML-DSA-87 (categories 2, 3 and 5). Public keys are about 1.3 to 2.6 KB and signatures about 2.4 to 4.6 KB, so certificate chains grow substantially.

FIPS 205, SLH-DSA (from SPHINCS+): a stateless hash-based signature. Its security rests only on hash functions, which makes it a conservative fallback, but signatures are large (roughly 8 to 50 KB) and signing is slow.

A fourth standard, FN-DSA (from Falcon), is planned as FIPS 206 with smaller signatures.

Why signatures are lower urgency than key exchange in TLS: a signature only has to resist forgery at the moment it is verified. An attacker who records traffic today gains nothing from breaking the certificate signature later, because the session is already over. Key exchange is different (see the harvest-now-decrypt-later note). Migrate key exchange first, then certificates once public CAs and browsers support ML-DSA certificates.`,
  },
  {
    file: 'nist-ir-8547-transition.md',
    title: 'NIST IR 8547: transition timeline',
    source: 'NIST IR 8547 (initial public draft, November 2024), Transition to Post-Quantum Cryptography Standards',
    body: `NIST IR 8547 sets out how US federal agencies should move off quantum-vulnerable public-key algorithms. In the November 2024 draft:

- Quantum-vulnerable algorithms are RSA, finite-field Diffie-Hellman (DH/MQV), elliptic-curve Diffie-Hellman (ECDH), ECDSA and EdDSA.
- Those algorithms at the 112-bit security level (for example RSA-2048 or P-224) are to be deprecated after 2030.
- All quantum-vulnerable public-key algorithms, at any key size, are to be disallowed after 2035.
- Hybrid schemes that combine a classical and a post-quantum algorithm are acceptable during the transition, as long as the post-quantum component is an approved algorithm such as ML-KEM.

Practical reading for a TLS inventory: every endpoint still negotiating x25519, secp256r1 or another classical group has a hard end date, and data sent over it today may need to stay confidential past that date. Symmetric cryptography (AES-128 and up, SHA-256 and up) is not on the disallow list; Grover's algorithm only halves effective strength.`,
  },
  {
    file: 'tls-hybrid-key-exchange.md',
    title: 'Hybrid ML-KEM key exchange in TLS 1.3',
    source: 'IETF draft-ietf-tls-ecdhe-mlkem; IANA TLS Supported Groups registry',
    body: `Deployed post-quantum TLS today means hybrid key exchange in TLS 1.3: the client sends a classical and an ML-KEM key share in one combined group, and the session key depends on both. An attacker must break both to read the traffic.

Standard groups (IANA TLS Supported Groups codepoints):
- X25519MLKEM768, 0x11EC: the default on the public web. Client key share 1,216 bytes (1,184 ML-KEM + 32 X25519); server share 1,120 bytes.
- SecP256r1MLKEM768, 0x11EB, and SecP384r1MLKEM1024, 0x11ED: for environments that require NIST curves (FIPS).
- Pure ML-KEM groups MLKEM512/768/1024 (0x0200 to 0x0202) exist for deployments that want no classical component.
- X25519Kyber768Draft00, 0x6399: the pre-standard Kyber draft. Chrome and Cloudflare used it in 2023 and 2024; Chrome 131 (November 2024) switched to X25519MLKEM768. Treat 0x6399 as something to upgrade.

Hybrid groups exist only in TLS 1.3. A TLS 1.2 endpoint cannot be made quantum-safe without first upgrading to TLS 1.3.

Support: OpenSSL 3.5 (April 2025) supports ML-KEM and offers X25519MLKEM768 by default; Go 1.24 enables it by default in crypto/tls; BoringSSL, rustls and current Chrome, Edge and Firefox support it; major CDNs enable it by default.

Typical remediation on a TLS 1.3 server built against OpenSSL 3.5:
- nginx: ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;
- OpenSSL config: Groups = X25519MLKEM768:X25519:P-256

Keep a classical fallback in the list so older clients still connect; they will simply not be protected until they upgrade.

Compatibility risk: the larger ClientHello no longer fits in one packet. Some older middleboxes and firewalls drop or mishandle split ClientHellos, so roll out gradually and watch handshake failure rates.`,
  },
  {
    file: 'harvest-now-decrypt-later.md',
    title: 'Harvest now, decrypt later, and how to prioritize',
    source: "NSA CNSA 2.0 advisory (September 2022); Mosca's risk model",
    body: `"Harvest now, decrypt later" (HNDL): an adversary records encrypted traffic today and stores it until a cryptographically relevant quantum computer can break the classical key exchange. Anything sent today over an endpoint that negotiates a classical group (x25519, P-256, RSA key transport, finite-field DH) is exposed to this, no matter how strong the symmetric cipher is.

Mosca's inequality is a simple way to decide urgency: if X (how long the data must stay secret) plus Y (how long migration will take) is greater than Z (years until a quantum computer can break the key exchange), the data is already at risk. Long-lived secrets such as health records, credentials, intellectual property and government data fail this test first.

Prioritize endpoints in this order:
1. Legacy protocol or static RSA key transport (TLS 1.1 and below, TLS_RSA_* suites): weak even classically, fix immediately.
2. Internet-facing endpoints carrying long-lived sensitive data over a classical group.
3. TLS 1.3 endpoints with a classical group: usually a configuration change, so cheap wins.
4. TLS 1.2-only endpoints: need a protocol upgrade first, so plan them as projects.
5. Internal service-to-service links.

CNSA 2.0 (NSA guidance for US national security systems) asks for web browsers, servers and cloud services to support and prefer CNSA 2.0 algorithms by 2025 and use them exclusively by 2033, with ML-KEM-1024 for key establishment and ML-DSA-87 for signatures.`,
  },
  {
    file: 'migration-playbook.md',
    title: 'PQC migration playbook for a TLS estate',
    source: 'Summary of common practice from NIST NCCoE Migration to PQC project and CISA PQC guidance',
    body: `1. Inventory. You cannot migrate what you cannot see. Record every TLS endpoint with its protocol version, negotiated group, cipher suite and certificate signature. Network-observed handshakes (for example Suricata TLS logs) catch services nobody documented; active scans confirm what a server is capable of.
2. Classify. Quantum-safe (hybrid or pure ML-KEM), classical, legacy, or unknown when the group was not recorded. Unknown is a visibility gap, not a pass.
3. Prioritize using data sensitivity, data lifetime and exposure (see the harvest-now-decrypt-later note).
4. Remediate. Upgrade TLS libraries (OpenSSL 3.5+, BoringSSL, Go 1.24+), enable TLS 1.3, add X25519MLKEM768 ahead of classical groups. Terminate at a CDN or load balancer that supports hybrid groups where the origin cannot be upgraded quickly.
5. Accept risk explicitly where you cannot fix yet, with an owner and a review date, so it does not silently become permanent.
6. Verify by rescanning. A change is not done until a scan observes the hybrid group being negotiated. Watch for regressions after library rollbacks or config drift.
7. Build crypto agility: make groups and algorithms configuration rather than code, so the next transition (for example a move to ML-DSA certificates, or HQC if ML-KEM is ever weakened) is cheap.`,
  },
]
