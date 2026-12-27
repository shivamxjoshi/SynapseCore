use serde_json::{json, Value};

use crate::neural_swarm::{NeuralSwarm, Telemetry};

pub fn ingest_live_state(
    swarm: &mut NeuralSwarm,
    source: &str,
) -> Result<usize, serde_json::Error> {
    let value: Value = serde_json::from_str(source)?;
    let mut texts = Vec::new();
    collect_knowledge(&value, false, &mut texts);
    texts.sort();
    texts.dedup();
    let mut ingested = 0;
    for text in texts.into_iter().take(128) {
        if text.chars().count() >= 12 {
            swarm.ingest_idea(&text);
            ingested += 1;
        }
    }
    Ok(ingested)
}

fn collect_knowledge(value: &Value, relevant: bool, output: &mut Vec<String>) {
    match value {
        Value::String(text) if relevant && text.chars().count() >= 12 => output.push(text.clone()),
        Value::Array(values) => {
            for value in values {
                collect_knowledge(value, relevant, output);
            }
        }
        Value::Object(object) => {
            for (key, value) in object {
                let child_is_relevant = relevant
                    || [
                        "claim",
                        "causal",
                        "chain",
                        "verified",
                        "knowledge",
                        "insight",
                    ]
                    .iter()
                    .any(|token| key.to_ascii_lowercase().contains(token));
                collect_knowledge(value, child_is_relevant, output);
            }
        }
        _ => {}
    }
}

pub fn export_json(telemetry: &Telemetry) -> Result<String, serde_json::Error> {
    serde_json::to_string_pretty(&json!({
        "metrics": telemetry,
        "self_tuned_parameters": {
            "neuron_count": telemetry.neuron_count,
            "active_synapses": telemetry.active_synapses,
            "self_improvement_score": telemetry.self_improvement_score
        },
        "new_insights": telemetry.insights
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_claims_and_causal_chains() {
        let mut swarm = NeuralSwarm::new();
        let count = ingest_live_state(
            &mut swarm,
            r#"{"verified_claims":["A verified claim with enough detail."],"causal_chain":{"step":"A causal link with enough detail."},"metadata":{"version":1}}"#,
        )
        .unwrap();
        assert_eq!(count, 2);
        assert_eq!(swarm.neurons.len(), 50);
    }

    #[test]
    fn invalid_json_is_reported() {
        assert!(ingest_live_state(&mut NeuralSwarm::new(), "{").is_err());
    }
}
