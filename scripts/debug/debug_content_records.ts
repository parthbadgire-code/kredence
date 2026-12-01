import { Connection, PublicKey } from "@solana/web3.js";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";

const IDL = JSON.parse(fs.readFileSync("./src/lib/idl.json", "utf-8"));
const connection = new Connection("https://api.devnet.solana.com", "confirmed");

// Dummy wallet
const wallet = {
  publicKey: PublicKey.default,
  signTransaction: () => Promise.reject(),
  signAllTransactions: () => Promise.reject(),
};
const provider = new AnchorProvider(connection, wallet as any, { commitment: "confirmed" });
const program = new Program(IDL, provider);

async function main() {
  try {
    console.log("Fetching content records...");
    const rawAccounts = await connection.getProgramAccounts(program.programId);
    console.log(`Found ${rawAccounts.length} total accounts`);
    
    // Check lengths
    const lengths = rawAccounts.map(a => a.account.data.length);
    console.log("Account sizes:", [...new Set(lengths)]);
    
    const records = await (program.account as any).contentRecord.all();
    console.log(`Successfully deserialized ${records.length} content records`);
  } catch (err: any) {
    console.error("Failed:", err.message);
  }
}
main();
