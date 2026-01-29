export interface SaltResponse {
  phoneHash: string;
  salt: string;
}

export interface OtpVerifyResponse {
  sessionToken: string;
  expiresAt: number;
}

export interface ClaimAuthResponse {
  chainId: number;
  issuedAt: number;
  nonce: number;
  signature: string;
  serverSigner: string;
}

export interface ClaimAuthRequest {
  commitment: string;
  recipient: string;
  token: string;
  amount: string; // string for BigInt
  expiry: number;
}

export enum NetworkState {
  IDLE,
  LOADING,
  SUCCESS,
  ERROR
}
