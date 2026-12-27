use serde::Serialize;

use crate::hypervector::Hypervector;

const INITIAL_NEURONS: usize = 48;
const MAX_NEURONS: usize = 512;
const PRUNE_THRESHOLD: f32 = 0.05;

#[derive(Clone, Debug)]
pub struct Neuron {
    pub state: Hypervector,
    pub weight: f32,
    pub threshold: f32,
    pub firing_count: u64,
    pub label: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct Insight {
    pub text: String,
    pub confidence: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct Telemetry {
    pub neurons_fired_total: u64,
    pub ops_per_second: f64,
    pub active_synapses: u64,
    pub self_improvement_score: f32,
    pub pruned_synapses: u64,
    pub neuron_count: usize,
    pub insights: Vec<Insight>,
}

pub struct NeuralSwarm {
    pub neurons: Vec<Neuron>,
    signal: Hypervector,
    pub neurons_fired_total: u64,
    pub pruned_synapses: u64,
    pub self_improvement_score: f32,
    pub ops_per_second: f64,
    steps_total: u64,
    insights: Vec<Insight>,
}

impl Default for NeuralSwarm {
    fn default() -> Self {
        Self::new()
    }
}

impl NeuralSwarm {
    pub fn new() -> Self {
        let neurons = (0..INITIAL_NEURONS)
            .map(|index| Neuron {
                state: Hypervector::from_seed(0x9e37_79b9_7f4a_7c15_u64 ^ index as u64),
                weight: 0.5,
                threshold: 0.22,
                firing_count: 0,
                label: format!("seed pattern {}", index + 1),
            })
            .collect();
        Self {
            neurons,
            signal: Hypervector::from_text("SynapseCore neural swarm"),
            neurons_fired_total: 0,
            pruned_synapses: 0,
            self_improvement_score: 0.0,
            ops_per_second: 0.0,
            steps_total: 0,
            insights: Vec::new(),
        }
    }

    pub fn ingest_idea(&mut self, idea: &str) {
        let cleaned = idea.trim();
        if cleaned.is_empty() {
            return;
        }
        self.signal = Hypervector::from_text(cleaned);
        if self.neurons.len() < MAX_NEURONS {
            self.neurons.push(Neuron {
                state: self.signal,
                weight: 0.65,
                threshold: 0.22,
                firing_count: 0,
                label: cleaned.chars().take(80).collect(),
            });
        }
    }

    pub fn step_swarm(&mut self, iterations: u32) {
        let started = std::time::Instant::now();
        let count = self.neurons.len();
        if count == 0 || iterations == 0 {
            return;
        }

        for _ in 0..iterations {
            let mut fired_this_round = 0_u64;
            for index in 0..count {
                let neighbor_index = (index + 1) % count;
                let neighbor = self.neurons[neighbor_index].state;
                let signal_similarity = self.neurons[index].state.similarity(&self.signal);
                let neighbor_similarity = self.neurons[index].state.similarity(&neighbor);
                let activation = signal_similarity * 0.7 + neighbor_similarity * 0.3;
                let neuron = &mut self.neurons[index];
                if activation * neuron.weight >= neuron.threshold {
                    neuron.firing_count += 1;
                    fired_this_round += 1;
                    neuron.state = Hypervector::bundle(&[neuron.state, self.signal, neighbor]);
                    neuron.weight = (neuron.weight + 0.000005).min(1.0);
                    neuron.threshold = (neuron.threshold * 0.999_995).max(0.2);
                } else {
                    neuron.weight = (neuron.weight - 0.000_002).max(0.0);
                }
                if neuron.weight < PRUNE_THRESHOLD {
                    neuron.weight = 0.1;
                    neuron.threshold = (neuron.threshold + 0.01).min(0.8);
                    self.pruned_synapses += 1;
                }
            }
            self.neurons_fired_total += fired_this_round;
            self.steps_total += 1;
            if self.steps_total % 512 == 0 {
                self.discover_clusters();
            }
        }

        let elapsed = started.elapsed().as_secs_f64().max(f64::EPSILON);
        self.ops_per_second = f64::from(iterations) * count as f64 / elapsed;
        let total_gain: f32 = self
            .neurons
            .iter()
            .map(|neuron| ((neuron.weight - 0.5) * 200.0).clamp(0.0, 100.0))
            .sum();
        self.self_improvement_score = total_gain / self.neurons.len() as f32;
    }

    fn discover_clusters(&mut self) {
        if self.neurons.len() < 2 {
            return;
        }
        let mut best: Option<(usize, usize, f32)> = None;
        for left in 0..self.neurons.len() {
            for right in (left + 1)..self.neurons.len() {
                let similarity = self.neurons[left]
                    .state
                    .similarity(&self.neurons[right].state);
                if similarity >= 0.72 && best.map_or(true, |(_, _, score)| similarity > score) {
                    best = Some((left, right, similarity));
                }
            }
        }
        if let Some((left, right, confidence)) = best {
            let left_label = &self.neurons[left].label;
            let right_label = &self.neurons[right].label;
            let text = format!(
                "A shared pattern is forming between “{}” and “{}”.",
                left_label, right_label
            );
            if self.insights.last().map(|insight| insight.text.as_str()) != Some(text.as_str()) {
                self.insights.push(Insight { text, confidence });
                if self.insights.len() > 8 {
                    self.insights.remove(0);
                }
            }
        }
    }

    pub fn telemetry(&self) -> Telemetry {
        Telemetry {
            neurons_fired_total: self.neurons_fired_total,
            ops_per_second: self.ops_per_second,
            active_synapses: self
                .neurons
                .iter()
                .filter(|neuron| neuron.weight >= PRUNE_THRESHOLD)
                .count() as u64,
            self_improvement_score: self.self_improvement_score,
            pruned_synapses: self.pruned_synapses,
            neuron_count: self.neurons.len(),
            insights: self.insights.clone(),
        }
    }

    pub fn insights(&self) -> &[Insight] {
        &self.insights
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swarm_steps_and_reports_telemetry() {
        let mut swarm = NeuralSwarm::new();
        swarm.step_swarm(128);
        let telemetry = swarm.telemetry();
        assert!(telemetry.neurons_fired_total > 0);
        assert!(telemetry.ops_per_second > 0.0);
        assert_eq!(telemetry.active_synapses, INITIAL_NEURONS as u64);
        assert!(telemetry.self_improvement_score > 0.0);
    }

    #[test]
    fn ideas_add_neurons_and_empty_ideas_are_ignored() {
        let mut swarm = NeuralSwarm::new();
        let initial_count = swarm.neurons.len();
        swarm.ingest_idea("   ");
        assert_eq!(swarm.neurons.len(), initial_count);
        swarm.ingest_idea("causal systems learn from outcomes");
        assert_eq!(swarm.neurons.len(), initial_count + 1);
    }

    #[test]
    fn repeated_shared_activity_produces_a_plain_language_insight() {
        let mut swarm = NeuralSwarm::new();
        let shared_state = Hypervector::from_text("shared learning pattern");
        for neuron in &mut swarm.neurons {
            neuron.state = shared_state;
        }
        swarm.step_swarm(512);
        assert!(!swarm.insights().is_empty());
        assert!(swarm.insights()[0].text.contains("shared pattern"));
    }
}
