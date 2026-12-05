"use client";

import { useState, useEffect, useCallback } from "react";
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
  Lock,
  Unlock,
  KeyRound,
  ShieldAlert,
  RotateCcw,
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
              Manage your gasless ERC-4337 Smart Escrow Wallet, transfer funds, protect against account theft, and audit settlements.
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

        {/* Frozen Alert Banner */}
        {security.walletFrozen && (
          <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-rose-900">
              <ShieldAlert size={20} className="text-rose-600 shrink-0" />
              <div className="text-xs sm:text-sm">
                <strong className="block font-extrabold">Smart Wallet Frozen</strong>
                <span>All outgoing transfers and escrow funding are locked. Unfreeze below or run Recovery Sweep.</span>
              </div>
            </div>
          </div>
        )}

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
                Security Status
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 ${
                  security.walletFrozen
                    ? "bg-rose-100 text-rose-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                <ShieldCheck size={10} /> {security.walletFrozen ? "Frozen" : "Protected"}
              </span>
            </div>
            <p className="text-amber-950 font-black text-2xl sm:text-3xl tracking-tight">
              {security.hasPin ? "PIN Active" : "No PIN Yet"}
            </p>
            <p className="text-amber-700 text-[11px] mt-1.5 font-medium">
              Per-transfer cap: ${Number(security.dailyTransferLimitUsd || 500).toLocaleString()} USDC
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
              <div className={security.hasPin ? "md:col-span-4" : "md:col-span-6"}>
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

              {/* Transfer PIN (if configured) */}
              {security.hasPin && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    6-Digit PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={transferPin}
                    onChange={(e) => setTransferPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="••••••"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-purple-500 focus:outline-none text-xs sm:text-sm font-mono text-slate-900 text-center tracking-widest"
                  />
                </div>
              )}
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
                disabled={sending || !resolvedWallet || security.walletFrozen}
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

        {/* Smart Wallet Anti-Theft & Recovery Security Panel */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-slate-200/80 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black text-slate-950 flex items-center gap-2">
                <ShieldCheck size={19} className="text-purple-600" />
                <span>Smart Wallet Security & Anti-Theft Recovery</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Protect your Smart Wallet with a 6-digit Transfer PIN, 1-click Emergency Freeze, transfer caps, and a trusted Recovery Backup Address.
              </p>
            </div>
            {loadingSec && <Loader2 size={16} className="animate-spin text-slate-400" />}
          </div>

          {secMessage.text && (
            <div
              className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                secMessage.type === "error"
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              {secMessage.type === "error" ? (
                <AlertCircle size={15} className="text-rose-600 shrink-0" />
              ) : (
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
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
                    <Lock size={15} className="text-rose-600" />
                  ) : (
                    <Unlock size={15} className="text-emerald-600" />
                  )}
                  <span>Emergency Wallet Freeze</span>
                </h3>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                    security.walletFrozen
                      ? "bg-rose-100 text-rose-800 border-rose-200"
                      : "bg-emerald-100 text-emerald-800 border-emerald-200"
                  }`}
                >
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
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                  <button
                    type="button"
                    disabled={togglingFreeze}
                    onClick={() => handleToggleFreeze(false)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    {togglingFreeze ? "Unfreezing..." : "Unfreeze Wallet"}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={togglingFreeze}
                  onClick={() => handleToggleFreeze(true)}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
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
                  <KeyRound size={15} className="text-purple-600" />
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
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-500"
                />
                {security.hasPin && (
                  <input
                    type="password"
                    value={currentPinOrPass}
                    onChange={(e) => setCurrentPinOrPass(e.target.value)}
                    placeholder="Current PIN or Password"
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-purple-500"
                  />
                )}
              </div>
              <button
                type="submit"
                disabled={savingPin}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                {savingPin ? "Saving..." : security.hasPin ? "Update Transfer PIN" : "Enable Transfer PIN"}
              </button>
            </form>

            {/* 3. Recovery Backup Address & Transfer Limit */}
            <form onSubmit={handleSaveSettings} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <ShieldCheck size={15} className="text-indigo-600" />
                <span>Recovery Backup Address & Per-Tx Cap</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="Trusted Backup 0x... Address"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-500"
                />
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  placeholder="Max USDC per transfer"
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-500"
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
                  className="w-full sm:w-56 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-purple-500"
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
            <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
              <h3 className="text-sm font-extrabold text-amber-950 flex items-center gap-2">
                <RotateCcw size={15} className="text-amber-700" />
                <span>Emergency Recovery Sweep (Gasless)</span>
              </h3>
              <p className="text-xs text-amber-900/80 leading-relaxed">
                Move 100% of available funds straight to your saved Recovery Backup Address, even while the wallet is frozen.
              </p>
              <input
                type="password"
                value={sweepCred}
                onChange={(e) => setSweepCred(e.target.value)}
                placeholder="Verify with PIN or Account Password"
                className="w-full px-3.5 py-2 rounded-xl border border-amber-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sweeping || !security.recoveryAddress}
                  onClick={() => handleRecoverySweep("USDC")}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  {sweeping ? "Sweeping..." : "Sweep All USDC"}
                </button>
                <button
                  type="button"
                  disabled={sweeping || !security.recoveryAddress}
                  onClick={() => handleRecoverySweep("ETH")}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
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
  );
}
