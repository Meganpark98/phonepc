require("dotenv").config();

const express = require("express");
const crypto = require("crypto");
const { ethers } = require("ethers");
const admin = require("firebase-admin"); // Firebase Admin 추가

// --------------------
// 1. Firebase Admin 초기화
// --------------------
// 루트 폴더에 'serviceAccountKey.json' 파일을 두어야 합니다.
const serviceAccount = require("../serviceAccountKey.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// --------------------
// Env Check
// --------------------
const PORT = Number(process.env.PORT || 8787);
const RPC_URL = process.env.RPC_URL;
const ESCROW_ADDRESS = process.env.ESCROW_ADDRESS;
const SERVER_SIGNER_PK = process.env.SERVER_SIGNER_PK;

const ALLOWED_ORIGINS = new Set([
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "https://phonepc.vercel.app"
]);

if (!RPC_URL || !ESCROW_ADDRESS || !SERVER_SIGNER_PK) {
  throw new Error("Missing env vars: RPC_URL / ESCROW_ADDRESS / SERVER_SIGNER_PK");
}

const app = express();

// CORS + Preflight
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json());

// --------------------
// In-memory stores
// --------------------
// otpStore, sessionStore는 이제 필요 없습니다 (Firebase가 관리)

// commitment -> deposit data
// NOTE: 서버 재시작하면 날아간다(MVP). 실제 서비스에선 DB 사용 필수.
const depositStore = new Map();

// --------------------
// Utils
// --------------------
function normalizePhoneE164(phone) {
  // Firebase는 +8210... 형태를 사용하므로 공백/대시만 제거
  return String(phone || "").trim().replace(/[\s-]/g, "");
}

function phoneHashOf(phoneE164) {
  return ethers.keccak256(ethers.toUtf8Bytes(phoneE164));
}

function randomHex32() {
  return "0x" + crypto.randomBytes(32).toString("hex");
}

function isAddr(a) {
  return ethers.isAddress(a);
}

function computeCommitment({ phoneHash, saltHex, token, amount, expiry, chainId, escrowAddress }) {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "bytes32", "address", "uint256", "uint64", "uint256", "address"],
      [phoneHash, saltHex, token, amount, expiry, chainId, escrowAddress]
    )
  );
}

// --------------------
// ethers Setup
// --------------------
const provider = new ethers.JsonRpcProvider(RPC_URL);
const serverWallet = new ethers.Wallet(SERVER_SIGNER_PK, provider);
const ESCROW_ABI = ["function nonces(address) view returns (uint256)"];
const escrow = new ethers.Contract(ESCROW_ADDRESS, ESCROW_ABI, provider);

async function getChainId() {
  const net = await provider.getNetwork();
  return Number(net.chainId);
}

// --------------------
// Routes
// --------------------

app.get("/health", (_req, res) => {
  res.json({ ok: true, serverSigner: serverWallet.address, escrow: ESCROW_ADDRESS });
});

/**
 * Sender calls this to register intent.
 * POST /v1/deposit/intent
 */
app.post("/v1/deposit/intent", async (req, res) => {
  try {
    const phone = normalizePhoneE164(req.body?.phone);
    const token = String(req.body?.token || "");
    const amount = String(req.body?.amount || "");
    const expiry = Number(req.body?.expiry || 0);

    if (!phone.startsWith("+")) throw new Error("phone must be E.164 like +8210...");
    if (!isAddr(token)) throw new Error("bad token");
    if (!/^\d+$/.test(amount)) throw new Error("bad amount");
    if (!Number.isFinite(expiry) || expiry <= 0) throw new Error("bad expiry");

    const chainId = await getChainId();

    const phoneHash = phoneHashOf(phone);
    const saltHex = randomHex32();

    const commitment = computeCommitment({
      phoneHash,
      saltHex,
      token,
      amount,
      expiry,
      chainId,
      escrowAddress: ESCROW_ADDRESS,
    });

    depositStore.set(commitment.toLowerCase(), {
      commitment,
      phoneHash,
      saltHex,
      token,
      amount,
      expiry,
      chainId,
      createdAt: Date.now(),
    });

    res.json({
      commitment,
      phoneHash,
      salt: saltHex,
      token,
      amount,
      expiry,
      chainId,
      escrow: ESCROW_ADDRESS,
    });
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message || "bad request" });
  }
});

/**
 * Retrieve deposit info
 */
app.get("/v1/deposit/:commitment", (req, res) => {
  const c = String(req.params.commitment || "").toLowerCase();
  const d = depositStore.get(c);
  if (!d) return res.status(404).json({ error: "not found" });

  res.json({
    commitment: d.commitment,
    token: d.token,
    amount: d.amount,
    expiry: d.expiry,
    chainId: d.chainId,
    escrow: ESCROW_ADDRESS,
  });
});

// ---------------------------------------------------------
// [REMOVED] /v1/otp/send  (Handled by Firebase Client SDK)
// [REMOVED] /v1/otp/verify (Handled by Firebase Client SDK)
// ---------------------------------------------------------

/**
 * NEW: Verify Firebase ID Token -> Sign Claim
 * POST /v1/claim-auth
 * Headers: Authorization: Bearer <FIREBASE_ID_TOKEN>
 * Body: { commitment, recipient }
 */
app.post("/v1/claim-auth", async (req, res) => {
  try {
    // 1. 헤더에서 토큰 추출
    const authHeader = req.header("authorization") || "";
    const idToken = authHeader.replace(/^Bearer\s+/, "");
    
    if (!idToken) throw new Error("Unauthorized: missing token");

    // 2. Firebase Admin SDK로 토큰 검증
    let decodedToken;
    try {
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (err) {
      console.error("Firebase Token Error:", err);
      throw new Error("Unauthorized: invalid firebase token");
    }

    // 3. 토큰에서 전화번호 추출 (E.164 포맷)
    const phone = decodedToken.phone_number; 
    if (!phone) throw new Error("Unauthorized: token has no phone number");

    // 4. 요청 데이터 검증
    const commitment = String(req.body?.commitment || "");
    const recipient = String(req.body?.recipient || "");

    if (!ethers.isHexString(commitment, 32)) throw new Error("bad commitment");
    if (!isAddr(recipient)) throw new Error("bad recipient");

    const dep = depositStore.get(commitment.toLowerCase());
    if (!dep) throw new Error("unknown commitment");

    // 5. 검증된 전화번호 해시와 Deposit의 전화번호 해시 비교
    const verifiedPhoneHash = phoneHashOf(phone);
    
    // 로깅 (디버깅용)
    // console.log("Verified Phone:", phone);
    // console.log("Verified Hash:", verifiedPhoneHash);
    // console.log("Deposit Hash :", dep.phoneHash);

    if (dep.phoneHash.toLowerCase() !== verifiedPhoneHash.toLowerCase()) {
      throw new Error("Phone mismatch! Verify the correct number.");
    }

    // 6. 체인 ID 체크
    const chainId = await getChainId();
    if (Number(dep.chainId) !== Number(chainId)) {
      throw new Error(`chain mismatch: dep=${dep.chainId} rpc=${chainId}`);
    }

    // 7. 서명 생성 (EIP-712)
    const nonce = await escrow.nonces(recipient);
    const issuedAt = Math.floor(Date.now() / 1000);

    const domain = {
      name: "PhoneEscrow",
      version: "1",
      chainId,
      verifyingContract: ESCROW_ADDRESS,
    };

    const types = {
      Claim: [
        { name: "commitment", type: "bytes32" },
        { name: "recipient", type: "address" },
        { name: "nonce", type: "uint256" },
        { name: "issuedAt", type: "uint64" },
      ],
    };

    const value = {
      commitment,
      recipient,
      nonce: nonce.toString(),
      issuedAt,
    };

    const signature = await serverWallet.signTypedData(domain, types, value);

    res.json({
      serverSigner: serverWallet.address,
      chainId,
      issuedAt,
      nonce: nonce.toString(),
      signature,
      deposit: {
        token: dep.token,
        amount: dep.amount,
        expiry: dep.expiry,
      },
    });

  } catch (e) {
    const msg = e.message || "bad request";
    const code = String(msg).startsWith("Unauthorized") ? 401 : 400;
    res.status(code).json({ error: msg });
  }
});

app.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
  console.log(`serverSigner=${serverWallet.address}`);
  console.log(`escrow=${ESCROW_ADDRESS}`);
});