import React, { useEffect, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { ethers } from "ethers";
import { api } from "../services/api";
import { ESCROW_ADDRESS, ESCROW_ABI } from "../constants";
import { NetworkState } from "../types";

// ✅ Firebase 경로 확인 필수 (src/firebase.ts 파일이 있어야 함)
import { auth } from "../src/firebase"; 
import { RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult } from "firebase/auth";

// ✅ 전역 grecaptcha 객체 사용을 위한 선언
declare var grecaptcha: any;

interface ClaimProps {
  signer: ethers.JsonRpcSigner | null;
}

type DepositInfo = {
  token: string;
  amount: string; 
  expiry: number; 
};

declare global {
  interface Window {
    recaptchaVerifier: RecaptchaVerifier | undefined;
  }
}

export const Claim: React.FC<ClaimProps> = ({ signer }) => {
  const [searchParams] = useSearchParams();
  const [commitment, setCommitment] = useState("");

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [confirmResult, setConfirmResult] = useState<ConfirmationResult | null>(null);
  const [isCaptchaVerified, setIsCaptchaVerified] = useState(false);

  const [depositInfo, setDepositInfo] = useState<DepositInfo | null>(null);
  const [status, setStatus] = useState<NetworkState>(NetworkState.IDLE);
  const [message, setMessage] = useState("");

  // ✅ 위젯 ID를 저장할 ref
  const recaptchaWidgetId = useRef<any>(null);

  useEffect(() => {
    const c = searchParams.get("c");
    if (c) setCommitment(c);
  }, [searchParams]);

  useEffect(() => {
    if (window.recaptchaVerifier) return;

    const initRecaptcha = async () => {
      try {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          'size': 'normal',
          'callback': (response: any) => {
            console.log("Captcha Solved!");
            setIsCaptchaVerified(true);
            setMessage("Captcha verified. You can send OTP now.");
          },
          'expired-callback': () => {
            console.log("Captcha Expired");
            setIsCaptchaVerified(false);
            setMessage("Captcha expired. Please check it again.");
          }
        });

        // ✅ 렌더링 후 ID 저장 (리셋할 때 필요)
        recaptchaWidgetId.current = await window.recaptchaVerifier.render();
      } catch (err) {
        console.error("Recaptcha init error:", err);
      }
    };

    initRecaptcha();
  }, []);

  useEffect(() => {
    if (!commitment) return;
    (async () => {
      try {
        const info = await api.getDeposit(commitment);
        setDepositInfo(info);
      } catch {
        setDepositInfo(null);
      }
    })();
  }, [commitment]);

  const handleSendOtp = async () => {
    if (!phone) {
        setMessage("Please enter a phone number.");
        return;
    }
    if (!isCaptchaVerified) {
        setMessage("Please verify that you are not a robot.");
        return;
    }

    try {
      setStatus(NetworkState.LOADING);
      setMessage("Sending OTP...");
      
      const appVerifier = window.recaptchaVerifier;
      
      let formattedPhone = phone.trim();
      if (formattedPhone.startsWith("010")) {
        formattedPhone = formattedPhone.replace("010", "+8210");
      }
      
      const confirmation = await signInWithPhoneNumber(auth, formattedPhone, appVerifier!);
      
      setConfirmResult(confirmation); 
      setOtpSent(true);
      setMessage("OTP sent! Check your phone.");
      setStatus(NetworkState.IDLE);
    } catch (e: any) {
      console.error(e);
      setMessage(`Error: ${e?.message || "Failed to send OTP"}`);
      setStatus(NetworkState.ERROR);
      
      // ✅ [수정됨] grecaptcha 객체로 직접 리셋
      if (recaptchaWidgetId.current !== null) {
        grecaptcha.reset(recaptchaWidgetId.current);
        setIsCaptchaVerified(false);
      }
    }
  };

  const handleVerifyOtp = async () => {
    if (!confirmResult) {
        setMessage("Please request OTP first.");
        return;
    }
    try {
      setStatus(NetworkState.LOADING);
      setMessage("Verifying OTP...");
      
      const result = await confirmResult.confirm(otp);
      const user = result.user;
      const idToken = await user.getIdToken();
      
      setSessionToken(idToken);
      setMessage("Phone verified successfully.");
      setStatus(NetworkState.IDLE);
    } catch (e: any) {
      console.error(e);
      setMessage(`Error: ${e?.message || "Invalid Code"}`);
      setStatus(NetworkState.ERROR);
    }
  };

  const handleClaim = async () => {
    if (!commitment) {
      setMessage("Missing commitment in link.");
      setStatus(NetworkState.ERROR);
      return;
    }
    if (!signer) {
      setMessage("Please connect wallet first.");
      setStatus(NetworkState.ERROR);
      return;
    }
    if (!sessionToken) {
      setMessage("Please verify phone first.");
      setStatus(NetworkState.ERROR);
      return;
    }

    try {
      setStatus(NetworkState.LOADING);
      setMessage("Authenticating claim...");

      const recipient = await signer.getAddress();
      const authRes = await api.claimAuth(sessionToken, {
        commitment,
        recipient,
      });

      setMessage("Signature received. Sending claim transaction...");
      const escrow = new ethers.Contract(ESCROW_ADDRESS, ESCROW_ABI, signer);
      const tx = await escrow.claim(
        commitment,
        recipient,
        authRes.issuedAt,
        authRes.signature
      );

      setMessage("Transaction submitted. Waiting for confirmation...");
      await tx.wait();

      setMessage(`Success! Tx: ${tx.hash}`);
      setStatus(NetworkState.SUCCESS);
    } catch (e: any) {
      console.error(e);
      const reason = e?.reason || e?.message || "Unknown error";
      setMessage(`Claim Failed: ${reason}`);
      setStatus(NetworkState.ERROR);
    }
  };

  const prettyAmount = (wei: string) => {
    try { return ethers.formatUnits(BigInt(wei), 18); } 
    catch { return wei; }
  };
  const prettyExpiry = (exp: number) => {
    try { return new Date(exp * 1000).toLocaleString(); } 
    catch { return String(exp); }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold">Claim Tokens</h2>

      <div className="bg-white p-4 rounded-lg border border-gray-200 space-y-2">
        {depositInfo ? (
             <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
               <div className="bg-gray-50 border border-gray-200 rounded p-2">
                 <div className="text-xs text-gray-500">Token</div>
                 <div className="font-mono text-xs break-all">{depositInfo.token}</div>
               </div>
               <div className="bg-gray-50 border border-gray-200 rounded p-2">
                 <div className="text-xs text-gray-500">Amount</div>
                 <div className="font-semibold">{prettyAmount(depositInfo.amount)}</div>
               </div>
               <div className="bg-gray-50 border border-gray-200 rounded p-2">
                 <div className="text-xs text-gray-500">Expiry</div>
                 <div className="font-semibold">{prettyExpiry(depositInfo.expiry)}</div>
               </div>
           </div>
        ) : <p className="text-xs text-gray-500">Loading info...</p>}
      </div>

      <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-3">
        <h3 className="font-semibold text-gray-700">1. Verify Phone</h3>

        {!sessionToken ? (
          <>
            <div>
              <label className="block text-xs text-gray-500">Phone</label>
              <div className="flex space-x-2 mt-1">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345678"
                  className="flex-1 rounded border-gray-300 border p-2 text-sm"
                  disabled={otpSent || status === NetworkState.LOADING}
                />
                {!otpSent ? (
                  <button
                    onClick={handleSendOtp}
                    disabled={status === NetworkState.LOADING || !phone || !isCaptchaVerified}
                    className={`px-3 py-1 rounded text-sm text-white
                        ${(!phone || !isCaptchaVerified) 
                            ? "bg-gray-400 cursor-not-allowed" 
                            : "bg-indigo-600 hover:bg-indigo-700"}`}
                  >
                    Send OTP
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setOtpSent(false);
                      setOtp("");
                      setMessage("");
                      setConfirmResult(null);
                      setIsCaptchaVerified(false);
                      // ✅ [수정됨] grecaptcha 객체로 리셋
                      if(recaptchaWidgetId.current !== null) {
                         grecaptcha.reset(recaptchaWidgetId.current);
                      }
                    }}
                    disabled={status === NetworkState.LOADING}
                    className="bg-gray-600 text-white px-3 py-1 rounded text-sm hover:bg-gray-700 disabled:bg-gray-400"
                  >
                    Change
                  </button>
                )}
              </div>
            </div>

            {!otpSent && (
                <div className="mt-2">
                    <div id="recaptcha-container"></div>
                    {!isCaptchaVerified && phone && (
                        <p className="text-xs text-red-500 mt-1">Please check the box above.</p>
                    )}
                </div>
            )}

            {otpSent && (
              <div>
                <label className="block text-xs text-gray-500">OTP Code</label>
                <div className="flex space-x-2 mt-1">
                  <input
                    type="text"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="123456"
                    className="flex-1 rounded border-gray-300 border p-2 text-sm"
                    disabled={status === NetworkState.LOADING}
                  />
                  <button
                    onClick={handleVerifyOtp}
                    disabled={status === NetworkState.LOADING || otp.length !== 6}
                    className="bg-green-600 text-white px-3 py-1 rounded text-sm hover:bg-green-700 disabled:bg-gray-400"
                  >
                    Verify
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="text-green-700 text-sm font-medium">
            ✓ Phone verified ({phone})
          </div>
        )}
      </div>

      {sessionToken && (
        <div className="bg-white p-4 rounded-lg border border-gray-200 space-y-3">
             <h3 className="font-semibold text-gray-700">2. Claim</h3>
             <button
                onClick={handleClaim}
                disabled={status === NetworkState.LOADING || !signer}
                className={`w-full py-3 px-4 rounded-md text-white font-bold shadow transition
                  ${status === NetworkState.LOADING || !signer
                    ? "bg-gray-400 cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-700"}`}
              >
                {status === NetworkState.LOADING ? "Processing..." : "Execute Claim"}
              </button>
        </div>
      )}

      {message && (
        <div className={`p-3 rounded-md text-sm border ${
            status === NetworkState.ERROR ? "bg-red-50 text-red-700 border-red-200" :
            status === NetworkState.SUCCESS ? "bg-green-50 text-green-700 border-green-200" :
            "bg-blue-50 text-blue-700 border-blue-200"
        }`}>
          {message}
        </div>
      )}
    </div>
  );
};