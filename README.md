# 13 — EIP-3009 Transfer With Authorization

## Assignment kya hai?

Token holder ek transfer par sign kare — recipient, amount, validity window
(kab se kab tak valid hai) aur ek unique nonce ke saath. Dusra wallet wo
signed authorization submit kare aur gas khud de. Confirm karo ke
authorization sirf **ek dafa** chalti hai.

## Kahani simple si hai

Samjho holder ek **signed cheque** likh kar de deta hai: "is banday ko 100
AUTH de do, ye cheque kal tak valid hai, aur is ka number ye hai." Cheque
bank (chain) par koi bhi ja kar jama kara sakta hai — jama karane wala
(relayer) apni jeb se gas deta hai, lekin paisay holder ke account se
recipient ko jate hain. Aur cheque sirf ek dafa cash hota hai: bank cheque ka
number (nonce) register mein likh leta hai, wohi cheque dobara lao to mana
kar deta hai.

Yahi EIP-3009 hai. Signature EIP-712 typed data par hoti hai, jaisay tum ne
assignment 11/12 mein dekha tha — bas yahan signature ke peechay asal token
transfer hota hai.

## Folder mein kya hai?

```
13-eip3009-transfer-with-authorization/
├── foundry.toml
├── src/
│   └── AuthToken.sol          # minimal ERC-20 + EIP-3009
├── script/
│   └── DeployAuthToken.s.sol  # deploy + holder ko 1000 AUTH mint
├── test/
│   └── AuthToken.t.sol        # relayer submit, replay revert, expiry revert
├── eip3009.js                 # ethers.js: sign aur submit
├── package.json               # ethers v6
└── .env.example
```

Contract ke ahem hisse:

- `transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s)`
  — time window check, nonce pehle istemal to nahi hua, `ecrecover` se
  signature holder ki hai ya nahi, phir nonce used mark karke transfer.
- `authorizationState[holder][nonce]` — konsa nonce istemal ho chuka hai.
- `cancelAuthorization(...)` — holder apna cheque wapas le sakta hai.
- EIP-712 domain: name `AuthToken`, version `1`, chainId, contract address.

Foundry side par koi external dependency nahi hai.

## Step 1 — Foundry tests

```bash
forge build
forge test -vv
```

Expected: **4 tests pass** — relayer submit karke balance move, wohi
authorization dobara submit karne par revert, expired authorization revert,
ghalat signer revert.

## Step 2 — Sepolia par token deploy

Root `Solidity-Projects` ki `.env` istemal hogi:

```bash
source ../.env
export DEPLOYER_ADDRESS=0x6c8a72866C18c7B269bBf5CcDb817d34F483666F
forge script script/DeployAuthToken.s.sol --rpc-url "$SEPOLIA_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast
```

Output mein AuthToken ka address aayega, aur tumhare wallet (holder) ko 1000
AUTH mint ho jayenge. Address note kar lo.

## Step 3 — ethers.js setup

```bash
npm install
cp .env.example .env
notepad .env
```

`.env` mein ye bharo (`=` ke baad space nahi):

- `RPC_URL` — Sepolia RPC
- `TOKEN_ADDRESS` — Step 2 wala AuthToken address
- `HOLDER_PRIVATE_KEY` — tumhare holder wallet ki key
- `RELAYER_PRIVATE_KEY` — **dusre** wallet ki key jo submit karke gas dega
  (us wallet mein thora Sepolia ETH hona chahiye)
- `RECIPIENT_ADDRESS` — jise AUTH milne hain
- `AMOUNT` — maslan `100`

**Warning:** private keys sirf tumhari local `.env` mein rakho. Chat mein
kabhi mat bhejo, GitHub par kabhi push mat karo — `.gitignore` mein `.env`,
`node_modules/` aur `authorization.json` pehle se hain.

## Step 4 — Holder sign kare

```bash
node --env-file=.env eip3009.js sign
```

Ye `authorization.json` bana dega jis mein recipient, amount, validity window,
unique nonce aur signature hogi. Is step par koi transaction nahi jati, gas
bhi nahi lagta — sirf signature banti hai.

## Step 5 — Relayer submit kare (gas dusra wallet dega)

```bash
node --env-file=.env eip3009.js submit
```

Expected output: relayer ka address, pehle ke balances, transaction hash, aur
baad ke balances — holder ke 100 AUTH kam, recipient ke 100 AUTH zyada.

## Step 6 — Replay check (sirf ek dafa)

Wohi command dobara chalao:

```bash
node --env-file=.env eip3009.js submit
```

Expected: script pehle hi bata degi ke authorization istemal ho chuki hai, aur
submit revert ho jayega. Yahi assignment ka "works only once" wala saboot hai.

Naya transfer karna ho to Step 4 se dobara sign karo — har dafa naya nonce
banega.

## Checklist

- [x] Holder recipient, amount, validity window aur unique nonce sign karta hai
- [x] Dusra wallet submit karke gas deta hai
- [x] Authorization sirf ek dafa chalti hai (replay revert)
- [x] Expired authorization revert hoti hai
- [ ] Sepolia par deploy + sign + submit (tumhara step, upar commands hain)
