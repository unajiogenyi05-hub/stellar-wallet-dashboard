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
