# Testnet demo run — demo-counter contract

All values copied verbatim from real command output and Horizon API responses.
Nothing here is invented or filled in by hand.

## Run metadata

| Field        | Value                                      |
|--------------|--------------------------------------------|
| Date (UTC)   | 2026-12-23                                 |
| Network      | testnet (Test SDF Network ; September 2015)|
| stellar-cli  | 30.1.0                                     |
| soroban-sdk  | 30.1.0                                     |
| Script       | `scripts/demo.sh`                          |

## Identity

| Field          | Value                                                        |
|----------------|--------------------------------------------------------------|
| Identity alias | `demo-runner` (throwaway; secret key never printed or committed) |
| Admin address  | `GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V` |

## WASM build

Command run inside `contracts/demo-counter/`:

```
stellar contract build
```

Output:

```
ℹ  CARGO_BUILD_RUSTFLAGS=--remap-path-prefix=/home/codespace/.cargo/registry/src= SOROBAN_SDK_BUILD_SYSTEM_SUPPORTS_SPEC_SHAKING_V2=1 STELLAR_CLI_VERSION=30.1.0 cargo rustc --manifest-path=Cargo.toml --crate-type=cdylib --target=wasm32v1-none --release
    Finished `release` profile [optimized] target(s) in 0.09s
ℹ  Build Summary:
    Wasm File: target/wasm32v1-none/release/demo_counter.wasm (3695 bytes optimized (original size was 4243 bytes))
    Wasm Hash: 2c0efe07f97d1315ea1d6ba22e5e4abc015721d189df5050a95dfb8ef0a8c925
    Wasm Size: 3695 bytes optimized (original size was 4243 bytes)
    Exported Functions: 5 found
      • __constructor
      • admin
      • increment
      • reset
      • value
✅ Build Complete
```

## Friendbot funding

```
curl -fsSL "https://friendbot.stellar.org/?addr=GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V"
```

| Field      | Value                                                                |
|------------|----------------------------------------------------------------------|
| Tx hash    | `477671648c84ae753476db6c9b11b982ce7e0e7026ccf03186a51b9dd685dd6a`  |
| Ledger     | 6398803                                                              |
| Created at | 2026-12-23T09:21:13Z                                                 |

## Deploy

```
stellar contract deploy \
    --wasm contracts/demo-counter/target/wasm32v1-none/release/demo_counter.wasm \
    --source-account demo-runner \
    --network testnet \
    -- \
    --admin GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V \
    --value 0
```

Output (abbreviated):

```
ℹ  Uploading contract WASM…
ℹ  Skipping install because wasm already installed
ℹ  Deploying contract using wasm hash 2c0efe07f97d1315ea1d6ba22e5e4abc015721d189df5050a95dfb8ef0a8c925
ℹ  Simulating transaction…
ℹ  Signing transaction: 6498412f00fa0725126f0c5f9c00c73758bf6321e9ba59cebe9a9973c3b7bea9
🌎 Sending transaction…
✅ Transaction submitted successfully!
🔗 https://stellar.expert/explorer/testnet/tx/6498412f00fa0725126f0c5f9c00c73758bf6321e9ba59cebe9a9973c3b7bea9
🔗 https://lab.stellar.org/r/testnet/contract/CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2
✅ Deployed!
CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2
```

| Field       | Value                                                                |
|-------------|----------------------------------------------------------------------|
| Contract ID | `CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2`         |
| Tx hash     | `6498412f00fa0725126f0c5f9c00c73758bf6321e9ba59cebe9a9973c3b7bea9`  |
| Ledger      | 6398804                                                              |
| Created at  | 2026-12-23T09:21:18Z                                                 |
| Wasm hash   | `2c0efe07f97d1315ea1d6ba22e5e4abc015721d189df5050a95dfb8ef0a8c925`  |

## increment(caller, by=5) → expect 5

```
stellar contract invoke \
    --id CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 \
    --source-account demo-runner \
    --network testnet \
    -- increment \
    --caller GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V \
    --by 5
```

Output (abbreviated):

```
ℹ  Signing transaction: a9f74f18516c17ad8d9830879da958b8feb40f3845df9a063980a5d7346a20bd
🌎 Sending transaction…
✅ Transaction submitted successfully!
🔗 https://stellar.expert/explorer/testnet/tx/a9f74f18516c17ad8d9830879da958b8feb40f3845df9a063980a5d7346a20bd
📅 CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 - Success - Event: Increment (increment), value: 5
5
```

| Field      | Value                                                                |
|------------|----------------------------------------------------------------------|
| Return     | `5` ✅                                                               |
| Tx hash    | `a9f74f18516c17ad8d9830879da958b8feb40f3845df9a063980a5d7346a20bd`  |
| Ledger     | 6398805                                                              |
| Created at | 2026-12-23T09:21:23Z                                                 |

## increment(caller, by=3) → expect 8

```
stellar contract invoke \
    --id CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 \
    --source-account demo-runner \
    --network testnet \
    -- increment \
    --caller GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V \
    --by 3
```

Output (abbreviated):

```
ℹ  Signing transaction: 030c9af6c47d13ca848d2e05bc794ccf006aa13ac7f1aba3f260b64d24b59732
🌎 Sending transaction…
✅ Transaction submitted successfully!
🔗 https://stellar.expert/explorer/testnet/tx/030c9af6c47d13ca848d2e05bc794ccf006aa13ac7f1aba3f260b64d24b59732
📅 CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 - Success - Event: Increment (increment), value: 8
8
```

| Field      | Value                                                                |
|------------|----------------------------------------------------------------------|
| Return     | `8` ✅                                                               |
| Tx hash    | `030c9af6c47d13ca848d2e05bc794ccf006aa13ac7f1aba3f260b64d24b59732`  |
| Ledger     | 6398806                                                              |
| Created at | 2026-12-23T09:21:28Z                                                 |

## reset(value=2) → expect 2

```
stellar contract invoke \
    --id CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 \
    --source-account demo-runner \
    --network testnet \
    -- reset \
    --value 2
```

Output (abbreviated):

```
ℹ  Signing transaction: 286f19cb247539dbe3216ae36454973dee86f72f19661ed2cf89f5101e93bf94
🌎 Sending transaction…
✅ Transaction submitted successfully!
🔗 https://stellar.expert/explorer/testnet/tx/286f19cb247539dbe3216ae36454973dee86f72f19661ed2cf89f5101e93bf94
📅 CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 - Success - Event: Reset (reset), value: 2
2
```

| Field      | Value                                                                |
|------------|----------------------------------------------------------------------|
| Return     | `2` ✅                                                               |
| Tx hash    | `286f19cb247539dbe3216ae36454973dee86f72f19661ed2cf89f5101e93bf94`  |
| Ledger     | 6398807                                                              |
| Created at | 2026-12-23T09:21:33Z                                                 |

## value() → expect 2

```
stellar contract invoke \
    --id CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2 \
    --source-account demo-runner \
    --network testnet \
    -- value
```

Output:

```
ℹ  Simulation identified as read-only. Send by rerunning with `--send=yes`.
2
```

| Field  | Value  |
|--------|--------|
| Return | `2` ✅ |

## Final script output

```
[demo] All checks passed.
[demo] Contract ID : CCITKXSJXGPYBVP7D5DXRWXAR3DYAEDABLKQXQVMRJSC7AISO4DDRBT2
[demo] Network     : testnet
[demo] Admin       : GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V
```

---

## Re-run 1 — 2026-12-23 (already-funded account, fixed Friendbot handling)

Demonstrates the `scripts/demo.sh` fix: account `GC2XB7…` was already funded
from the original run; the script now logs `account already funded, continuing`
instead of stopping on the HTTP 400 from Friendbot.

| Step | Tx hash | Ledger | Time (UTC) |
|------|---------|--------|------------|
| Deploy | `c56714d237e6ef47becd222b033e4f89543ee5990d217b0d5107fa3a5a0d5a72` | 6398876 | 2026-12-23T09:27:18Z |
| increment(5)=5 | `47ad28f7ca5d827bc1992a59c8c88e0fb27aa604fe25461502f298dd20d1160f` | 6398877 | 2026-12-23T09:27:23Z |
| increment(3)=8 | `4dc2c4245d11fa3e1574c408e625651af7a435703066a932d1c8c083f59aa361` | 6398878 | 2026-12-23T09:27:28Z |
| reset(2)=2 | `d98c882ef3a229ebe2f04c168079e441c10385d28b5ece7cc93bad15779bb3a1` | 6398879 | 2026-12-23T09:27:33Z |

Contract ID: `CCOPPMYOWH6TNP4F2HZJGFGLCRBQY23AFQMOABBTG2CH7SRGKYFCIF4O`

Friendbot step output:
```
[demo] Funding via Friendbot…
[demo]   account already funded, continuing
```

Final output:
```
[demo] All checks passed.
[demo] Contract ID : CCOPPMYOWH6TNP4F2HZJGFGLCRBQY23AFQMOABBTG2CH7SRGKYFCIF4O
[demo] Network     : testnet
[demo] Admin       : GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V
```

## Re-run 2 — 2026-12-23 (second consecutive run, account still funded)

| Step | Tx hash | Ledger | Time (UTC) |
|------|---------|--------|------------|
| Deploy | `dc62b3bca9726bba7ac3d4fc4b9390969259903fd188b124f9c12ce0c2cfc059` | 6398881 | 2026-12-23T09:27:43Z |
| increment(5)=5 | `3272d536750c6984df8d7b38b7c283901cb64ead9faa60b363b450ce5d66259a` | 6398882 | 2026-12-23T09:27:48Z |
| increment(3)=8 | `ee4d44ddf45bc03f905581c1cf63fce6c633d9d87b79f51929caa4d1d8f21c26` | 6398883 | 2026-12-23T09:27:53Z |
| reset(2)=2 | `e69d09850a55d51f43aec1dcf770e17904ab9c668d13c604bc6d37b708729043` | 6398884 | 2026-12-23T09:27:58Z |

Contract ID: `CB76JSEFVWKX3S4JAXRSRULNQJUF4WKDEPRHKQY5JSTDOAYPVVCQYDKB`

Final output:
```
[demo] All checks passed.
[demo] Contract ID : CB76JSEFVWKX3S4JAXRSRULNQJUF4WKDEPRHKQY5JSTDOAYPVVCQYDKB
[demo] Network     : testnet
[demo] Admin       : GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V
```

---

## Run 2026-12-23 — cursor fix proof

Deployed to prove that `fetchContractEventsLogic` with the corrected cursor
logic (read `result.cursor`, not event cursor) finds all 3 events that the
old code missed.

| Field | Value |
|-------|-------|
| Contract ID | `CCH3W2WUSEKFE2VPMJ6B7MG5YBUN36VBSCPKVDCAYELNAXZMSO66RMEN` |
| Admin | `GC2XB7CGZQVKXZU2I3UWEJSHBBQ7JBSNV5NMUOXPNEPB2XELREFXDG2V` |

| Step | Tx hash | Ledger | Time (UTC) |
|------|---------|--------|------------|
| Deploy | `ac56df5fc7ef70d27d1186da7e0ddd7aca3bb90dfc5408c4386f26a84f3fe3fa` | 6399046 | 2026-12-23T09:41:28Z |
| increment(5)=5 | `5d1901cb73525cdf88644ede56c583944cc03b9447e2c64199f7be647a79d3b6` | 6399047 | 2026-12-23T09:41:33Z |
| increment(3)=8 | `0eecf4ae000ed13b6cd5fa52a6aaf3e467c49d73d933236e6d98ca1bd8a117c9` | 6399048 | 2026-12-23T09:41:38Z |
| reset(2)=2 | `17fff6eb5d6a61b261ebc852cc76aba4af08d90d7468d0030946d2b980673835` | 6399049 | 2026-12-23T09:41:43Z |

`fetchContractEventsLogic` output (called with real `sorobanRpc`, `startLedgerUsed: 6381770`):

```
Number of events returned: 3
  {"ledger":6399049,"type":"contract","id":"0027483706180583424-0000000000"}
  {"ledger":6399048,"type":"contract","id":"0027483701885612032-0000000000"}
  {"ledger":6399047,"type":"contract","id":"0027483697590620160-0000000000"}
```

Events are returned newest-first. The three events (two increments, one reset)
were all in the second scan page — ledger 6399047 is 7277 ledgers above the
boundary of the first 10 000-ledger page (which ended at ledger 6391769).
PR 37's code returned 0 events for this contract; the fixed code returns 3.
