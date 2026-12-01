import { PublicKey } from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID || "EMrHDb9yk3cjnnj2czRa7MRi6PTjWJukUnZ2Zt3jWNv6"
);

export const BUBBLEGUM_PROGRAM_ID = new PublicKey(
  "BGUMAp9Gq7iTEuizy4pqaxsTyUCBK68MDfK752saRPUY"
);

export const SPL_NOOP_PROGRAM_ID = new PublicKey(
  "noopb9bkMVfRPU8AsbpTUg8AQkHtKwMYZiFUjNRtMmV"
);

export const SPL_ACCOUNT_COMPRESSION_ID = new PublicKey(
  "cmtDvXumGCrqC1Age74AVPhSRVXJMd8PJS91L8KbNCK"
);

export const MERKLE_TREE_ADDRESS = new PublicKey(
  "2mqhJoNYHuAfTQD2prVPUiNbtTCYVZ48Y5rWy1VciNYM"
);

export const KRED_REP_MINT = new PublicKey(
  "6u6qVLPhpwyMy9PbtAA1P8q1PKG1615mohCW6HcuXEAB"
);

export const LICENSE_FEE_LAMPORTS = 100_000_000; // 0.1 SOL
export const CHALLENGER_STAKE_SOL = 0.05;
export const DISPUTE_ACCOUNT_SIZE = 235;
export const CONTENT_ACCOUNT_SIZE = 500;
export const DISPUTE_CUTOFF_TIMESTAMP = 1786891742;

/** Derives the ContentRecord PDA for a given pHash.
 *  The pHash (64 hex chars = 64 bytes) is split into two 32-byte seeds
 *  to stay within Solana's 32-byte-per-seed limit.
 */
export function deriveContentRecordPDA(pHash: string): [PublicKey, number] {
  const pHashBytes = Buffer.from(pHash); // 64 bytes (ASCII hex chars)
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("content_v2"),
      pHashBytes.slice(0, 32),  // first 32 bytes
      pHashBytes.slice(32, 64), // second 32 bytes
    ],
    PROGRAM_ID
  );
}

/** Derives the DisputeRecord PDA for a given ContentRecord PDA. */
export function deriveDisputePDA(contentRecordPda: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("dispute"), contentRecordPda.toBuffer()],
    PROGRAM_ID
  );
}

/** Derives the VoteReceipt PDA for a voter on a specific dispute. */
export function deriveVoteReceiptPDA(disputePda: PublicKey, voter: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vote_receipt"), disputePda.toBuffer(), voter.toBuffer()],
    PROGRAM_ID
  );
}

/** Derives the KRED_REP mint authority PDA. */
export function deriveMintAuthorityPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from("mint_authority")], PROGRAM_ID);
}

/** Converts ipfs:// URIs into a Pinata HTTPS gateway URL. */
export function resolveIpfsUrl(uri?: string | null): string | null {
  if (!uri) return null;
  if (uri.startsWith("ipfs://")) {
    return uri.replace("ipfs://", "https://gateway.pinata.cloud/ipfs/");
  }
  return uri;
}

/** Persists a purchased license hash in localStorage for the Profile page. */
export function saveLocalLicense(walletAddress: string, hash: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = `licenses_${walletAddress}`;
    const stored: string[] = JSON.parse(localStorage.getItem(key) || "[]");
    if (!stored.includes(hash)) {
      stored.push(hash);
      localStorage.setItem(key, JSON.stringify(stored));
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

/** Checks whether a license hash is recorded locally for the given wallet. */
export function hasLocalLicense(walletAddress: string, hash: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = `licenses_${walletAddress}`;
    const stored: string[] = JSON.parse(localStorage.getItem(key) || "[]");
    return stored.includes(hash);
  } catch {
    return false;
  }
}
