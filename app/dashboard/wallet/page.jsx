"use client";

import Link from "next/link";
import { useAuth } from "../../../src/context/AuthContext";
import { useWalletBalances } from "../../../src/hooks/useWalletBalances";
import { getActiveNetwork } from "../../../lib/networkConfig";
import WalletConnectCard from "../../../src/components/WalletConnectCard";
import TransactionHistorySection from "../../../src/components/TransactionHistorySection";
import {
  Wallet,
  Fuel,
  ShieldCheck,
  Coins,
  ArrowLeft,
  Droplets,
  ExternalLink,
} from "lucide-react";

export default function DashboardWalletPage() {
  const { user, loading, activeRole, walletAddress } = useAuth();
  const resolvedWallet = walletAddress || user?.walletAddress || "";
  const { usdcBalance, ethBalance, isLoading: isLoadingBalances } = useWalletBalances(resolvedWallet);
  const activeNet = getActiveNetwork();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 pt-28 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto animate-pulse space-y-6">
          <div className="h-10 w-64 bg-slate-200 rounded-2xl" />
          <div className="h-28 bg-white rounded-3xl border border-slate-200" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 bg-white rounded-2xl border border-slate-200" />
            ))}
          </div>
          <div className="h-96 bg-white rounded-3xl border border-slate-200" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 pt-32 pb-16 px-4 text-center">
        <div className="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-8 shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-700 flex items-center justify-center mx-auto">
            <Wallet size={22} />
          </div>
          <h1 className="text-xl font-black text-slate-900">Sign In Required</h1>
          <p className="text-sm text-slate-500">
            Please sign in to access your Smart Escrow Wallet and transaction history.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-bold transition-all"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  const effectiveRole =
    activeRole === "mentor" ? "mentor" : activeRole === "admin" ? "admin" : "learner";
  const explorerBase = activeNet?.explorerUrl || "https://sepolia.arbiscan.io";

  return (
    <div className="min-h-screen bg-slate-50 pt-24 pb-20 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-purple-700 mb-2 transition-colors"
            >
              <ArrowLeft size={14} />
              <span>Back to Dashboard</span>
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight flex items-center gap-2.5">
              <Wallet size={26} className="text-purple-600" />
              <span>Wallet & Transaction History</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Manage your gasless ERC-4337 Smart Escrow Wallet, live balances, and Arbitrum settlement records.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              href="/faucet"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-bold transition-all"
            >
              <Droplets size={14} />
              <span>USDC Faucet</span>
            </Link>
            {resolvedWallet && (
              <a
                href={`${explorerBase}/address/${resolvedWallet}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold transition-all"
              >
                <span>View on Arbiscan</span>
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>

        {/* Full Smart Escrow Wallet Card */}
        <WalletConnectCard />

        {/* Live Balance & Protocol Summary Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50/40 to-white border border-emerald-100/90 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-emerald-900/70 text-xs font-bold uppercase tracking-wider">
                Available USDC
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold flex items-center gap-1">
                <Coins size={10} /> Spendable
              </span>
            </div>
            <p className="text-emerald-950 font-black text-2xl sm:text-3xl font-mono tracking-tight">
              {isLoadingBalances && usdcBalance === null
                ? "..."
                : usdcBalance !== null
                ? `$${usdcBalance.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : "$0.00"}
            </p>
            <p className="text-emerald-700 text-[11px] mt-1.5 font-medium">
              Ready for milestone escrow funding & payouts
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-gradient-to-br from-sky-50 via-blue-50/40 to-white border border-sky-100/90 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sky-900/70 text-xs font-bold uppercase tracking-wider">
                Gas Reserve
              </span>
              <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-bold flex items-center gap-1">
                <Fuel size={10} /> Arbitrum ETH
              </span>
            </div>
            <p className="text-sky-950 font-black text-2xl sm:text-3xl font-mono tracking-tight">
              {isLoadingBalances && ethBalance === null
                ? "..."
                : ethBalance !== null
                ? `${ethBalance.toFixed(4)} ETH`
                : "0.0000 ETH"}
            </p>
            <p className="text-sky-700 text-[11px] mt-1.5 font-medium">
              Candide Paymaster sponsors gasless UserOperations
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-50 to-indigo-50/60 border border-purple-100 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-purple-900/60 text-xs font-bold uppercase tracking-wider">
                Settlement Layer
              </span>
              <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 text-[10px] font-bold">
                Active
              </span>
            </div>
            <p className="text-purple-950 font-black text-2xl sm:text-3xl tracking-tight">
              {activeNet?.name || "Arbitrum Sepolia"}
            </p>
            <p className="text-purple-700 text-[11px] mt-1.5 font-medium">
              Chain ID {activeNet?.chainId || 421614} non-custodial escrow
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-100 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-amber-900/60 text-xs font-bold uppercase tracking-wider">
                Escrow Guarantee
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold flex items-center gap-1">
                <ShieldCheck size={10} /> Audited
              </span>
            </div>
            <p className="text-amber-950 font-black text-2xl sm:text-3xl tracking-tight">
              100% Protected
            </p>
            <p className="text-amber-700 text-[11px] mt-1.5 font-medium">
              Funds release strictly upon mutual milestone sign-off
            </p>
          </div>
        </div>

        {/* Full Transaction History & Settlement Audit */}
        <TransactionHistorySection
          role={effectiveRole}
          userId={user?.id}
          walletAddress={resolvedWallet}
          email={user?.email}
        />
      </div>
    </div>
  );
}
