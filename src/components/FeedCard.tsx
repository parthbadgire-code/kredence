"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Clock,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Share2,
  Check,
  ArrowRight,
  Gavel,
} from "lucide-react";
import DisputeModal from "./DisputeModal";
import { getBlinkUrl, truncateSig } from "@/lib/utils";
import {
  LICENSE_FEE_LAMPORTS,
  deriveDisputePDA,
  hasLocalLicense,
  resolveIpfsUrl,
  saveLocalLicense,
} from "@/lib/constants";
import { useToast } from "./ToastProvider";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Program, AnchorProvider, Idl, BN } from "@coral-xyz/anchor";
import IDL from "@/lib/idl.json";
import { PublicKey, SystemProgram } from "@solana/web3.js";

interface FeedCardProps {
  pda: string;
  hash: string;
  creator: string;
  timestamp: number;
  channel: string;
  disputeStatus: "active" | "disputed";
  metadataUri?: string;
  isDisputed?: boolean;
  isResolved?: boolean;
  creatorVotes?: number;
  challengerVotes?: number;
  winnerIsCreator?: boolean;
  evidenceUrl?: string;
}

export default function FeedCard({
  pda,
  hash,
  creator,
  timestamp,
  channel,
  metadataUri,
  isDisputed,
  isResolved,
  winnerIsCreator,
  evidenceUrl,
}: FeedCardProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [evidenceData, setEvidenceData] = useState<{
    description?: string;
    external_url?: string;
    image?: string;
  } | null>(null);
  const [creatorUsername, setCreatorUsername] = useState<string>(() => truncateSig(creator));

  const { connection } = useConnection();
  const wallet = useWallet();
  const { showToast } = useToast();
  const [isLicensing, setIsLicensing] = useState(false);
  const [hasLicensed, setHasLicensed] = useState(false);
  const [copiedBlink, setCopiedBlink] = useState(false);

  const isOwnContent = wallet.publicKey?.toBase58() === creator;

  const disputePda = useMemo(() => {
    try {
      return deriveDisputePDA(new PublicKey(pda))[0].toBase58();
    } catch {
      return "";
    }
  }, [pda]);

  const getProgram = () => {
    const provider = new AnchorProvider(connection, wallet as any, { commitment: "confirmed" });
    return new Program(IDL as Idl, provider);
  };

  useEffect(() => {
    const resolvedMetadata = resolveIpfsUrl(metadataUri);
    if (!resolvedMetadata) return;

    let cancelled = false;
    const fetchMetadata = async () => {
      try {
        const res = await fetch(resolvedMetadata);
        const data = await res.json();
        const img = resolveIpfsUrl(data.image);
        if (!cancelled && img) {
          setImageUrl(img);
        }
      } catch (err) {
        console.error("Failed to load IPFS metadata", err);
      }
    };
    fetchMetadata();
    return () => {
      cancelled = true;
    };
  }, [metadataUri]);

  useEffect(() => {
    const resolvedEvidence = resolveIpfsUrl(evidenceUrl);
    if (!resolvedEvidence) return;

    let cancelled = false;
    const fetchEvidence = async () => {
      try {
        const res = await fetch(resolvedEvidence);
        const data = await res.json();
        if (!cancelled) {
          setEvidenceData(data);
        }
      } catch (err) {
        console.error("Failed to load IPFS evidence", err);
      }
    };
    fetchEvidence();
    return () => {
      cancelled = true;
    };
  }, [evidenceUrl]);

  useEffect(() => {
    if (wallet.publicKey) {
      setHasLicensed(hasLocalLicense(wallet.publicKey.toString(), hash));
    } else {
      setHasLicensed(false);
    }
  }, [wallet.publicKey, hash]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedName = localStorage.getItem(`kredence_username_${creator}`);
    setCreatorUsername(savedName || truncateSig(creator));
  }, [creator]);

  // Generate a deterministic abstract pattern based on the hash when no IPFS image is loaded
  const generatePattern = (hashString: string) => {
    const colors = [
      "from-purple-900 to-indigo-900",
      "from-emerald-900 to-teal-900",
      "from-rose-900 to-pink-900",
      "from-amber-900 to-orange-900",
      "from-sky-900 to-blue-900",
    ];
    let sum = 0;
    for (let i = 0; i < hashString.length; i++) sum += hashString.charCodeAt(i);
    const color = colors[sum % colors.length];

    return (
      <div
        className={`w-full h-48 sm:h-64 rounded-xl bg-gradient-to-br ${color} overflow-hidden relative flex items-center justify-center border border-zinc-800/50`}
      >
        <div
          className="absolute inset-0 opacity-20 mix-blend-overlay"
          style={{
            backgroundImage: `radial-gradient(circle at ${sum % 100}% ${(sum * 3) % 100}%, white, transparent 40%)`,
          }}
        />
        <div
          className="absolute inset-0 opacity-20 mix-blend-overlay"
          style={{
            backgroundImage: `radial-gradient(circle at ${(sum * 7) % 100}% ${(sum * 5) % 100}%, black, transparent 60%)`,
          }}
        />

        <div className="flex flex-col items-center gap-2 z-10 backdrop-blur-md bg-black/40 px-4 py-2 rounded-xl border border-white/10">
          <span className="text-white/60 text-[10px] uppercase tracking-widest font-mono">
            Fingerprint
          </span>
          <span className="text-white/90 text-sm font-mono tracking-wider">
            {hash.slice(0, 16)}...
          </span>
        </div>
      </div>
    );
  };

  const handleLicense = async () => {
    if (!wallet.publicKey) {
      showToast({
        title: "Wallet required",
        description: "Connect your Solana wallet to purchase a 0.1 SOL license.",
        type: "warn",
      });
      return;
    }
    if (isOwnContent) {
      showToast({
        title: "Own content",
        description: "You are already the verified owner of this asset.",
        type: "info",
      });
      return;
    }
    setIsLicensing(true);
    try {
      const program = getProgram();
      const contentRecordPda = new PublicKey(pda);
      const creatorPubkey = new PublicKey(creator);

      const sig = await (program.methods as any)
        .purchaseLicense(new BN(LICENSE_FEE_LAMPORTS))
        .accounts({
          buyer: wallet.publicKey,
          creatorWallet: creatorPubkey,
          contentRecord: contentRecordPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      saveLocalLicense(wallet.publicKey.toString(), hash);
      setHasLicensed(true);
      showToast({
        title: "License purchased (0.1 SOL)",
        description: `Royalty sent directly to ${truncateSig(creator)}.`,
        type: "success",
        txSignature: sig,
      });
    } catch (err: any) {
      console.error(err);
      showToast({
        title: "License purchase failed",
        description: err?.message ?? "Transaction rejected or failed on-chain.",
        type: "error",
      });
    } finally {
      setIsLicensing(false);
    }
  };

  const handleCopyBlink = async () => {
    if (typeof window === "undefined") return;
    const blinkUrl = getBlinkUrl(window.location.origin, hash);
    try {
      await navigator.clipboard.writeText(blinkUrl);
      setCopiedBlink(true);
      showToast({
        title: "Solana Blink copied!",
        description: "Shareable 0.1 SOL license Action URL copied to clipboard.",
        type: "success",
      });
      setTimeout(() => setCopiedBlink(false), 2000);
    } catch {
      showToast({
        title: "Copy failed",
        description: "Unable to access clipboard in this browser context.",
        type: "error",
      });
    }
  };

  return (
    <>
      <div className="flex flex-col gap-4 rounded-3xl border border-zinc-800/70 bg-[#0a0a0d]/80 backdrop-blur-md p-5 sm:p-6 shadow-xl transition-all hover:border-zinc-700/70">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-full bg-zinc-800/50 border border-zinc-700 text-xs font-semibold text-zinc-300">
              {channel}
            </span>
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://api.dicebear.com/7.x/identicon/svg?seed=${creator}`}
                alt="Avatar"
                className="w-5 h-5 rounded-full bg-zinc-800 border border-zinc-700"
              />
              <span className="text-sm font-medium text-zinc-300">{creatorUsername}</span>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono text-zinc-600">
              <Clock size={12} />
              <span>{new Date(timestamp * 1000).toLocaleDateString()}</span>
            </div>
          </div>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider font-bold border ${
              isResolved
                ? winnerIsCreator
                  ? "bg-emerald-950/30 text-emerald-400 border-emerald-900/50"
                  : "bg-rose-950/30 text-rose-400 border-rose-900/50"
                : isDisputed
                ? "bg-amber-950/30 text-amber-400 border-amber-900/50"
                : "bg-emerald-950/30 text-emerald-400 border-emerald-900/50"
            }`}
          >
            {isResolved ? (
              winnerIsCreator ? (
                <ShieldCheck size={12} />
              ) : (
                <AlertTriangle size={12} />
              )
            ) : isDisputed ? (
              <AlertTriangle size={12} />
            ) : (
              <ShieldCheck size={12} />
            )}
            {isResolved
              ? winnerIsCreator
                ? "ORIGINALITY VERIFIED"
                : "TRANSFERRED TO WHISTLEBLOWER"
              : isDisputed
              ? "ACTIVE DISPUTE"
              : "OPTIMISTICALLY ACTIVE"}
          </div>
        </div>

        {/* Content Preview */}
        {imageUrl ? (
          <div className="w-full h-48 sm:h-64 rounded-xl overflow-hidden border border-zinc-800/50 bg-zinc-950">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="Content" className="w-full h-full object-cover" />
          </div>
        ) : (
          generatePattern(hash)
        )}

        {/* Challenger Evidence Preview */}
        {isDisputed && evidenceData && (
          <div className="flex flex-col gap-3 p-4 rounded-xl border border-amber-900/30 bg-amber-950/10 mt-1">
            <h4 className="text-sm font-semibold text-amber-500 flex items-center gap-2">
              <AlertTriangle size={16} />
              Challenger&apos;s Evidence
            </h4>
            {evidenceData.description && (
              <p className="text-sm text-amber-200/80 leading-relaxed bg-black/20 p-3 rounded-lg border border-amber-900/20">
                &quot;{evidenceData.description}&quot;
              </p>
            )}
            {evidenceData.external_url && (
              <a
                href={evidenceData.external_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-400 hover:text-blue-300 underline break-all"
              >
                {evidenceData.external_url}
              </a>
            )}
            {evidenceData.image && (
              <div className="w-32 h-32 rounded-lg overflow-hidden border border-amber-900/50 mt-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveIpfsUrl(evidenceData.image) || ""}
                  alt="Evidence"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 mt-1">
          {!isDisputed && !isResolved && (
            <>
              {isOwnContent ? (
                <button
                  disabled
                  className="flex-1 rounded-xl bg-zinc-900/60 border border-zinc-800 px-4 py-3 text-xs sm:text-sm font-medium text-zinc-400 cursor-default flex items-center justify-center gap-2"
                >
                  <ShieldCheck size={15} className="text-emerald-400" /> Your Registered Content
                </button>
              ) : hasLicensed ? (
                <button
                  disabled
                  className="flex-1 rounded-xl bg-purple-950/30 border border-purple-900/50 px-4 py-3 text-sm font-medium text-purple-400 transition-all flex items-center justify-center gap-2"
                >
                  <CheckCircle2 size={16} /> LICENSED
                </button>
              ) : (
                <button
                  disabled={isLicensing}
                  onClick={handleLicense}
                  className="flex-1 rounded-xl bg-purple-900/50 hover:bg-purple-800/60 border border-purple-700/50 px-4 py-3 text-sm font-medium text-purple-100 transition-all disabled:opacity-50"
                >
                  {isLicensing ? "Purchasing..." : "License for 0.1 SOL"}
                </button>
              )}

              <button
                onClick={handleCopyBlink}
                title="Copy Solana Blink license URL"
                className="rounded-xl bg-zinc-900/60 hover:bg-zinc-800/70 border border-zinc-700/50 px-3.5 py-3 text-xs sm:text-sm font-medium text-zinc-300 transition-all flex items-center justify-center gap-1.5"
              >
                {copiedBlink ? (
                  <>
                    <Check size={15} className="text-emerald-400" />
                    <span className="text-emerald-300">Blink Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 size={15} className="text-purple-400" />
                    <span>Share Blink</span>
                  </>
                )}
              </button>

              {!isOwnContent && (
                <button
                  onClick={() => setIsModalOpen(true)}
                  className="rounded-xl bg-zinc-900/50 hover:bg-zinc-800/60 border border-zinc-700/50 px-4 py-3 text-xs sm:text-sm font-medium text-zinc-300 transition-all"
                >
                  Challenge
                </button>
              )}
            </>
          )}

          {isDisputed && !isResolved && (
            <div className="w-full border-t border-zinc-800/50 pt-4 mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-amber-400">
                <Gavel size={14} className="shrink-0" />
                <span>Active community jury dispute — review evidence &amp; cast your vote.</span>
              </div>
              <Link
                href={disputePda ? `/dispute/${disputePda}` : "/disputes"}
                className="shrink-0 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 px-4 py-2.5 text-xs font-semibold text-amber-300 transition-all flex items-center justify-center gap-1.5"
              >
                Inspect Evidence &amp; Vote <ArrowRight size={13} />
              </Link>
            </div>
          )}

          {isResolved && (
            <div className="flex flex-col w-full gap-3 border-t border-zinc-800/50 pt-4 mt-1">
              <div className="flex items-center justify-between text-xs font-medium px-1">
                <span className="text-zinc-400">Dispute Outcome:</span>
                <span className={winnerIsCreator ? "text-emerald-400 font-semibold" : "text-amber-400 font-semibold"}>
                  {winnerIsCreator
                    ? "Original Creator Verified"
                    : "Ownership Transferred to Whistleblower"}
                </span>
              </div>
              <Link
                href={disputePda ? `/dispute/${disputePda}` : "/disputes"}
                className="w-full rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 px-4 py-3 text-sm font-medium text-emerald-300 transition-all flex items-center justify-center gap-2"
              >
                <Gavel size={15} /> View Verdict &amp; Claim Rewards <ArrowRight size={14} />
              </Link>
            </div>
          )}
        </div>
      </div>

      <DisputeModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        hash={hash}
        pda={pda}
        creator={creator}
      />
    </>
  );
}
