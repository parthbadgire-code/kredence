import { Connection } from "@solana/web3.js";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";

const IDL = JSON.parse(fs.readFileSync("./src/lib/idl.json", "utf-8"));
// Use a more reliable Devnet RPC if possible, or testnets.
const connection = new Connection("https://api.devnet.solana.com", "confirmed");

// Dummy wallet
const wallet = {
  publicKey: (null as any),
  signTransaction: () => Promise.reject(),
  signAllTransactions: () => Promise.reject(),
};
const provider = new AnchorProvider(connection, wallet as any, { commitment: "confirmed" });
const program = new Program(IDL, provider);

async function main() {
  const rawAccounts = await connection.getProgramAccounts(program.programId, {
      dataSlice: { offset: 0, length: 0 } // Just get pubkeys to avoid payload limits
  });
  console.log(`Found ${rawAccounts.length} total accounts`);
}
main();
