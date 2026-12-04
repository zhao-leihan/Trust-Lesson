/**
 * Trust Lesson — Candide ERC-4337 Smart Account & Paymaster Service
 *
 * Uses `abstractionkit` (Candide) to provision Safe Smart Accounts (v0.3.0)
 * for every user on register/login and execute gasless UserOperations.
 */

import crypto from "crypto";
import { ethers } from "ethers";
import { SafeAccountV0_3_0, CandidePaymaster } from "abstractionkit";

function getEncryptionKey() {
  const secret = process.env.JWT_SECRET || "trust_lesson_default_secret_key_change_in_prod";
  return crypto.createHash("sha256").update(String(secret)).digest();
}

export function encryptSignerKey(privateKeyHex) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(privateKeyHex, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSignerKey(payload) {
  if (!payload || !payload.includes(":")) return null;
  const [ivHex, tagHex, dataHex] = payload.split(":");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Generates a brand-new Candide Safe Smart Account (ERC-4337 v0.3.0) + encrypted owner signer key.
 */
export function generateCandideSmartWallet() {
  const ownerWallet = ethers.Wallet.createRandom();
  const safeAccount = SafeAccountV0_3_0.initializeNewAccount([ownerWallet.address]);
  return {
    smartWalletAddress: safeAccount.accountAddress.toLowerCase(),
    ownerAddress: ownerWallet.address.toLowerCase(),
    encryptedSignerKey: encryptSignerKey(ownerWallet.privateKey),
  };
}

/**
 * Ensures a database User record has a provisioned Candide ERC-4337 Smart Wallet.
 * Creates and persists one automatically if missing (on login or register).
 */
export async function ensureUserSmartWallet(db, user) {
  if (!user) return null;
  if (user.smartWalletAddress && user.encryptedSignerKey && user.walletAddress) {
    return user;
  }

  const generated = generateCandideSmartWallet();
  const targetWalletAddress = user.walletAddress || generated.smartWalletAddress;

  const updated = await db.user.update({
    where: { id: user.id },
    data: {
      walletAddress: targetWalletAddress,
      smartWalletAddress: generated.smartWalletAddress,
      encryptedSignerKey: generated.encryptedSignerKey,
    },
  });
  return updated;
}

/**
 * Execute one or more contract calls gaslessly via Candide ERC-4337 Bundler & Paymaster.
 * Falls back to signing from the user's owner EOA / sponsor relayer if Candide Paymaster URL is not yet configured.
 */
export async function executeCandideGaslessTx({
  user,
  transactions, // Array of { to, value, data }
  rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc",
  bundlerUrl = process.env.CANDIDE_BUNDLER_URL || "",
  paymasterUrl = process.env.CANDIDE_PAYMASTER_URL || "",
  sponsorshipPolicyId = process.env.CANDIDE_SPONSORSHIP_POLICY_ID || undefined,
}) {
  if (!user?.encryptedSignerKey) {
    throw new Error("User smart wallet signer key is missing.");
  }

  const ownerPrivateKey = decryptSignerKey(user.encryptedSignerKey);
  const ownerWallet = new ethers.Wallet(ownerPrivateKey);
  const safeAccount = SafeAccountV0_3_0.initializeNewAccount([ownerWallet.address]);

  if (bundlerUrl) {
    let userOperation = await safeAccount.createUserOperation(transactions, rpcUrl, bundlerUrl);

    if (paymasterUrl) {
      const paymaster = new CandidePaymaster(paymasterUrl);
      const pmRes = await paymaster.createSponsorPaymasterUserOperation(
        safeAccount,
        userOperation,
        bundlerUrl,
        sponsorshipPolicyId || undefined
      );
      userOperation = Array.isArray(pmRes) ? pmRes[0] : (pmRes?.userOperation || pmRes);
    }

    userOperation.signature = safeAccount.signUserOperation(
      userOperation,
      [ownerPrivateKey],
      BigInt(process.env.NEXT_PUBLIC_CHAIN_ID || "421614")
    );

    const sendRes = await safeAccount.sendUserOperation(userOperation, bundlerUrl);
    const receipt = await sendRes.included();
    return {
      txHash: receipt?.receipt?.transactionHash || null,
      userOpHash: sendRes?.userOperationHash || null,
      smartWalletAddress: safeAccount.accountAddress,
      via: "candide-erc4337",
    };
  }

  return {
    txHash: null,
    smartWalletAddress: safeAccount.accountAddress,
    ownerPrivateKey,
    via: "local-signer-ready",
  };
}
