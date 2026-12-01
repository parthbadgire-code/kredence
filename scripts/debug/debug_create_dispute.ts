import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";

const IDL = JSON.parse(fs.readFileSync("./src/lib/idl.json", "utf-8"));
const connection = new Connection("https://api.devnet.solana.com", "confirmed");

// Load a dummy keypair to act as the challenger
const challengerKeypair = Keypair.generate();
const wallet = new Wallet(challengerKeypair);
const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
const program = new Program(IDL, provider);

async function main() {
  try {
    console.log("Airdropping to challenger...", challengerKeypair.publicKey.toBase58());
    const sig = await connection.requestAirdrop(challengerKeypair.publicKey, 1e9);
    await connection.confirmTransaction(sig, "confirmed");
    console.log("Airdrop complete!");

    // We need a dummy content record. Let's just use a random PDA
    const contentRecordPda = PublicKey.findProgramAddressSync([Buffer.from("dummy")], program.programId)[0];
    const creatorPubkey = Keypair.generate().publicKey;

    const [disputeRecordPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("dispute"), contentRecordPda.toBuffer()],
      program.programId
    );

    console.log("Sending createDispute...");
    const tx = await program.methods
      .createDispute("ipfs://dummy")
      .accounts({
        disputeRecord: disputeRecordPda,
        contentRecord: contentRecordPda,
        contentMint: contentRecordPda,
        creator: creatorPubkey,
        challenger: challengerKeypair.publicKey,
        systemProgram: SystemProgram.programId,
      } as any)
      .rpc();
    
    console.log("Success! Tx:", tx);
  } catch (err: any) {
    console.error("Failed:", err.message);
    if (err.logs) {
      console.error("Logs:", err.logs);
    }
  }
}
main();
