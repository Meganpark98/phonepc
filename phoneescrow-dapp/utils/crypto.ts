import { ethers } from 'ethers';

/**
 * Computes the commitment hash exactly as the contract expects.
 * keccak256(abi.encode(phoneHash, salt, token, amount, expiry, chainId, escrowAddress))
 */
export const computeCommitment = (
  phoneHash: string,
  salt: string,
  tokenAddress: string,
  amountWei: bigint,
  expiry: number,
  chainId: bigint,
  escrowAddress: string
): string => {
  const abiCoder = ethers.AbiCoder.defaultAbiCoder();
  
  const encoded = abiCoder.encode(
    ['bytes32', 'bytes32', 'address', 'uint256', 'uint64', 'uint256', 'address'],
    [
      phoneHash,
      salt,
      tokenAddress,
      amountWei,
      expiry,
      chainId,
      escrowAddress
    ]
  );
  
  return ethers.keccak256(encoded);
};
