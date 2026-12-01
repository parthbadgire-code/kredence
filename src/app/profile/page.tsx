"use client";

import { useState, useEffect, useCallback } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Program, AnchorProvider, Idl } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import IDL from "@/lib/idl.json";
import { KRED_REP_MINT } from "@/lib/constants";
import BackgroundCanvas from "@/components/BackgroundCanvas";
import FeedCard from "@/components/FeedCard";
import { useToast } from "@/components/ToastProvider";
import { Loader2, AlertTriangle, UserCircle, CheckCircle2, Save, ShieldCheck } from "lucide-react";

interface FeedItem {
  pda: string;
  hash: string;
  creator: string;
  timestamp: number;
  channel: string;
  disputeStatus: "active" | "disputed";
  metadataUri?: string;
  isDisputed: boolean;
  isResolved: boolean;
  creatorVotes: number;
  challengerVotes: number;
  winnerIsCreator: boolean;
  evidenceUrl: string;
}

export default function ProfilePage() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { showToast } = useToast();
  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Profile settings
  const [username, setUsername] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [activeTab, setActiveTab] = useState<"uploads" | "licenses">("uploads");
  const [repBalance, setRepBalance] = useState(0);

  useEffect(() => {
    if (!wallet.publicKey) {
      setUsername("");
      setRepBalance(0);
      return;
    }

    const savedName = localStorage.getItem(`kredence_username_${wallet.publicKey.toString()}`);
    setUsername(savedName || "");

    const fetchRep = async () => {
      try {
        const ata = getAssociatedTokenAddressSync(
          KRED_REP_MINT,
          wallet.publicKey!,
          false,
          TOKEN_2022_PROGRAM_ID
        );
        const balance = await connection.getTokenAccountBalance(ata);
        setRepBalance(Number(balance.value.uiAmount) || 0);
      } catch {
        setRepBalance(0);
      }
    };
    fetchRep();
  }, [wallet.publicKey, connection]);

  const handleSaveProfile = () => {
    if (!wallet.publicKey) return;
    setIsSaving(true);
    const pubKeyStr = wallet.publicKey.toString();
    setTimeout(() => {
      localStorage.setItem(`kredence_username_${pubKeyStr}`, username.trim());
      setSaveSuccess(true);
      setIsSaving(false);
      showToast({
        title: "Profile updated",
        description: `Display name saved for ${pubKeyStr.slice(0, 6)}…${pubKeyStr.slice(-4)}.`,
        type: "success",
      });
      setTimeout(() => setSaveSuccess(false), 3000);
    }, 300);
  };

  const fetchFeed = useCallback(async () => {
    setIsLoading(true);
    try {
      if (!wallet.publicKey) {
        setFeedItems([]);
        setIsLoading(false);
        return;
      }
      const dummyWallet = {
        publicKey: wallet.publicKey || null,
        signTransaction: () => Promise.reject(),
        signAllTransactions: () => Promise.reject(),
      };
      const provider = new AnchorProvider(connection, dummyWallet as any, {
        commitment: "confirmed",
      });
      const program = new Program(IDL as Idl, provider);

      const records = await (program.account as any).contentRecord.all();
      const pubKeyStr = wallet.publicKey.toString();

      const storedHashes: string[] = JSON.parse(
        localStorage.getItem(`licenses_${pubKeyStr}`) || "[]"
      );

      const items: FeedItem[] = [];
      for (const r of records) {
        const data = r.account;
        const creatorStr = data.creator.toString();
        const hashStr = data.pHash as string;

        const isUploader = creatorStr === pubKeyStr;
        const isLicensed = storedHashes.includes(hashStr);

        if (!isUploader && !isLicensed) continue;

        items.push({
          pda: r.publicKey.toString(),
          hash: hashStr,
          creator: creatorStr,
          timestamp: data.commitTime.toNumber(),
          channel: isUploader ? "My Uploads" : "Licensed",
          disputeStatus: data.isDisputed ? "disputed" : "active",
          metadataUri: data.metadataUri as string,
          isDisputed: data.isDisputed,
          isResolved: data.isResolved,
          creatorVotes: data.creatorVotes,
          challengerVotes: data.challengerVotes,
          winnerIsCreator: data.winnerIsCreator,
          evidenceUrl: data.evidenceUrl as string,
        });
      }

      items.sort((a, b) => b.timestamp - a.timestamp);
      setFeedItems(items);
    } catch (err) {
      console.error("Failed to fetch feed:", err);
    } finally {
      setIsLoading(false);
    }
  }, [connection, wallet.publicKey]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // WebSocket Listener for Real-Time Updates
  useEffect(() => {
    if (!wallet.publicKey) return;

    const dummyWallet = {
      publicKey: wallet.publicKey,
      signTransaction: () => Promise.reject(),
      signAllTransactions: () => Promise.reject(),
    };
    const provider = new AnchorProvider(connection, dummyWallet as any, {
      commitment: "confirmed",
    });
    const program = new Program(IDL as Idl, provider);

    const subId = connection.onProgramAccountChange(
      program.programId,
      (updatedAccountInfo) => {
        if (!wallet.publicKey) return;
        try {
          const decoded = program.coder.accounts.decode(
            "contentRecord",
            updatedAccountInfo.accountInfo.data
          );

          const creatorStr = decoded.creator.toString();
          const hashStr = decoded.pHash as string;
          const pubKeyStr = wallet.publicKey.toString();

          const storedHashes: string[] = JSON.parse(
            localStorage.getItem(`licenses_${pubKeyStr}`) || "[]"
          );

          const isUploader = creatorStr === pubKeyStr;
          const isLicensed = storedHashes.includes(hashStr);

          if (!isUploader && !isLicensed) return;

          const newItem: FeedItem = {
            pda: updatedAccountInfo.accountId.toString(),
            hash: hashStr,
            creator: creatorStr,
            timestamp: decoded.commitTime.toNumber(),
            channel: isUploader ? "My Uploads" : "Licensed",
            disputeStatus: decoded.isDisputed ? "disputed" : "active",
            metadataUri: decoded.metadataUri as string,
            isDisputed: decoded.isDisputed,
            isResolved: decoded.isResolved,
            creatorVotes: decoded.creatorVotes,
            challengerVotes: decoded.challengerVotes,
            winnerIsCreator: decoded.winnerIsCreator,
            evidenceUrl: decoded.evidenceUrl as string,
          };

          setFeedItems((prev) => {
            const existingIdx = prev.findIndex((i) => i.pda === newItem.pda);
            if (existingIdx > -1) {
              const next = [...prev];
              next[existingIdx] = newItem;
              return next;
            } else {
              return [newItem, ...prev].sort((a, b) => b.timestamp - a.timestamp);
            }
          });
        } catch {
          // Ignore decoding errors (could be older PDAs or different account types)
        }
      },
      "confirmed"
    );

    return () => {
      connection.removeProgramAccountChangeListener(subId);
    };
  }, [connection, wallet.publicKey]);

  const juryWeight = 1 + Math.floor(repBalance / 10);

  return (
    <main className="relative min-h-screen bg-[#050505] text-[#e5e5e7] selection:bg-purple-900/40 selection:text-purple-200">
      <BackgroundCanvas />

      <div className="relative z-10 mx-auto max-w-2xl px-4 py-8 sm:py-12 flex flex-col gap-8">
        {/* Disconnected Empty State */}
        {!wallet.publicKey ? (
          <div className="rounded-3xl border border-zinc-800/70 bg-[#0a0a0d]/80 backdrop-blur-md p-10 flex flex-col items-center text-center gap-4 shadow-xl">
            <UserCircle size={40} className="text-purple-400" />
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-zinc-100 font-heading">Creator Profile</h2>
              <p className="text-sm text-zinc-400 max-w-md">
                Connect your wallet to manage your identity, uploads, licenses, and soulbound
                KRED_REP jury weight.
              </p>
            </div>
            <WalletMultiButton />
          </div>
        ) : (
          /* Profile Settings Block */
          <div className="rounded-3xl border border-zinc-800/70 bg-[#0a0a0d]/80 backdrop-blur-md p-6 flex flex-col sm:flex-row gap-6 items-center shadow-xl">
            {/* Avatar Profile */}
            <div className="flex-shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://api.dicebear.com/7.x/identicon/svg?seed=${wallet.publicKey.toString()}`}
                alt="Your Avatar"
                className="w-24 h-24 rounded-full bg-zinc-900 border-4 border-zinc-800"
              />
            </div>

            <div className="flex-1 w-full space-y-3 text-center sm:text-left">
              <h3 className="text-lg font-semibold text-zinc-200 flex items-center justify-center sm:justify-start gap-2">
                <UserCircle size={20} className="text-purple-400" />
                User Identity
              </h3>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  placeholder="Set a custom username..."
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900/50 px-4 py-3 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-purple-500/50 focus:outline-none focus:ring-1 focus:ring-purple-500/50 transition-all"
                />
                <button
                  onClick={handleSaveProfile}
                  disabled={isSaving || !username.trim()}
                  className="rounded-xl bg-purple-600/20 border border-purple-500/30 px-6 py-3 text-sm font-medium text-purple-300 hover:bg-purple-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 min-w-[120px]"
                >
                  {isSaving ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : saveSuccess ? (
                    <>
                      <CheckCircle2 size={18} /> Saved!
                    </>
                  ) : (
                    <>
                      <Save size={18} /> Save
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-zinc-500 font-mono">
                Wallet: {wallet.publicKey.toString().slice(0, 8)}...
                {wallet.publicKey.toString().slice(-8)}
              </p>
            </div>

            {/* Rep Badges */}
            <div className="flex-shrink-0 flex flex-col items-center justify-center p-4 rounded-xl bg-amber-900/20 border border-amber-700/30 min-w-[140px]">
              <ShieldCheck className="text-amber-400 mb-1" size={28} />
              <div className="text-2xl font-bold text-amber-300 font-mono">{repBalance}</div>
              <div className="text-[11px] text-amber-500/80 uppercase font-bold tracking-wider">
                KRED_REP Badges
              </div>
              <div className="mt-1.5 rounded-full bg-amber-950/60 border border-amber-700/40 px-2.5 py-0.5 text-[10px] font-mono text-amber-200">
                Jury Weight: {juryWeight}x
              </div>
            </div>
          </div>
        )}

        {/* Feed List */}
        {wallet.publicKey && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-zinc-800/50 pb-3">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setActiveTab("uploads")}
                  className={`text-xl font-bold font-heading transition-colors ${
                    activeTab === "uploads"
                      ? "text-zinc-200"
                      : "text-zinc-600 hover:text-zinc-400"
                  }`}
                >
                  My Uploads
                </button>
                <button
                  onClick={() => setActiveTab("licenses")}
                  className={`text-xl font-bold font-heading transition-colors ${
                    activeTab === "licenses"
                      ? "text-zinc-200"
                      : "text-zinc-600 hover:text-zinc-400"
                  }`}
                >
                  My Licenses
                </button>
              </div>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-zinc-800/50 text-zinc-400 border border-zinc-700">
                {
                  feedItems.filter((item) =>
                    activeTab === "uploads"
                      ? item.channel === "My Uploads"
                      : item.channel === "Licensed"
                  ).length
                }{" "}
                Items
              </span>
            </div>

            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20 text-zinc-500 gap-3">
                <Loader2 className="animate-spin" size={24} />
                <p className="text-sm">Fetching on-chain records...</p>
              </div>
            ) : feedItems.filter((item) =>
                activeTab === "uploads"
                  ? item.channel === "My Uploads"
                  : item.channel === "Licensed"
              ).length > 0 ? (
              feedItems
                .filter((item) =>
                  activeTab === "uploads"
                    ? item.channel === "My Uploads"
                    : item.channel === "Licensed"
                )
                .sort((a, b) => (b.isDisputed ? 1 : 0) - (a.isDisputed ? 1 : 0))
                .map((item) => (
                  <div key={item.pda} className="relative">
                    {item.isDisputed && !item.isResolved && activeTab === "uploads" && (
                      <div className="absolute -top-3 left-6 z-20 px-3 py-1 rounded-full bg-amber-500 text-black text-[10px] font-bold uppercase tracking-wider shadow-lg shadow-amber-500/20 flex items-center gap-1.5 animate-pulse">
                        <AlertTriangle size={12} />
                        Active Dispute — Action Required
                      </div>
                    )}
                    <FeedCard {...item} />
                  </div>
                ))
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-zinc-500 border border-dashed border-zinc-800 rounded-3xl">
                <p className="text-sm text-center px-4">
                  You haven&apos;t {activeTab === "uploads" ? "registered" : "licensed"} any content
                  yet.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
