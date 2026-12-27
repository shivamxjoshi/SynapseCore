use std::time::Instant;

use synapse_core::neural_swarm::NeuralSwarm;

fn main() {
    let cycles = parse_cycles().unwrap_or(100_000);
    let mut swarm = NeuralSwarm::new();
    let started = Instant::now();
    swarm.step_swarm(cycles);
    let elapsed = started.elapsed();
    let telemetry = swarm.telemetry();

    println!("SynapseCore native benchmark");
    println!("Cycles:                 {cycles}");
    println!(
        "Elapsed:                {:.3} ms",
        elapsed.as_secs_f64() * 1_000.0
    );
    println!("Neurons fired:          {}", telemetry.neurons_fired_total);
    println!("Ops/sec:                {:.0}", telemetry.ops_per_second);
    println!("Active synapses:        {}", telemetry.active_synapses);
    println!(
        "Self-improvement gain:  {:.2}%",
        telemetry.self_improvement_score
    );
    println!("Pruned synapses:        {}", telemetry.pruned_synapses);
}

fn parse_cycles() -> Option<u32> {
    let mut args = std::env::args().skip(1);
    while let Some(argument) = args.next() {
        if argument == "--cycles" {
            return args.next()?.parse().ok();
        }
    }
    None
}
