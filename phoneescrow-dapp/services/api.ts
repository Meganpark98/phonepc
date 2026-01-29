import { API_BASE_URL } from "../constants";
import {
  SaltResponse,
  OtpVerifyResponse,
  ClaimAuthResponse,
  ClaimAuthRequest,
} from "../types";

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`API Error: ${response.status} ${text}`);
  }
  return response.json();
}

/**
 * 새 플로우용 타입(이 파일 안에서만 사용)
 * - 서버가 /v1/deposit/intent, /v1/deposit/:commitment 등을 제공한다는 가정이다.
 * - 아직 서버에 안 만들었으면 getDeposit은 호출 안 하면 된다.
 */
export type DepositIntentRequest = {
  phone: string;       // +82...
  token: string;       // 0x...
  amount: string;      // wei string
  expiry: number;      // unix seconds
};

export type DepositIntentResponse = {
  commitment: string;  // 0x...
  phoneHash: string;   // 0x...
  salt: string;        // 0x...
  // 필요하면 서버에서 더 내려줘도 됨
};

export type DepositInfoResponse = {
  token: string;   // 0x...
  amount: string;  // wei string
  expiry: number;  // unix seconds
};

export const api = {
  // (구버전) salt만 받는 엔드포인트가 남아있으면 유지해도 된다.
  // Send 페이지를 intent로 바꾸면 더 이상 안 쓰게 된다.
  getSalt: async (phone: string): Promise<SaltResponse> => {
    const res = await fetch(`${API_BASE_URL}/v1/salt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    return handleResponse<SaltResponse>(res);
  },

  // ✅ (신버전) Sender가 commitment를 서버에서 받는 엔드포인트
  depositIntent: async (data: DepositIntentRequest): Promise<DepositIntentResponse> => {
    const res = await fetch(`${API_BASE_URL}/v1/deposit/intent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return handleResponse<DepositIntentResponse>(res);
  },

  // ✅ (선택) Claim 화면에서 “얼마/어떤 토큰/만료” 표시하고 싶을 때
  getDeposit: async (commitment: string): Promise<DepositInfoResponse> => {
    const res = await fetch(`${API_BASE_URL}/v1/deposit/${commitment}`, {
      method: "GET",
    });
    return handleResponse<DepositInfoResponse>(res);
  },

  sendOtp: async (phone: string): Promise<{ ok: boolean }> => {
    const res = await fetch(`${API_BASE_URL}/v1/otp/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    return handleResponse<{ ok: boolean }>(res);
  },

  verifyOtp: async (phone: string, code: string): Promise<OtpVerifyResponse> => {
    const res = await fetch(`${API_BASE_URL}/v1/otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code }),
    });
    return handleResponse<OtpVerifyResponse>(res);
  },

  /**
   * ✅ Claim auth
   * - 이제 recipient는 token/amount/expiry를 몰라도 된다.
   * - UI에서 { commitment, recipient }만 넣어서 호출하면 된다.
   *
   * 주의: ../types의 ClaimAuthRequest가 아직 예전 필드를 강제한다면
   *       UI에서 타입 에러가 날 수 있다.
   *       그럴 땐 ClaimAuthRequest를 아래처럼 바꾸는 게 정석이다:
   *         type ClaimAuthRequest = { commitment: string; recipient: string };
   *
   * 여기서는 "이 파일만 수정" 조건 때문에 런타임은 문제 없게
   * data를 any로도 받을 수 있게 처리한다.
   */
  claimAuth: async (authToken: string, data: ClaimAuthRequest | any): Promise<ClaimAuthResponse> => {
    const res = await fetch(`${API_BASE_URL}/v1/claim-auth`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(data),
    });
    return handleResponse<ClaimAuthResponse>(res);
  },
};
