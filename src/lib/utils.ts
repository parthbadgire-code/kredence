export const truncateSig = (s: string) => `${s.slice(0, 6)}…${s.slice(-6)}`;
export const getExplorerUrl = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const getAddressExplorerUrl = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=devnet`;
export const getBlinkUrl = (origin: string, hash: string) =>
  `https://dial.to/?action=solana-action:${encodeURIComponent(
    `${origin}/api/actions/license?hash=${hash}`
  )}&cluster=devnet`;
