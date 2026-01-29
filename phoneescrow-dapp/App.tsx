import React, { useState, useEffect, useCallback } from "react";
import { HashRouter as Router, Routes, Route } from "react-router-dom";
import { ethers } from "ethers";
import { Layout } from "./components/Layout";
import { Send } from "./pages/Send";
import { Claim } from "./pages/Claim";

declare global {
  interface Window {
    ethereum?: any;
  }
}

const GIWA_CHAIN_ID_DEC = 91342;
const GIWA_CHAIN_ID_HEX = "0x" + GIWA_CHAIN_ID_DEC.toString(16);

// 필요하면 여기 RPC를 문자열로 박아도 된다.
// 지금은 Vite env를 쓰는 걸 추천한다: VITE_GIWA_RPC_URL
const GIWA_RPC_URL = (import.meta as any).env?.VITE_GIWA_RPC_URL;

export default function App() {
  const [signer, setSigner] = useState<ethers.JsonRpcSigner | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<bigint | null>(null);

  const ensureGiwaNetwork = useCallback(async () => {
    const eth = window.ethereum;
    if (!eth) throw new Error("No wallet found");

    const currentChainIdHex = await eth.request({ method: "eth_chainId" });

    if (currentChainIdHex !== GIWA_CHAIN_ID_HEX) {
      try {
        await eth.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: GIWA_CHAIN_ID_HEX }],
        });
      } catch (e: any) {
        // chain not added to wallet
        if (e?.code === 4902) {
          if (!GIWA_RPC_URL) {
            throw new Error("Missing VITE_GIWA_RPC_URL to add GIWA network");
          }
          await eth.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: GIWA_CHAIN_ID_HEX,
                chainName: "GIWA Sepolia",
                nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
                rpcUrls: [GIWA_RPC_URL],
                blockExplorerUrls: ["https://sepolia-explorer.giwa.io"],
              },
            ],
          });
        } else {
          throw e;
        }
      }
    }
  }, []);

  const connectWallet = useCallback(async () => {
    const eth = window.ethereum;
    if (!eth) {
      alert("Please install MetaMask!");
      return;
    }

    try {
      // ✅ 1) 먼저 네트워크를 GIWA로 맞춘다 (여기서 chainChanged가 날 수 있음)
      await ensureGiwaNetwork();

      // ✅ 2) 그 다음에 provider/signer를 만든다
      const provider = new ethers.BrowserProvider(eth);

      // 권한 요청(없으면 팝업 뜸)
      await provider.send("eth_requestAccounts", []);

      // 네트워크 재확인
      const net = await provider.getNetwork();
      if (Number(net.chainId) !== GIWA_CHAIN_ID_DEC) {
        throw new Error(`Wrong network: ${net.chainId} (expected ${GIWA_CHAIN_ID_DEC})`);
      }

      const s = await provider.getSigner();
      const a = await s.getAddress();

      setSigner(s);
      setAddress(a);
      setChainId(net.chainId);
    } catch (error: any) {
      console.error("Connection failed", error);
      alert(error?.message || "Failed to connect wallet.");
    }
  }, [ensureGiwaNetwork]);

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth) return;

    const onChainChanged = (_chainIdHex: string) => {
      // 네트워크 바뀌면 기존 signer/provider는 신뢰 못함 → 상태 리셋 후 재연결 유도
      setSigner(null);
      setAddress(null);
      setChainId(null);
      // 필요하면 자동 재연결:
      // connectWallet();
    };

    const onAccountsChanged = (accounts: string[]) => {
      if (!accounts || accounts.length === 0) {
        setSigner(null);
        setAddress(null);
        setChainId(null);
      } else {
        // 계정 바뀌면 다시 connect해서 signer/address 갱신
        connectWallet();
      }
    };

    eth.on?.("chainChanged", onChainChanged);
    eth.on?.("accountsChanged", onAccountsChanged);

    return () => {
      eth.removeListener?.("chainChanged", onChainChanged);
      eth.removeListener?.("accountsChanged", onAccountsChanged);
    };
  }, [connectWallet]);

  useEffect(() => {
    // ✅ auto-connect: selectedAddress 대신 eth_accounts로 확인
    const eth = window.ethereum;
    if (!eth) return;

    (async () => {
      try {
        const accounts: string[] = await eth.request({ method: "eth_accounts" });
        if (accounts && accounts.length > 0) {
          await connectWallet();
        }
      } catch {
        // 무시
      }
    })();
  }, [connectWallet]);

  return (
    <Router>
      <Layout walletAddress={address} onConnect={connectWallet}>
        <Routes>
          <Route path="/" element={<Send signer={signer} chainId={chainId} />} />
          <Route path="/claim" element={<Claim signer={signer} />} />
        </Routes>
      </Layout>
    </Router>
  );
}
