// Assignment 13 — EIP-3009 transfer with authorization (ethers.js v6)
//
// Kahani simple hai: holder ek "signed cheque" banata hai (authorization
// sign karta hai), aur dusra wallet (relayer) wo cheque chain par submit
// karke gas khud deta hai. Cheque sirf ek dafa cash hota hai.
//
// Istemal:
//   1. npm install
//   2. .env banao (.env.example dekho) — keys sirf apni local .env mein,
//      chat ya GitHub par kabhi nahi.
//   3. Holder sign kare:
//        node --env-file=.env eip3009.js sign
//      Ye authorization.json bana dega.
//   4. Relayer (dusra wallet) submit kare:
//        node --env-file=.env eip3009.js submit
//      Dobara submit karoge to revert hoga — authorization sirf ek dafa.

const fs = require("fs");
const { ethers } = require("ethers");

const TOKEN_ABI = [
  "function name() view returns (string)",
  "function balanceOf(address) view returns (uint256)",
  "function authorizationState(address,bytes32) view returns (bool)",
  "function transferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce,uint8 v,bytes32 r,bytes32 s)",
];

const TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
};

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`ERROR: .env mein ${name} nahi hai. .env.example dekho.`);
    process.exit(1);
  }
  return value;
}

async function sign() {
  const rpcUrl = requireEnv("RPC_URL");
  const tokenAddress = requireEnv("TOKEN_ADDRESS");
  const holderKey = requireEnv("HOLDER_PRIVATE_KEY");
  const recipient = requireEnv("RECIPIENT_ADDRESS");
  const amount = process.env.AMOUNT || "100"; // AUTH mein, 18 decimals

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const holder = new ethers.Wallet(holderKey, provider);
  const network = await provider.getNetwork();

  const now = Math.floor(Date.now() / 1000);
  const authorization = {
    from: holder.address,
    to: recipient,
    value: ethers.parseUnits(amount, 18).toString(),
    validAfter: (now - 60).toString(), // 1 minute pehle se valid
    validBefore: (now + 3600).toString(), // 1 ghante tak valid
    nonce: ethers.hexlify(ethers.randomBytes(32)), // unique nonce
  };

  const domain = {
    name: "AuthToken",
    version: "1",
    chainId: Number(network.chainId),
    verifyingContract: tokenAddress,
  };

  const signature = await holder.signTypedData(domain, TYPES, authorization);
  const sig = ethers.Signature.from(signature);

  const saved = {
    tokenAddress,
    chainId: Number(network.chainId),
    ...authorization,
    v: sig.v,
    r: sig.r,
    s: sig.s,
  };
  fs.writeFileSync("authorization.json", JSON.stringify(saved, null, 2));

  console.log("Authorization sign ho gayi aur authorization.json mein save ho gayi:");
  console.log(JSON.stringify(saved, null, 2));
  console.log("\nAb relayer wallet se submit karo:");
  console.log("  node --env-file=.env eip3009.js submit");
}

async function submit() {
  const rpcUrl = requireEnv("RPC_URL");
  const relayerKey = requireEnv("RELAYER_PRIVATE_KEY");

  if (!fs.existsSync("authorization.json")) {
    console.error("ERROR: authorization.json nahi mili. Pehle sign chalao:");
    console.error("  node --env-file=.env eip3009.js sign");
    process.exit(1);
  }
  const auth = JSON.parse(fs.readFileSync("authorization.json", "utf8"));

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const relayer = new ethers.Wallet(relayerKey, provider);
  const token = new ethers.Contract(auth.tokenAddress, TOKEN_ABI, relayer);

  console.log("Relayer (gas dene wala):", relayer.address);
  console.log("Holder:", auth.from);
  console.log("Recipient:", auth.to);
  console.log("Amount:", ethers.formatUnits(auth.value, 18), "AUTH");

  const holderBefore = await token.balanceOf(auth.from);
  const recipientBefore = await token.balanceOf(auth.to);
  console.log("Balance pehle  — holder:", ethers.formatUnits(holderBefore, 18), "AUTH, recipient:", ethers.formatUnits(recipientBefore, 18), "AUTH");

  const used = await token.authorizationState(auth.from, auth.nonce);
  if (used) {
    console.log("Ye authorization pehle hi istemal ho chuki hai — dobara submit revert hoga.");
  }

  try {
    const tx = await token.transferWithAuthorization(
      auth.from,
      auth.to,
      auth.value,
      auth.validAfter,
      auth.validBefore,
      auth.nonce,
      auth.v,
      auth.r,
      auth.s
    );
    console.log("Transaction bheji gayi:", tx.hash);
    await tx.wait();
    console.log("Transaction confirm ho gayi.");
  } catch (error) {
    console.error("Submit fail / revert ho gaya:");
    console.error(error.shortMessage || error.message);
    process.exit(1);
  }

  const holderAfter = await token.balanceOf(auth.from);
  const recipientAfter = await token.balanceOf(auth.to);
  console.log("Balance baad mein — holder:", ethers.formatUnits(holderAfter, 18), "AUTH, recipient:", ethers.formatUnits(recipientAfter, 18), "AUTH");
  console.log("\nDobara submit karke dekho, revert hoga — authorization sirf ek dafa chalti hai.");
}

async function main() {
  const command = process.argv[2];
  if (command === "sign") {
    await sign();
  } else if (command === "submit") {
    await submit();
  } else {
    console.log("Istimal:");
    console.log("  node --env-file=.env eip3009.js sign    # holder sign kare");
    console.log("  node --env-file=.env eip3009.js submit  # relayer submit kare");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
