"use client";

import { useState } from "react";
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
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Zap,
} from "lucide-react";

export default function DashboardWalletPage() {
  const { user, loading, activeRole, walletAddress } = useAuth();
  const resolvedWallet = walletAddress || user?.walletAddress || "";
  const {
    usdcBalance,
    ethBalance,
    isLoading: isLoadingBalances,
    refreshBalances,
  } = useWalletBalances(resolvedWallet);
  const activeNet = getActiveNetwork();

  const [asset, setAsset] = useState("USDC");
  const [recipientAddress, setRecipientAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendResult, setSendResult] = useState(null);

  const handleSetMax = () => {
    setSendError("");
    if (asset === "USDC") {
      setAmount(usdcBalance !== null ? String(usdcBalance) : "0");
    } else {
      setAmount(ethBalance !== null ? ethBalance.toFixed(6) : "0");
    }
  };

  const handleSendTransfer = async (e) => {
    e.preventDefault();
    setSendError("");
    setSendResult(null);

    if (!recipientAddress.trim() || !/^0x[a-fA-F0-9]{40}$/.test(recipientAddress.trim())) {
      setSendError("Please enter a valid Arbitrum wallet or exchange address (0x...).");
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setSendError("Please enter a valid amount greater than 0.");
      return;
    }

    setSending(true);
    try {
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("tl_jwt") || localStorage.getItem("tl_token")
          : null;

      const res = await fetch("/api/wallet/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          recipientAddress: recipientAddress.trim(),
          amount: numericAmount,
          asset,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Transfer failed.");
      }

      setSendResult(data);
      setAmount("");
      refreshBalances();
    } catch (err) {
      setSendError(err.message || "Failed to execute gasless transfer.");
    } finally {
      setSending(false);
    }
  };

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
              Manage your gasless ERC-4337 Smart Escrow Wallet, transfer funds to external wallets or exchanges, and audit Arbitrum settlements.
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

        {/* Send / Withdraw to External Wallet or Exchange (Gasless) */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-purple-100 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
                <Send size={18} className="text-purple-600" />
                <span>Send to External Wallet or Exchange</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Transfer USDC or ETH from your Smart Wallet to any Arbitrum wallet or exchange deposit address.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shrink-0">
              <Zap size={13} className="text-emerald-600" />
              <span>Gas Fee: 0 ETH (Sponsored)</span>
            </div>
          </div>

          <form onSubmit={handleSendTransfer} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Asset Selector */}
              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Asset
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  {["USDC", "ETH"].map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => {
                        setAsset(item);
                        setSendError("");
                      }}
                      className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        asset === item
                          ? "bg-white text-purple-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recipient Address */}
              <div className="md:col-span-6">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Recipient Wallet or Exchange Address ({activeNet?.shortName || "Arbitrum"})
                </label>
                <input
                  type="text"
                  value={recipientAddress}
                  onChange={(e) => setRecipientAddress(e.target.value)}
                  placeholder="0x..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-500 focus:outline-none text-xs sm:text-sm font-mono text-slate-900"
                />
              </div>

              {/* Amount + Max */}
              <div className="md:col-span-3">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Amount ({asset})
                  </label>
                  <button
                    type="button"
                    onClick={handleSetMax}
                    className="text-[11px] font-bold text-purple-600 hover:text-purple-800 cursor-pointer"
                  >
                    Max
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={asset === "USDC" ? "0.00" : "0.0000"}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-500 focus:outline-none text-xs sm:text-sm font-mono text-slate-900"
                />
              </div>
            </div>

            {sendError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="text-rose-600 shrink-0" />
                <span>{sendError}</span>
              </div>
            )}

            {sendResult && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  <span>
                    Sent {sendResult.amount} {sendResult.asset} to{" "}
                    <span className="font-mono">
                      {sendResult.recipientAddress.slice(0, 6)}...{sendResult.recipientAddress.slice(-4)}
                    </span>{" "}
                    with 0 ETH gas fee.
                  </span>
                </div>
                {sendResult.explorerUrl && (
                  <a
                    href={sendResult.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-800 hover:text-emerald-950 font-bold underline shrink-0"
                  >
                    <span>View on Arbiscan</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                Network gas fee is automatically sponsored via Candide ERC-4337 Paymaster. Make sure the recipient supports {activeNet?.name || "Arbitrum Sepolia"}.
              </p>
              <button
                type="submit"
                disabled={sending || !resolvedWallet}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-all shadow-sm cursor-pointer shrink-0"
              >
                {sending ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Sending Gaslessly...</span>
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    <span>Send {asset} Gaslessly</span>
                  </>
                )}
              </button>
            </div>
          </form>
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
