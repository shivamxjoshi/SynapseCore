# SynapseCore

[![CI and GitHub Pages](https://github.com/shivamxjoshi/SynapseCore/actions/workflows/ci_and_pages.yml/badge.svg)](https://github.com/shivamxjoshi/SynapseCore/actions/workflows/ci_and_pages.yml)

SynapseCore is a compact binary neural-swarm engine written in Rust. It runs as a native command-line benchmark or in the browser through WebAssembly, with a JavaScript typed-array fallback.

**Live dashboard:** [shivamxjoshi.github.io/SynapseCore](https://shivamxjoshi.github.io/SynapseCore/)

## Architecture

```mermaid
flowchart LR
    SC["SynapseCore<br/>Rust / WASM"] --> AV["AetherVM"]
    AV --> EM["EpistemeMCP"]
    EM --> S["Superpose"]
    EM --> EO["EpistemeOS"]
    EM --> AT["AutoTune-WebLLM"]
```

The browser optionally reads AetherVM's published `live_state.json`; verified claims and causal-chain text become labeled binary neurons. SynapseCore remains independent of the upstream repositories and works when the feed is unavailable.

## Performance snapshot

On the development runner, the native release build processed **100,000 swarm cycles in 167.0 ms**, at **28.73 million neuron evaluations per second** (48 neurons, 4.8 million evaluations). Results vary by hardware. `Ops/Sec` in the dashboard reports neuron evaluations per second, not individual machine instructions.

Reproduce the benchmark:

```sh
cargo run --release -- --cycles 100000
```

## Engine

- Each concept uses a 1,024-bit vector (`[u64; 16]`).
- `bind` is XOR, `bundle` is per-bit majority vote, and similarity is normalized Hamming similarity using `count_ones`.
- The swarm reinforces active neuron weights, decays inactive connections, prunes weak synapses, and periodically detects high-similarity concept clusters.
- Telemetry reports firing totals, evaluation throughput, active synapses, weight improvement, and synthesized pattern insights.

## Build and test

Native Rust:

```sh
cargo test
cargo run --release -- --cycles 100000
```

WebAssembly package:

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-pack
wasm-pack build --target web --out-dir ../web/pkg --out-name synapse_core --release
```

Serve the `web/` directory over HTTP (ES modules and WebAssembly do not run from `file://`). GitHub Actions tests the native crate, runs the benchmark, builds the browser WASM bundle, and deploys `web/` to GitHub Pages on pushes to `main`.

## License

MIT. See [LICENSE](LICENSE).
