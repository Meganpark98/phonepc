export const ESCROW_ADDRESS = "0x1DfB7820e2dA2667FD021bF70B6168d21b063a60";
export const API_BASE_URL = "https://phonepc.onrender.com";

export const ERC20_ABI = [
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function allowance(address owner, address spender) external view returns (uint256)",
  "function balanceOf(address account) external view returns (uint256)",
  "function decimals() external view returns (uint8)",
  "function symbol() external view returns (string)"
];

export const ESCROW_ABI = [
  "function depositERC20(bytes32 commitment, address token, uint256 amount, uint64 expiry) external",
  "function claim(bytes32 commitment, address recipient, uint64 issuedAt, bytes calldata signature) external",
  "function nonces(address owner) external view returns (uint256)"
];
