import React, { useState } from "react";
import { ethers } from "ethers";
import { api } from "../services/api";
import { ESCROW_ADDRESS, ESCROW_ABI } from "../constants";
import { NetworkState } from "../types";

// ✅ 토큰 심볼을 가져오기 위해 ABI에 symbol 함수 추가
const ERC20_WITH_SYMBOL_ABI = [
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function symbol() view returns (string)" 
];

interface SendProps {
  signer: ethers.JsonRpcSigner | null;
  chainId: bigint | null;
}

export const Send: React.FC<SendProps> = ({ signer, chainId }) => {
  const [phone, setPhone] = useState("");
  const [tokenAddress, setTokenAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [expiryDays, setExpiryDays] = useState("1");
  
  const [status, setStatus] = useState<NetworkState>(NetworkState.IDLE);
  const [logs, setLogs] = useState<string[]>([]);
  
  // 결과 데이터 저장용
  const [resultData, setResultData] = useState<{
    link: string;
    sender: string;
    symbol: string;
    amount: string;
    phone: string;
  } | null>(null);

  const addLog = (msg: string) => setLogs((prev) => [...prev, msg]);

  const handleSend = async () => {
    if (!signer || !chainId) {
      addLog("Error: Wallet not connected");
      return;
    }

    try {
      setStatus(NetworkState.LOADING);
      setLogs([]);
      setResultData(null);

      // 입력값 검증
      let formattedPhone = phone.trim();
      // 편의상 010 -> +8210 변환
      if (formattedPhone.startsWith("010")) {
        formattedPhone = formattedPhone.replace("010", "+8210");
      }
      if (!formattedPhone.startsWith("+")) throw new Error("Phone must be E.164 like +8210...");
      if (!ethers.isAddress(tokenAddress)) throw new Error("Invalid token address");

      const amountWei = ethers.parseUnits(amount, 18); 
      const expiryTimestamp = Math.floor(Date.now() / 1000) + parseInt(expiryDays) * 86400;
      const senderAddress = await signer.getAddress();

      // 0) 토큰 심볼 가져오기 (메시지용)
      addLog("Step 0/5: Fetching token symbol...");
      const tokenContract = new ethers.Contract(tokenAddress, ERC20_WITH_SYMBOL_ABI, signer);
      let symbol = "Token";
      try {
        symbol = await tokenContract.symbol();
      } catch (e) {
        addLog("Warning: Could not fetch symbol, using default.");
      }

      // 1) 서버에 intent 생성
      addLog(`Step 1/5: Creating deposit intent for ${formattedPhone}...`);
      const intent = await api.depositIntent({
        phone: formattedPhone,
        token: tokenAddress,
        amount: amountWei.toString(),
        expiry: expiryTimestamp,
      });

      const commitment = intent.commitment as string;
      addLog(`Intent created. Commitment: ${commitment.slice(0, 10)}...`);

      // 2) Approve
      addLog(`Step 2/5: Approving ${symbol}...`);
      const approveTx = await tokenContract.approve(ESCROW_ADDRESS, amountWei);
      await approveTx.wait();
      addLog("Approval confirmed.");

      // 3) Deposit
      addLog("Step 3/5: Depositing to escrow...");
      const escrowContract = new ethers.Contract(ESCROW_ADDRESS, ESCROW_ABI, signer);
      const depositTx = await escrowContract.depositERC20(
        commitment,
        tokenAddress,
        amountWei,
        expiryTimestamp
      );
      await depositTx.wait();
      addLog("Deposit confirmed!");

      // 4) Link 생성
      addLog("Step 4/5: Generating claim link...");
      // 실제 배포 주소나 로컬 주소에 맞춰 링크 생성
      const link = `${window.location.origin}/#/claim?c=${commitment}`;
      
      // 결과 데이터 세팅 (화면에 뿌리기 위함)
      setResultData({
        link,
        sender: senderAddress,
        symbol,
        amount,
        phone: formattedPhone
      });

      addLog("Step 5/5: Done.");
      setStatus(NetworkState.SUCCESS);

    } catch (err: any) {
      console.error(err);
      addLog(`Error: ${err?.message || "Unknown error"}`);
      setStatus(NetworkState.ERROR);
    }
  };

  // ✅ 문자 메시지 내용 생성 함수
  const generateSmsUrl = () => {
    if (!resultData) return "#";
    
    const shortSender = `${resultData.sender.slice(0, 6)}...${resultData.sender.slice(-4)}`;
    
    // 줄바꿈은 %0a 로 인코딩됩니다.
    const message = `[PayLink 알림]
${shortSender}님으로부터 ${resultData.amount} ${resultData.symbol}가 도착하였습니다.

🔻 아래 링크를 눌러 수령하세요
${resultData.link}`;

    // 아이폰(iOS)와 안드로이드는 구분자가 다를 수 있어 호환성 처리 (?body= 또는 &body=)
    // 최신 표준은 body
    return `sms:${resultData.phone}?body=${encodeURIComponent(message)}`;
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold mb-4">Send Tokens</h2>

      {/* 입력 폼 (성공 시에는 숨기고 싶으면 조건부 렌더링 가능, 지금은 유지) */}
      <div className={status === NetworkState.SUCCESS ? "opacity-50 pointer-events-none" : ""}>
        <div className="mb-2">
          <label className="block text-sm font-medium text-gray-700">Phone Number (010...)</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01012345678"
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2"
          />
        </div>

        <div className="mb-2">
          <label className="block text-sm font-medium text-gray-700">Token Address</label>
          <input
            type="text"
            value={tokenAddress}
            onChange={(e) => setTokenAddress(e.target.value)}
            placeholder="0x..."
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2"
          />
        </div>

        <div className="mb-2">
          <label className="block text-sm font-medium text-gray-700">Amount</label>
          <input
            type="text"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="10.0"
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700">Expiry</label>
          <select
            value={expiryDays}
            onChange={(e) => setExpiryDays(e.target.value)}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm border p-2"
          >
            <option value="1">1 Day</option>
            <option value="7">7 Days</option>
            <option value="30">30 Days</option>
          </select>
        </div>

        <button
            onClick={handleSend}
            disabled={status === NetworkState.LOADING || !signer}
            className={`w-full py-2 px-4 rounded-md text-white font-bold
              ${status === NetworkState.LOADING ? "bg-indigo-400" : "bg-indigo-600 hover:bg-indigo-700"}`}
        >
            {status === NetworkState.LOADING ? "Processing..." : "Deposit & Create Link"}
        </button>
      </div>

      {status === NetworkState.ERROR && (
        <div className="bg-red-50 text-red-700 p-3 rounded-md text-sm">Check logs for errors.</div>
      )}

      {/* ✅ 성공 시 나타나는 결과 및 문자 발송 버튼 */}
      {status === NetworkState.SUCCESS && resultData && (
        <div className="mt-6 bg-green-50 border border-green-200 p-5 rounded-md text-center animate-pulse-once">
          <div className="text-4xl mb-2">🎉</div>
          <h3 className="text-lg font-bold text-green-800 mb-2">Deposit Successful!</h3>
          <p className="text-sm text-green-700 mb-4">
            Now, send the claim link to the recipient.
          </p>

          {/* 문자 보내기 버튼 */}
          <a
            href={generateSmsUrl()}
            className="inline-flex items-center justify-center w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-lg shadow-md transition transform hover:scale-105 no-underline"
          >
            📩 Send SMS Message
          </a>

          <div className="mt-4 text-left">
            <p className="text-xs text-gray-500 mb-1">Or copy link manually:</p>
            <div className="break-all bg-white p-2 rounded border border-green-100 text-xs text-gray-800 select-all cursor-pointer"
                 onClick={() => navigator.clipboard.writeText(resultData.link)}>
              {resultData.link}
            </div>
          </div>
        </div>
      )}

      {/* 로그창 */}
      {logs.length > 0 && (
        <div className="bg-gray-100 p-3 rounded-md text-xs font-mono text-gray-600 space-y-1 max-h-40 overflow-y-auto">
          {logs.map((log, i) => (
            <div key={i}>{log}</div>
          ))}
        </div>
      )}
    </div>
  );
};