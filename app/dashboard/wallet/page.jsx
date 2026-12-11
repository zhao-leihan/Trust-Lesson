"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useAuth } from "../../../src/context/AuthContext";
import { useWalletBalances } from "../../../src/hooks/useWalletBalances";
import { getActiveNetwork } from "../../../lib/networkConfig";
import TransactionHistorySection from "../../../src/components/TransactionHistorySection";
import Footer from "../../../src/components/Footer";
import { ArbitrumIcon } from "../../../src/components/CurrencyBadge";
import {
  Wallet,
  ShieldCheck,
  ArrowLeft,
  Droplets,
  ExternalLink,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Zap,
  Lock,
  Unlock,
  KeyRound,
  ShieldAlert,
  RotateCcw,
  Copy,
  RefreshCw,
} from "lucide-react";

export default function DashboardWalletPage() {
  const { user, loading, activeRole, walletAddress } = useAuth();
  const resolvedWallet = walletAddress || user?.walletAddress || "";
  const {
    usdcBalance,
    usdtBalance,
    ethBalance,
    isLoading: isLoadingBalances,
    refreshBalances,
  } = useWalletBalances(resolvedWallet);
  const activeNet = getActiveNetwork();

  const [copiedAddr, setCopiedAddr] = useState(false);
  const [isCardFlipped, setIsCardFlipped] = useState(false);

  const totalStableBalance =
    usdcBalance !== null || usdtBalance !== null
      ? Number(usdcBalance || 0) + Number(usdtBalance || 0)
      : null;

  // Transfer state
  const [asset, setAsset] = useState("USDC");
  const [recipientAddress, setRecipientAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [transferPin, setTransferPin] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendResult, setSendResult] = useState(null);

  // Security state
  const [security, setSecurity] = useState({
    walletFrozen: false,
    hasPin: false,
    hasPassword: true,
    recoveryAddress: "",
    dailyTransferLimitUsd: 500,
  });
  const [loadingSec, setLoadingSec] = useState(true);
  const [secMessage, setSecMessage] = useState({ type: "", text: "" });

  // PIN form
  const [newPin, setNewPin] = useState("");
  const [currentPinOrPass, setCurrentPinOrPass] = useState("");
  const [savingPin, setSavingPin] = useState(false);

  // Freeze / Unfreeze
  const [unfreezeCred, setUnfreezeCred] = useState("");
  const [togglingFreeze, setTogglingFreeze] = useState(false);

  // Recovery & Limit settings
  const [recoveryInput, setRecoveryInput] = useState("");
  const [limitInput, setLimitInput] = useState("500");
  const [settingsPin, setSettingsPin] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  // Recovery Sweep
  const [sweepCred, setSweepCred] = useState("");
  const [sweeping, setSweeping] = useState(false);

  const getAuthHeaders = () => {
    const token =
      typeof window !== "undefined"
        ? localStorage.getItem("tl_jwt") || localStorage.getItem("tl_token")
        : null;
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const fetchSecurity = useCallback(async () => {
    try {
      setLoadingSec(true);
      const res = await fetch("/api/wallet/security", { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setSecurity(data);
        setRecoveryInput(data.recoveryAddress || "");
        setLimitInput(String(data.dailyTransferLimitUsd ?? 500));
      }
    } catch {
      // ignore
    } finally {
      setLoadingSec(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchSecurity();
    }
  }, [user, fetchSecurity]);

  const handleCopyAddress = () => {
    if (!resolvedWallet) return;
    navigator.clipboard.writeText(resolvedWallet);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 2000);
  };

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

    if (security.walletFrozen) {
      setSendError("Your Smart Wallet is frozen. Unfreeze it or use Recovery Sweep.");
      return;
    }

    if (!recipientAddress.trim() || !/^0x[a-fA-F0-9]{40}$/.test(recipientAddress.trim())) {
      setSendError("Please enter a valid Arbitrum wallet or exchange address (0x...).");
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setSendError("Please enter a valid amount greater than 0.");
      return;
    }

    if (security.hasPin && !/^\d{6}$/.test(transferPin)) {
      setSendError("Please enter your 6-digit Transfer PIN.");
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/wallet/send", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          recipientAddress: recipientAddress.trim(),
          amount: numericAmount,
          asset,
          pin: transferPin || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Transfer failed.");
      }

      setSendResult(data);
      setAmount("");
      setTransferPin("");
      refreshBalances();
    } catch (err) {
      setSendError(err.message || "Failed to execute gasless transfer.");
    } finally {
      setSending(false);
    }
  };

  const handleSavePin = async (e) => {
    e.preventDefault();
    setSecMessage({ type: "", text: "" });
    if (!/^\d{6}$/.test(newPin)) {
      setSecMessage({ type: "error", text: "Transfer PIN must be 6 digits." });
      return;
    }
    setSavingPin(true);
    try {
      const res = await fetch("/api/wallet/security/pin", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          pin: newPin,
          currentPin: /^\d{6}$/.test(currentPinOrPass) ? currentPinOrPass : undefined,
          accountPassword: !/^\d{6}$/.test(currentPinOrPass) ? currentPinOrPass : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save PIN.");
      setNewPin("");
      setCurrentPinOrPass("");
      setSecMessage({ type: "success", text: "6-digit Transfer PIN updated." });
      fetchSecurity();
    } catch (err) {
      setSecMessage({ type: "error", text: err.message });
    } finally {
      setSavingPin(false);
    }
  };

  const handleToggleFreeze = async (targetFrozen) => {
    setSecMessage({ type: "", text: "" });
    if (!targetFrozen && !unfreezeCred.trim() && (security.hasPin || security.hasPassword)) {
      setSecMessage({ type: "error", text: "Enter your Transfer PIN or account password to unfreeze." });
      return;
    }
    setTogglingFreeze(true);
    try {
      const res = await fetch("/api/wallet/security/freeze", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          frozen: targetFrozen,
          pin: /^\d{6}$/.test(unfreezeCred.trim()) ? unfreezeCred.trim() : undefined,
          accountPassword: !/^\d{6}$/.test(unfreezeCred.trim()) ? unfreezeCred.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update freeze status.");
      setUnfreezeCred("");
      setSecMessage({
        type: "success",
        text: targetFrozen
          ? "Smart Wallet frozen. All outgoing transfers and escrow spending are blocked."
          : "Smart Wallet unfrozen and active.",
      });
      fetchSecurity();
    } catch (err) {
      setSecMessage({ type: "error", text: err.message });
    } finally {
      setTogglingFreeze(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSecMessage({ type: "", text: "" });
    setSavingSettings(true);
    try {
      const res = await fetch("/api/wallet/security/settings", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          recoveryAddress: recoveryInput.trim(),
          dailyTransferLimitUsd: Number(limitInput) || 500,
          pin: settingsPin || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save security settings.");
      setSettingsPin("");
      setSecMessage({ type: "success", text: "Recovery address and transfer limit saved." });
      fetchSecurity();
    } catch (err) {
      setSecMessage({ type: "error", text: err.message });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRecoverySweep = async (sweepAsset) => {
    setSecMessage({ type: "", text: "" });
    if (!security.recoveryAddress) {
      setSecMessage({ type: "error", text: "Save a Recovery Backup Address first." });
      return;
    }
    if (!sweepCred.trim()) {
      setSecMessage({ type: "error", text: "Enter your Transfer PIN or account password to run Recovery Sweep." });
      return;
    }
    setSweeping(true);
    try {
      const res = await fetch("/api/wallet/security/recover-sweep", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          asset: sweepAsset,
          pin: /^\d{6}$/.test(sweepCred.trim()) ? sweepCred.trim() : undefined,
          accountPassword: !/^\d{6}$/.test(sweepCred.trim()) ? sweepCred.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Recovery sweep failed.");
      setSweepCred("");
      setSecMessage({
        type: "success",
        text: `Swept ${data.amount} ${data.asset} to recovery address ${data.recoveryAddress.slice(0, 6)}...${data.recoveryAddress.slice(-4)}.`,
      });
      refreshBalances();
    } catch (err) {
      setSecMessage({ type: "error", text: err.message });
    } finally {
      setSweeping(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 pt-28 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto animate-pulse space-y-6">
          <div className="h-10 w-64 bg-slate-200 rounded-2xl" />
          <div className="h-64 bg-slate-200 rounded-3xl" />
          <div className="h-80 bg-white rounded-3xl border border-slate-200" />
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
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-sm font-bold transition-all"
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
  const shortAddr = resolvedWallet
    ? `${resolvedWallet.slice(0, 8)}...${resolvedWallet.slice(-6)}`
    : "Not Provisioned";

  return (
    <>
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
              <Wallet size={26} className="text-purple-700" />
              <span>Wallet & Transaction History</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Gasless ERC-4337 Smart Wallet, external transfers, anti-theft protection, and settlement audit.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              href="/faucet"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-purple-50 text-purple-700 border border-purple-200 text-xs font-bold transition-all"
            >
              <Droplets size={14} />
              <span>USDC Faucet</span>
            </Link>
            {resolvedWallet && (
              <a
                href={`${explorerBase}/address/${resolvedWallet}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-slate-200 text-xs font-bold transition-all"
              >
                <span>View on Arbiscan</span>
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>

        {/* Frozen Alert Banner */}
        {security.walletFrozen && (
          <div className="p-4 rounded-2xl bg-purple-950 text-white border border-purple-800 flex items-center gap-3">
            <ShieldAlert size={20} className="text-purple-200 shrink-0" />
            <div className="text-xs sm:text-sm">
              <strong className="block font-extrabold">Smart Wallet Frozen</strong>
              <span className="text-purple-200">
                Outgoing transfers and escrow spending are locked. Unfreeze below or run Recovery Sweep.
              </span>
            </div>
          </div>
        )}

        {/* Top Row: Flippable Virtual Monster Smart Wallet Card + Compact Monochrome Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* 3D Flippable Virtual Smart Wallet Card */}
          <div
            className="lg:col-span-7 min-h-[260px] sm:min-h-[285px] cursor-pointer"
            style={{ perspective: "1200px" }}
            onClick={() => setIsCardFlipped((prev) => !prev)}
            title="Click card to flip and view USDC / USDT breakdown"
          >
            <motion.div
              animate={{ rotateY: isCardFlipped ? 180 : 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformStyle: "preserve-3d" }}
              className="relative w-full h-full min-h-[260px] sm:min-h-[285px]"
            >
              {/* FRONT FACE */}
              <div
                style={{ backfaceVisibility: "hidden" }}
                className="absolute inset-0 rounded-3xl overflow-hidden shadow-lg border border-purple-900/40 flex flex-col justify-between p-6 sm:p-8 text-white bg-gradient-to-br from-[#1e1b4b] via-[#312e81] to-[#4c1d95]"
              >
                <img
                  src="/wallet-card-bg.jpg"
                  alt="Trust Lesson Smart Wallet Card"
                  className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#1e1b4b]/90 via-[#1e1b4b]/55 to-transparent pointer-events-none" />

                {/* Top Card Header: White Trust Lesson Logo (no container) + Arbitrum Logo (no container) */}
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src="/logo-white.svg"
                      alt="Trust Lesson"
                      className="h-7 w-auto object-contain select-none"
                    />
                    <span className="text-xs font-extrabold tracking-wide text-white/95">
                      Smart Escrow Wallet
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {security.walletFrozen && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200">
                        Frozen
                      </span>
                    )}
                    <ArbitrumIcon size={24} />
                  </div>
                </div>

                {/* Total Combined Balance (USDC + USDT) */}
                <div className="relative z-10 my-4 max-w-[65%]">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-200 block">
                    Total Balance (USDC + USDT)
                  </span>
                  <p className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-white mt-1">
                    {isLoadingBalances && totalStableBalance === null
                      ? "..."
                      : totalStableBalance !== null
                      ? `$${totalStableBalance.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      : "$0.00"}
                  </p>
                  <span className="text-xs font-mono text-purple-200/90 mt-1.5 block">
                    Gas Reserve:{" "}
                    {isLoadingBalances && ethBalance === null
                      ? "..."
                      : ethBalance !== null
                      ? `${ethBalance.toFixed(4)} ETH`
                      : "0.0000 ETH"}{" "}
                    (Sponsored)
                  </span>
                </div>

                {/* Bottom Card Footer: Address + Flip Hint */}
                <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap">
                  <div
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 backdrop-blur-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="font-mono text-xs text-white tracking-wide">{shortAddr}</span>
                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="text-purple-200 hover:text-white transition-colors cursor-pointer"
                      title="Copy Smart Wallet Address"
                    >
                      {copiedAddr ? <CheckCircle2 size={13} className="text-white" /> : <Copy size={13} />}
                    </button>
                    <button
                      type="button"
                      onClick={refreshBalances}
                      disabled={isLoadingBalances}
                      className="text-purple-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                      title="Refresh Balances"
                    >
                      <RefreshCw size={13} className={isLoadingBalances ? "animate-spin" : ""} />
                    </button>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-purple-200 inline-flex items-center gap-1.5">
                    <RotateCcw size={11} />
                    Click to view USDC / USDT
                  </span>
                </div>
              </div>

              {/* BACK FACE: Individual USDC & USDT Breakdown */}
              <div
                style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
                className="absolute inset-0 rounded-3xl overflow-hidden shadow-lg border border-purple-900/40 flex flex-col justify-between p-6 sm:p-8 text-white bg-gradient-to-br from-[#2e1065] via-[#3b0764] to-[#1e1b4b]"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src="/logo-white.svg"
                      alt="Trust Lesson"
                      className="h-6 w-auto object-contain select-none"
                    />
                    <span className="text-xs font-extrabold tracking-wide text-purple-100 uppercase">
                      Asset Breakdown
                    </span>
                  </div>
                  <ArbitrumIcon size={22} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
                  <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                      USDC Balance
                    </span>
                    <p className="text-lg sm:text-xl font-black font-mono text-white mt-1">
                      {isLoadingBalances && usdcBalance === null
                        ? "..."
                        : `${Number(usdcBalance || 0).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                      USDT Balance
                    </span>
                    <p className="text-lg sm:text-xl font-black font-mono text-white mt-1">
                      {isLoadingBalances && usdtBalance === null
                        ? "..."
                        : `${Number(usdtBalance || 0).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                      Gas (ETH)
                    </span>
                    <p className="text-lg sm:text-xl font-black font-mono text-white mt-1">
                      {isLoadingBalances && ethBalance === null
                        ? "..."
                        : `${Number(ethBalance || 0).toFixed(4)}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="font-mono text-[11px] text-purple-200 break-all">
                    {resolvedWallet || "Not Provisioned"}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-purple-200 inline-flex items-center gap-1.5 shrink-0">
                    <RotateCcw size={11} />
                    Click to flip back
                  </span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Right Column: Monochrome Metric List Card */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-purple-100 shadow-xs p-6 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-sm font-black text-slate-950 uppercase tracking-wider">
                Wallet Overview
              </h2>
              <span className="text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2.5 py-0.5 rounded-full">
                {security.hasPin ? "PIN Active" : "No PIN"}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 font-semibold">Network</span>
                <span className="font-extrabold text-slate-900">
                  {activeNet?.name || "Arbitrum Sepolia"} ({activeNet?.chainId || 421614})
                </span>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 font-semibold">Gas Sponsorship</span>
                <span className="font-extrabold text-purple-700">0 ETH (Candide Paymaster)</span>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 font-semibold">Per-Transfer Cap</span>
                <span className="font-extrabold text-slate-900 font-mono">
                  ${Number(security.dailyTransferLimitUsd || 500).toLocaleString()} USDC
                </span>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 font-semibold">Security Status</span>
                <span className="font-extrabold text-purple-700">
                  {security.walletFrozen ? "Frozen" : "Protected"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Send / Withdraw to External Wallet or Exchange (Gasless) */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-purple-100 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
                <Send size={18} className="text-purple-700" />
                <span>Send to External Wallet or Exchange</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Transfer USDC or ETH from your Smart Wallet to any Arbitrum wallet or exchange deposit address.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-800 text-xs font-bold shrink-0">
              <Zap size={13} className="text-purple-700" />
              <span>Gas Fee: 0 ETH (Sponsored)</span>
            </div>
          </div>

          <form onSubmit={handleSendTransfer} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Asset</label>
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
                          ? "bg-purple-700 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>

              <div className={security.hasPin ? "md:col-span-4" : "md:col-span-6"}>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Recipient Wallet or Exchange Address ({activeNet?.shortName || "Arbitrum"})
                </label>
                <input
                  type="text"
                  value={recipientAddress}
                  onChange={(e) => setRecipientAddress(e.target.value)}
                  placeholder="0x..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 focus:outline-none text-xs sm:text-sm font-mono text-slate-900"
                />
              </div>

              <div className="md:col-span-3">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">Amount ({asset})</label>
                  <button
                    type="button"
                    onClick={handleSetMax}
                    className="text-[11px] font-bold text-purple-700 hover:text-purple-900 cursor-pointer"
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
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 focus:outline-none text-xs sm:text-sm font-mono text-slate-900"
                />
              </div>

              {security.hasPin && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">6-Digit PIN</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={transferPin}
                    onChange={(e) => setTransferPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="••••••"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-600 focus:outline-none text-xs sm:text-sm font-mono text-slate-900 text-center tracking-widest"
                  />
                </div>
              )}
            </div>

            {sendError && (
              <div className="p-3.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="text-purple-300 shrink-0" />
                <span>{sendError}</span>
              </div>
            )}

            {sendResult && (
              <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200 text-purple-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 size={16} className="text-purple-700 shrink-0" />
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
                    className="inline-flex items-center gap-1 text-purple-800 hover:text-purple-950 font-bold underline shrink-0"
                  >
                    <span>View on Arbiscan</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-500">
                Network gas fee is automatically sponsored. Ensure the recipient supports {activeNet?.name || "Arbitrum Sepolia"}.
              </p>
              <button
                type="submit"
                disabled={sending || !resolvedWallet || security.walletFrozen}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-all shadow-sm cursor-pointer shrink-0"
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

        {/* Smart Wallet Anti-Theft & Recovery Security Panel (Monochrome Purple & Slate) */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-purple-100 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
                <ShieldCheck size={19} className="text-purple-700" />
                <span>Smart Wallet Security & Anti-Theft Recovery</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Protect your Smart Wallet with a 6-digit Transfer PIN, Emergency Freeze, transfer cap, and Recovery Backup Address.
              </p>
            </div>
            {loadingSec && <Loader2 size={16} className="animate-spin text-slate-400" />}
          </div>

          {secMessage.text && (
            <div
              className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                secMessage.type === "error"
                  ? "bg-slate-900 border-slate-800 text-white"
                  : "bg-purple-50 border-purple-200 text-purple-950"
              }`}
            >
              {secMessage.type === "error" ? (
                <AlertCircle size={15} className="text-purple-300 shrink-0" />
              ) : (
                <CheckCircle2 size={15} className="text-purple-700 shrink-0" />
              )}
              <span>{secMessage.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Emergency Freeze Lock */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  {security.walletFrozen ? (
                    <Lock size={15} className="text-purple-700" />
                  ) : (
                    <Unlock size={15} className="text-purple-700" />
                  )}
                  <span>Emergency Wallet Freeze</span>
                </h3>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                  {security.walletFrozen ? "FROZEN" : "ACTIVE"}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Immediately block all outgoing transfers and escrow spending if you suspect unauthorized account access.
              </p>
              {security.walletFrozen ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="password"
                    value={unfreezeCred}
                    onChange={(e) => setUnfreezeCred(e.target.value)}
                    placeholder="Transfer PIN or Account Password"
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                  />
                  <button
                    type="button"
                    disabled={togglingFreeze}
                    onClick={() => handleToggleFreeze(false)}
                    className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    {togglingFreeze ? "Unfreezing..." : "Unfreeze Wallet"}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={togglingFreeze}
                  onClick={() => handleToggleFreeze(true)}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Lock size={13} />
                  <span>{togglingFreeze ? "Freezing..." : "Freeze Wallet Now"}</span>
                </button>
              )}
            </div>

            {/* 2. 6-Digit Transfer PIN */}
            <form onSubmit={handleSavePin} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <KeyRound size={15} className="text-purple-700" />
                  <span>6-Digit Transfer PIN</span>
                </h3>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                  {security.hasPin ? "Configured" : "Recommended"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="New 6-digit PIN"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-600"
                />
                {security.hasPin && (
                  <input
                    type="password"
                    value={currentPinOrPass}
                    onChange={(e) => setCurrentPinOrPass(e.target.value)}
                    placeholder="Current PIN or Password"
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                  />
                )}
              </div>
              <button
                type="submit"
                disabled={savingPin}
                className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                {savingPin ? "Saving..." : security.hasPin ? "Update Transfer PIN" : "Enable Transfer PIN"}
              </button>
            </form>

            {/* 3. Recovery Backup Address & Transfer Limit */}
            <form onSubmit={handleSaveSettings} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <ShieldCheck size={15} className="text-purple-700" />
                <span>Recovery Backup Address & Per-Tx Cap</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="Trusted Backup 0x... Address"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-600"
                />
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  placeholder="Max USDC per transfer"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-600"
                />
              </div>
              {security.hasPin && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={settingsPin}
                  onChange={(e) => setSettingsPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="Confirm with 6-digit PIN"
                  className="w-full sm:w-56 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-600"
                />
              )}
              <div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  {savingSettings ? "Saving..." : "Save Recovery & Cap"}
                </button>
              </div>
            </form>

            {/* 4. Emergency Recovery Sweep */}
            <div className="p-5 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-950 flex items-center gap-2">
                <RotateCcw size={15} className="text-purple-700" />
                <span>Emergency Recovery Sweep (Gasless)</span>
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Move 100% of available funds straight to your saved Recovery Backup Address, even while frozen.
              </p>
              <input
                type="password"
                value={sweepCred}
                onChange={(e) => setSweepCred(e.target.value)}
                placeholder="Verify with PIN or Account Password"
                className="w-full px-3.5 py-2 rounded-xl border border-purple-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-purple-600"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sweeping || !security.recoveryAddress}
                  onClick={() => handleRecoverySweep("USDC")}
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  {sweeping ? "Sweeping..." : "Sweep All USDC"}
                </button>
                <button
                  type="button"
                  disabled={sweeping || !security.recoveryAddress}
                  onClick={() => handleRecoverySweep("ETH")}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  Sweep All ETH
                </button>
              </div>
            </div>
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
    <Footer />
    </>
  );
}
