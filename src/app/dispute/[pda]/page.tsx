"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Program, AnchorProvider, Idl } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import IDL from "@/lib/idl.json";
import BackgroundCanvas from "@/components/BackgroundCanvas";
import { useToast } from "@/components/ToastProvider";
import {
  KRED_REP_MINT,
  deriveMintAuthorityPDA,
  deriveVoteReceiptPDA,
  resolveIpfsUrl,
} from "@/lib/constants";
import { getAddressExplorerUrl, truncateSig } from "@/lib/utils";
import {
  Gavel,
  Clock,
  ExternalLink,
  ShieldCheck,
  ArrowLeft,
  Loader2,
  Link as LinkIcon,
  Image as ImageIcon,
  AlertTriangle,
} from "lucide-react";
import Link from "next/link";

export default function DisputePage() {
  const params = useParams();
  const pdaStr = params.pda as string;

  const { connection } = useConnection();
  const wallet = useWallet();
  const { showToast } = useToast();

  const [disputeData, setDisputeData] = useState<any>(null);
  const [contentData, setContentData] = useState<{
    pHash: string;
    commitTime: number;
    imageUrl: string | null;
  } | null>(null);
  const [evidenceData, setEvidenceData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [timeLeft, setTimeLeft] = useState(0);
  const [hasVoteReceipt, setHasVoteReceipt] = useState(false);
  const [votedFor, setVotedFor] = useState<number | null>(null);
  const [myVoteWeight, setMyVoteWeight] = useState(0);
  const [hasClaimed, setHasClaimed] = useState(false);

  const [isVoting, setIsVoting] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);

  const getProgram = useCallback(() => {
    const providerWallet = wallet.publicKey
      ? wallet
      : {
          publicKey: null,
          signTransaction: () => Promise.reject(),
          signAllTransactions: () => Promise.reject(),
        };
    const provider = new AnchorProvider(connection, providerWallet as any, {
      commitment: "confirmed",
    });
    return new Program(IDL as Idl, provider);
  }, [connection, wallet]);

  const fetchDispute = useCallback(async () => {
    try {
      const program = getProgram();
      const pda = new PublicKey(pdaStr);
      const acctInfo = await connection.getAccountInfo(pda);

      if (!acctInfo) {
        setIsLoading(false);
        return;
      }

      const decoded = program.coder.accounts.decode("disputeRecord", acctInfo.data);
      setDisputeData(decoded);

      // Fetch disputed ContentRecord + IPFS artwork for side-by-side comparison
      try {
        const contentRec = await (program.account as any).contentRecord.fetch(decoded.contentMint);
        let originalImage: string | null = null;
        const resolvedMeta = resolveIpfsUrl(contentRec.metadataUri);
        if (resolvedMeta) {
          try {
            const metaRes = await fetch(resolvedMeta);
            const metaJson = await metaRes.json();
            originalImage = resolveIpfsUrl(metaJson.image);
          } catch (e) {
            console.error("Failed to fetch original content IPFS metadata", e);
          }
        }
        setContentData({
          pHash: contentRec.pHash,
          commitTime: contentRec.commitTime.toNumber(),
          imageUrl: originalImage,
        });
      } catch (e) {
        console.error("Failed to fetch contentRecord", e);
      }

      // Fetch challenger evidence from IPFS
      const resolvedEvidence = resolveIpfsUrl(decoded.evidenceUrl);
      if (resolvedEvidence) {
        try {
          const res = await fetch(resolvedEvidence);
          const json = await res.json();
          setEvidenceData(json);
        } catch (e) {
          console.error("Failed to fetch IPFS evidence metadata", e);
        }
      }

      if (wallet.publicKey) {
        const [voteReceiptPda] = deriveVoteReceiptPDA(pda, wallet.publicKey);
        const voteAcct = await connection.getAccountInfo(voteReceiptPda);
        if (voteAcct) {
          setHasVoteReceipt(true);
          if (voteAcct.data.length >= 82) {
            setVotedFor(voteAcct.data[72]);
            setMyVoteWeight(Number(voteAcct.data.readBigUInt64LE(73)));
            setHasClaimed(voteAcct.data[81] === 1);
          } else if (voteAcct.data.length >= 81) {
            setVotedFor(voteAcct.data[72]);
            setMyVoteWeight(Number(voteAcct.data.readBigUInt64LE(73)));
          }
        } else {
          setHasVoteReceipt(false);
          setVotedFor(null);
          setMyVoteWeight(0);
          setHasClaimed(false);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, [connection, getProgram, pdaStr, wallet.publicKey]);

  useEffect(() => {
    if (pdaStr) {
      fetchDispute();
      const id = setInterval(fetchDispute, 15000);
      return () => clearInterval(id);
    }
  }, [pdaStr, fetchDispute]);

  useEffect(() => {
    if (!disputeData) return;
    if (disputeData.isResolved) {
      setTimeLeft(0);
      return;
    }
    const end = disputeData.endTime.toNumber();
    const tick = () => setTimeLeft(Math.max(0, end - Math.floor(Date.now() / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [disputeData]);

  if (isLoading) {
    return (
      <main className="min-h-screen bg-[#050505] text-[#e5e5e7] flex items-center justify-center">
        <BackgroundCanvas />
        <Loader2 className="animate-spin text-purple-500 z-10" size={48} />
      </main>
    );
  }

  if (!disputeData) {
    return (
      <main className="min-h-screen bg-[#050505] text-[#e5e5e7] flex flex-col items-center justify-center gap-4">
        <BackgroundCanvas />
        <h1 className="text-2xl font-bold z-10">Dispute Not Found</h1>
        <Link href="/feed" className="z-10 text-purple-400 hover:text-purple-300 flex items-center gap-2">
          <ArrowLeft size={16} /> Back to Feed
        </Link>
      </main>
    );
  }

  const {
    creator,
    challenger,
    contentMint,
    originalVotes,
    counterfeitVotes,
    prizePool,
    totalWinningVotes,
    isResolved,
    winningSide,
  } = disputeData;

  const totalVotes = originalVotes.toNumber() + counterfeitVotes.toNumber();
  const originalPct = totalVotes > 0 ? Math.round((originalVotes.toNumber() / totalVotes) * 100) : 50;
  const counterfeitPct = 100 - originalPct;
  const prizePoolSOL = prizePool.toNumber() / 1e9;

  let estimatedRewardLamports = 0;
  if (isResolved && totalWinningVotes.toNumber() > 0 && myVoteWeight > 0) {
    estimatedRewardLamports = Math.floor(
      (myVoteWeight * prizePool.toNumber()) / totalWinningVotes.toNumber()
    );
  } else if (prizePool.toNumber() > 0) {
    estimatedRewardLamports = Math.floor(prizePool.toNumber() / Math.max(totalVotes + 1, 1));
  }
  const estimatedRewardSOL = (estimatedRewardLamports / 1e9).toFixed(4);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const handleVote = async (choice: number) => {
    if (!wallet.publicKey) {
      showToast({
        title: "Wallet required",
        description: "Connect your wallet to cast a jury vote.",
        type: "warn",
      });
      return;
    }
    setIsVoting(true);
    try {
      const program = getProgram();
      const disputeRecordPubkey = new PublicKey(pdaStr);
      const [voteReceiptPda] = deriveVoteReceiptPDA(disputeRecordPubkey, wallet.publicKey);
      const repTokenAccount = getAssociatedTokenAddressSync(
        KRED_REP_MINT,
        wallet.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
      );
      const sig = await program.methods
        .castVote(choice)
        .accounts({
          disputeRecord: disputeRecordPubkey,
          voteReceipt: voteReceiptPda,
          voter: wallet.publicKey,
          repTokenAccount,
          systemProgram: SystemProgram.programId,
        } as any)
        .rpc();

      showToast({
        title: `Vote cast for ${choice === 1 ? "Original ✅" : "Challenger ❌"}`,
        description: "Your reputation-weighted vote is recorded on-chain.",
        type: "success",
        txSignature: sig,
      });
      fetchDispute();
    } catch (e: any) {
      showToast({
        title: "Vote failed",
        description: e?.message ?? String(e),
        type: "error",
      });
    } finally {
      setIsVoting(false);
    }
  };

  const handleResolve = async () => {
    if (!wallet.publicKey) {
      showToast({
        title: "Wallet required",
        description: "Connect your wallet to resolve this dispute.",
        type: "warn",
      });
      return;
    }
    setIsResolving(true);
    try {
      const program = getProgram();
      const sig = await program.methods
        .resolveDispute()
        .accounts({
          disputeRecord: new PublicKey(pdaStr),
          contentRecord: new PublicKey(contentMint),
        } as any)
        .rpc();
      showToast({
        title: "Dispute resolved on-chain!",
        description: "Winning side finalized and ownership state updated.",
        type: "success",
        txSignature: sig,
      });
      fetchDispute();
    } catch (e: any) {
      showToast({
        title: "Resolve failed",
        description: e?.message ?? String(e),
        type: "error",
      });
    } finally {
      setIsResolving(false);
    }
  };

  const handleClaim = async () => {
    if (!wallet.publicKey) {
      showToast({
        title: "Wallet required",
        description: "Connect your wallet to claim rewards.",
        type: "warn",
      });
      return;
    }
    setIsClaiming(true);
    try {
      const program = getProgram();
      const pda = new PublicKey(pdaStr);
      const [voteReceiptPda] = deriveVoteReceiptPDA(pda, wallet.publicKey);
      const winnerTokenAccount = getAssociatedTokenAddressSync(
        KRED_REP_MINT,
        wallet.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
      );
      const [mintAuthorityPda] = deriveMintAuthorityPDA();

      const sig = await program.methods
        .claimReward()
        .accounts({
          disputeRecord: pda,
          voteReceipt: voteReceiptPda,
          kredRepMint: KRED_REP_MINT,
          winnerTokenAccount,
          mintAuthorityPda,
          voter: wallet.publicKey,
          tokenProgram: TOKEN_2022_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        } as any)
        .rpc();

      showToast({
        title: `Claimed ${estimatedRewardSOL} SOL + 1 KRED_REP!`,
        description: "Soulbound reputation badge minted to your wallet.",
        type: "success",
        txSignature: sig,
      });
      fetchDispute();
    } catch (e: any) {
      showToast({
        title: "Claim failed",
        description: e?.message ?? String(e),
        type: "error",
      });
    } finally {
      setIsClaiming(false);
    }
  };

  const evidenceImageUrl = resolveIpfsUrl(evidenceData?.image);

  return (
    <main className="relative min-h-screen bg-[#050505] text-[#e5e5e7] selection:bg-amber-900/40 selection:text-amber-200 pb-20">
      <BackgroundCanvas />

      <div className="relative z-10 mx-auto max-w-5xl px-4 py-8 sm:py-12 flex flex-col gap-8">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              href="/disputes"
              className="text-sm font-bold text-amber-500 hover:text-amber-400 flex items-center gap-1 mb-2"
            >
              <ArrowLeft size={14} /> Back to Disputes
            </Link>
            <h1 className="text-3xl font-bold tracking-tight text-zinc-100 font-heading flex items-center gap-3">
              <Gavel className="text-amber-400" /> Dispute Tribunal
            </h1>
          </div>
        </header>

        {/* Whistleblower Victory Banner */}
        {isResolved && winningSide === 2 && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 flex items-start gap-3">
            <AlertTriangle className="text-amber-400 shrink-0 mt-0.5" size={20} />
            <div>
              <p className="text-sm font-bold text-amber-200">
                Whistleblower Victory — ContentRecord Ownership Transferred On-Chain
              </p>
              <p className="text-xs text-amber-200/80 mt-1">
                The jury upheld the challenge. Smart contract{" "}
                <code className="font-mono text-amber-100">resolve_dispute</code> mutated the
                ContentRecord&apos;s <code className="font-mono text-amber-100">creator</code> to{" "}
                <span className="font-mono">{truncateSig(challenger.toString())}</span>, routing all
                future 0.1 SOL license royalties to the whistleblower.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 flex flex-col gap-6">
            {/* Side-by-Side Comparison */}
            <div className="rounded-3xl border border-zinc-800 bg-[#0a0a0d]/80 backdrop-blur-md p-6 shadow-xl">
              <h2 className="text-lg font-bold mb-4 flex items-center gap-2 font-heading">
                <ImageIcon className="text-zinc-400" size={18} /> Side-by-Side Evidence Comparison
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Left: Disputed Content */}
                <div className="flex flex-col gap-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">
                      Disputed Upload
                    </span>
                    {contentData?.commitTime && (
                      <span className="text-[10px] font-mono text-zinc-500">
                        {new Date(contentData.commitTime * 1000).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  {contentData?.imageUrl ? (
                    <div className="w-full aspect-video rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={contentData.imageUrl}
                        alt="Registered Content"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-full aspect-video rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col items-center justify-center p-3 text-center">
                      <span className="text-[10px] font-mono uppercase text-zinc-500">
                        SHA-256 Fingerprint
                      </span>
                      <span className="text-xs font-mono text-zinc-300 mt-1 break-all">
                        {contentData?.pHash
                          ? `${contentData.pHash.slice(0, 16)}…${contentData.pHash.slice(-8)}`
                          : "Metadata unavailable"}
                      </span>
                    </div>
                  )}
                </div>

                {/* Right: Challenger's Evidence */}
                <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-900/30 bg-amber-950/10 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-semibold">
                      Challenger&apos;s Evidence
                    </span>
                  </div>
                  {evidenceImageUrl ? (
                    <div className="w-full aspect-video rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={evidenceImageUrl}
                        alt="Evidence"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-full aspect-video rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-xs text-zinc-500 text-center px-4">
                      Link / Text Evidence Only (no image attached)
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Challenger's Claim */}
            <div className="rounded-3xl border border-zinc-800 bg-[#0a0a0d]/80 backdrop-blur-md p-6 shadow-xl">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2 font-heading">
                <ShieldCheck className="text-purple-400" size={20} /> Challenger&apos;s Claim
              </h2>
              <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50 text-zinc-300 leading-relaxed whitespace-pre-wrap text-sm">
                {evidenceData?.description || "No description provided or evidence data loading..."}
              </div>

              {evidenceData?.external_url && (
                <a
                  href={evidenceData.external_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 bg-blue-900/10 p-3 rounded-lg border border-blue-900/30 w-fit transition-colors"
                >
                  <LinkIcon size={16} />
                  Reference Link
                  <ExternalLink size={14} className="ml-1" />
                </a>
              )}
            </div>

            {/* On-Chain Addresses */}
            <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/60 p-4 text-xs text-zinc-400 font-mono flex flex-col gap-1.5">
              <a
                href={getAddressExplorerUrl(pdaStr)}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-zinc-200 flex items-center gap-1.5 break-all"
              >
                Dispute PDA: {pdaStr} <ExternalLink size={11} />
              </a>
              <a
                href={getAddressExplorerUrl(contentMint.toString())}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-zinc-200 flex items-center gap-1.5 break-all"
              >
                ContentRecord PDA: {contentMint.toString()} <ExternalLink size={11} />
              </a>
              <a
                href={getAddressExplorerUrl(creator.toString())}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-zinc-200 flex items-center gap-1.5 break-all"
              >
                Original Creator: {creator.toString()} <ExternalLink size={11} />
              </a>
              <a
                href={getAddressExplorerUrl(challenger.toString())}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-amber-300 flex items-center gap-1.5 break-all"
              >
                Challenger (Whistleblower): {challenger.toString()} <ExternalLink size={11} />
              </a>
            </div>
          </div>

          {/* Right Column: Voting & Claim Card */}
          <div className="flex flex-col gap-6">
            <div className="rounded-3xl border border-amber-900/30 bg-[#0a0a0d]/90 backdrop-blur-md p-6 shadow-2xl sticky top-24">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h3 className="text-zinc-100 font-bold text-lg">Voting Status</h3>
                  <div className="text-amber-400 font-mono font-bold text-2xl mt-1">
                    {prizePoolSOL.toFixed(3)} SOL
                  </div>
                  <div className="text-xs text-zinc-500 uppercase tracking-wider font-bold mt-1">
                    Prize Pool
                  </div>
                </div>
                {!isResolved ? (
                  <div
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full font-mono font-bold text-sm ${
                      timeLeft > 0
                        ? "bg-amber-950/30 border border-amber-900/50 text-amber-400 animate-pulse"
                        : "bg-zinc-800/50 border border-zinc-700/50 text-zinc-400"
                    }`}
                  >
                    <Clock size={14} /> {timeLeft > 0 ? formatTime(timeLeft) : "Ended"}
                  </div>
                ) : (
                  <div className="px-3 py-1.5 rounded-full bg-blue-900/30 border border-blue-800/50 text-blue-400 font-bold text-sm flex items-center gap-2">
                    <ShieldCheck size={14} /> Resolved
                  </div>
                )}
              </div>

              <div className="mb-6">
                <div className="flex justify-between text-xs font-bold mb-2">
                  <span className="text-emerald-400 flex items-center gap-1">
                    ✅ Original {(timeLeft === 0 || isResolved) && `(${originalPct}%)`}
                  </span>
                  <span className="text-rose-400 flex items-center gap-1">
                    {(timeLeft === 0 || isResolved) && `(${counterfeitPct}%)`} Challenger ❌
                  </span>
                </div>
                {timeLeft === 0 || isResolved ? (
                  <div className="h-3 w-full bg-zinc-800 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-1000"
                      style={{ width: `${originalPct}%` }}
                    />
                    <div
                      className="h-full bg-rose-500 transition-all duration-1000"
                      style={{ width: `${counterfeitPct}%` }}
                    />
                  </div>
                ) : (
                  <div className="h-3 w-full bg-zinc-800/80 rounded-full overflow-hidden flex items-center justify-center">
                    <span className="text-[10px] uppercase font-bold text-zinc-500 tracking-widest">
                      Hidden during active vote
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 border-t border-zinc-800/50 pt-6">
                {timeLeft > 0 && !isResolved && (
                  <div className="flex flex-col gap-2 w-full">
                    <button
                      onClick={() => handleVote(1)}
                      disabled={isVoting || votedFor !== null || hasVoteReceipt}
                      className={`w-full py-3 rounded-xl font-bold transition-colors text-sm ${
                        votedFor === 1 || (hasVoteReceipt && !votedFor)
                          ? "bg-emerald-700/60 text-emerald-200 cursor-default"
                          : "bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-300 disabled:opacity-50"
                      }`}
                    >
                      {votedFor === 1 ? "✓ Voted Original" : "Vote Original"}
                    </button>
                    <button
                      onClick={() => handleVote(2)}
                      disabled={isVoting || votedFor !== null || hasVoteReceipt}
                      className={`w-full py-3 rounded-xl font-bold transition-colors text-sm ${
                        votedFor === 2
                          ? "bg-rose-700/60 text-rose-200 cursor-default"
                          : "bg-rose-900/40 hover:bg-rose-800/60 text-rose-300 disabled:opacity-50"
                      }`}
                    >
                      {votedFor === 2 ? "✓ Voted Challenger" : "Vote Challenger"}
                    </button>
                  </div>
                )}

                {timeLeft === 0 && !isResolved && (
                  <button
                    onClick={handleResolve}
                    disabled={isResolving}
                    className="w-full py-3 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-600/50 text-amber-400 font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 text-sm"
                  >
                    <Gavel size={16} /> {isResolving ? "Resolving..." : "Resolve Dispute"}
                  </button>
                )}

                {isResolved && (
                  <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col gap-1 text-center">
                        <span className="text-xs text-zinc-500 uppercase font-bold tracking-wider">
                          Winner
                        </span>
                        <span
                          className={`text-base font-bold ${
                            winningSide === 1 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {winningSide === 1 ? "✅ Original" : "❌ Challenger"}
                        </span>
                      </div>
                      {hasVoteReceipt && (
                        <div className="p-4 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col gap-1 text-center">
                          <span className="text-xs text-zinc-500 uppercase font-bold tracking-wider">
                            Your Reward
                          </span>
                          <span className="text-sm font-bold font-mono text-amber-300">
                            {estimatedRewardSOL} SOL
                          </span>
                          <span className="text-xs font-bold text-blue-400">+ 1 KRED_REP</span>
                        </div>
                      )}
                    </div>

                    {hasVoteReceipt && votedFor === winningSide && !hasClaimed ? (
                      <button
                        onClick={handleClaim}
                        disabled={isClaiming}
                        className="w-full py-4 rounded-xl bg-gradient-to-r from-amber-600/40 to-blue-600/40 hover:from-amber-600/50 hover:to-blue-600/50 border border-amber-500/50 text-amber-300 font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-base shadow-lg mt-2"
                      >
                        <ShieldCheck size={18} />{" "}
                        {isClaiming ? "Claiming..." : `Claim ${estimatedRewardSOL} SOL + Badge`}
                      </button>
                    ) : hasVoteReceipt && votedFor === winningSide && hasClaimed ? (
                      <div className="w-full py-4 rounded-xl bg-emerald-900/30 border border-emerald-700/30 text-emerald-400 font-bold text-center flex items-center justify-center gap-2 mt-2">
                        <ShieldCheck size={18} /> Reward Claimed!
                      </div>
                    ) : hasVoteReceipt && votedFor !== winningSide ? (
                      <div className="w-full py-4 rounded-xl bg-rose-950/30 border border-rose-900/30 text-rose-500/80 font-bold text-center flex items-center justify-center gap-2 mt-2">
                        <ShieldCheck size={18} /> You voted for the loser
                      </div>
                    ) : (
                      <div className="w-full py-4 rounded-xl bg-zinc-900/50 border border-zinc-800/50 text-zinc-500 font-bold text-center flex items-center justify-center gap-2 mt-2">
                        <ShieldCheck size={18} /> Did not vote
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
