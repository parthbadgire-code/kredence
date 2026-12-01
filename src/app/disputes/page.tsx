"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Program, AnchorProvider, Idl } from "@coral-xyz/anchor";
import IDL from "@/lib/idl.json";
import { DISPUTE_ACCOUNT_SIZE, DISPUTE_CUTOFF_TIMESTAMP } from "@/lib/constants";
import BackgroundCanvas from "@/components/BackgroundCanvas";
import DisputeCard from "@/components/DisputeCard";
import { Loader2, Gavel, RefreshCw } from "lucide-react";

interface DisputeItem {
  disputePda: string;
  contentMint: string;
  creator: string;
  endTime: number;
  isResolved: boolean;
  winningSide: number;
  originalVotes: number;
  counterfeitVotes: number;
  prizePool: number;
  totalWinningVotes: number;
}

type DisputeFilter = "all" | "open" | "needs_resolution" | "resolved";

export default function DisputesPage() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<DisputeFilter>("all");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const getReadOnlyProgram = useCallback(() => {
    const dummyWallet = {
      publicKey: wallet.publicKey || null,
      signTransaction: () => Promise.reject(),
      signAllTransactions: () => Promise.reject(),
    };
    const provider = new AnchorProvider(connection, dummyWallet as any, { commitment: "confirmed" });
    return new Program(IDL as Idl, provider);
  }, [connection, wallet.publicKey]);

  const fetchDisputes = useCallback(async () => {
    setIsLoading(true);
    const program = getReadOnlyProgram();

    try {
      const rawAccounts = await connection.getProgramAccounts(program.programId, {
        filters: [{ dataSize: DISPUTE_ACCOUNT_SIZE }],
      });

      const items: DisputeItem[] = rawAccounts
        .map((acct) => {
          const decoded = program.coder.accounts.decode("disputeRecord", acct.account.data);
          return {
            disputePda: acct.pubkey.toString(),
            contentMint: decoded.contentMint.toString(),
            creator: decoded.creator.toString(),
            endTime: decoded.endTime.toNumber(),
            isResolved: decoded.isResolved,
            winningSide: decoded.winningSide,
            originalVotes: decoded.originalVotes.toNumber(),
            counterfeitVotes: decoded.counterfeitVotes.toNumber(),
            prizePool: decoded.prizePool.toNumber(),
            totalWinningVotes: decoded.totalWinningVotes.toNumber(),
          };
        })
        .filter((item) => item.endTime > DISPUTE_CUTOFF_TIMESTAMP);

      items.sort((a, b) => b.endTime - a.endTime);
      setDisputes(items);
      setNowSec(Math.floor(Date.now() / 1000));
    } catch (err) {
      console.error("Failed to fetch dispute records:", err);
    } finally {
      setIsLoading(false);
    }
  }, [connection, getReadOnlyProgram]);

  useEffect(() => {
    fetchDisputes();
  }, [fetchDisputes]);

  const counts = useMemo(() => {
    const open = disputes.filter((d) => !d.isResolved && d.endTime > nowSec).length;
    const needsResolution = disputes.filter((d) => !d.isResolved && d.endTime <= nowSec).length;
    const resolved = disputes.filter((d) => d.isResolved).length;
    return {
      all: disputes.length,
      open,
      needs_resolution: needsResolution,
      resolved,
    };
  }, [disputes, nowSec]);

  const filteredDisputes = useMemo(() => {
    switch (filter) {
      case "open":
        return disputes.filter((d) => !d.isResolved && d.endTime > nowSec);
      case "needs_resolution":
        return disputes.filter((d) => !d.isResolved && d.endTime <= nowSec);
      case "resolved":
        return disputes.filter((d) => d.isResolved);
      default:
        return disputes;
    }
  }, [disputes, filter, nowSec]);

  const filterTabs: { id: DisputeFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "open", label: "Open Voting", count: counts.open },
    { id: "needs_resolution", label: "Needs Resolution", count: counts.needs_resolution },
    { id: "resolved", label: "Resolved", count: counts.resolved },
  ];

  return (
    <main className="relative min-h-screen bg-[#050505] text-[#e5e5e7] selection:bg-amber-900/40 selection:text-amber-200">
      <BackgroundCanvas />

      <div className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:py-12 flex flex-col gap-8">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-zinc-100 font-heading flex items-center gap-3">
              <Gavel className="text-amber-400" /> Active Disputes
            </h1>
            <p className="text-sm text-zinc-400 max-w-2xl">
              Review active challenges across the Kredence network. Vote for the original or
              challenger side to earn pro-rata SOL rewards and soulbound KRED_REP badges.
            </p>
          </div>

          <button
            onClick={fetchDisputes}
            disabled={isLoading}
            className="self-start sm:self-auto inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-800/80 px-4 py-2.5 text-xs font-medium text-zinc-200 transition-all disabled:opacity-50"
          >
            <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
            Refresh
          </button>
        </header>

        {/* Status Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`whitespace-nowrap px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 ${
                filter === tab.id
                  ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                  : "bg-zinc-900/50 text-zinc-400 border border-zinc-800/70 hover:bg-zinc-800 hover:text-zinc-200"
              }`}
            >
              <span>{tab.label}</span>
              <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-mono">
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-zinc-500 gap-3">
            <Loader2 className="animate-spin text-amber-500" size={32} />
            <span className="font-medium text-sm animate-pulse">Loading disputes...</span>
          </div>
        ) : filteredDisputes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 bg-zinc-900/20 border border-zinc-800/50 rounded-3xl text-zinc-500 gap-3 text-center px-4">
            <Gavel size={32} className="text-zinc-700" />
            <p className="font-medium">
              {disputes.length === 0
                ? "No active disputes right now."
                : "No disputes match this filter."}
            </p>
            <p className="text-xs max-w-sm text-zinc-600 mt-1">
              If you find content you believe is counterfeit, you can challenge it from the
              Community Feed.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDisputes.map((d) => (
              <DisputeCard
                key={d.disputePda}
                disputePda={d.disputePda}
                contentMint={d.contentMint}
                creator={d.creator}
                endTime={d.endTime}
                isResolved={d.isResolved}
                winningSide={d.winningSide}
                originalVotes={d.originalVotes}
                counterfeitVotes={d.counterfeitVotes}
                prizePool={d.prizePool}
                totalWinningVotes={d.totalWinningVotes}
                onRefresh={fetchDisputes}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
