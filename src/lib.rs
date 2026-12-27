pub mod bridge;
pub mod hypervector;
pub mod neural_swarm;

use wasm_bindgen::prelude::*;

use neural_swarm::NeuralSwarm;

#[wasm_bindgen]
pub struct WasmNeuralEngine {
    swarm: NeuralSwarm,
}

#[wasm_bindgen]
impl WasmNeuralEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            swarm: NeuralSwarm::new(),
        }
    }

    pub fn step(&mut self, iterations: u32) {
        self.swarm.step_swarm(iterations);
    }

    pub fn feed_idea(&mut self, idea: &str) {
        self.swarm.ingest_idea(idea);
    }

    pub fn ingest_live_state_json(&mut self, json: &str) -> Result<usize, JsValue> {
        bridge::ingest_live_state(&mut self.swarm, json)
            .map_err(|error| JsValue::from_str(&error.to_string()))
    }

    pub fn telemetry_json(&self) -> Result<String, JsValue> {
        serde_json::to_string(&self.swarm.telemetry())
            .map_err(|error| JsValue::from_str(&error.to_string()))
    }

    pub fn export_json(&self) -> Result<String, JsValue> {
        bridge::export_json(&self.swarm.telemetry())
            .map_err(|error| JsValue::from_str(&error.to_string()))
    }
}

impl Default for WasmNeuralEngine {
    fn default() -> Self {
        Self::new()
    }
}
