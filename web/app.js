const byId = (id) => document.getElementById(id);
const statusText = byId("engine-status");
const statusBadge = byId("status-badge");
const statusDot = byId("status-dot");
const sourceStatus = byId("source-status");
const ideaStatus = byId("idea-status");
const metricsNodes = {
  fired: byId("fired"),
  ops: byId("ops"),
  synapses: byId("synapses"),
  gain: byId("gain"),
};
const canvas = byId("network");
const context = canvas?.getContext("2d");
const insightBox = byId("insights");
const boostButton = byId("boost");
const ideaForm = byId("idea-form");
const ideaInput = byId("idea");
const ideaButton = byId("idea-submit");
let engine;
let engineKind = "fallback";
let displayedInsights = "";
let conceptNames = [];
let recentDiscoveries = [];
let ideaStatusTimer;
let ideaSubmitting = false;

class TypedArraySwarm {
  constructor() {
    this.signal = hashVector("SynapseCore neural swarm");
    this.nodes = Array.from({ length: 48 }, (_, index) => ({
      bits: hashVector(`seed pattern ${index}`),
      label: `seed pattern ${index + 1}`,
      weight: 0.5,
      threshold: 0.22,
    }));
    this.fired = 0;
    this.ops = 0;
    this.gain = 0;
    this.pruned = 0;
    this.insights = [];
    this.steps = 0;
  }
  feed(idea) {
    const label = idea.trim();
    if (!label) return;
    this.signal = hashVector(label);
    this.nodes.push({ bits: this.signal.slice(), label: label.slice(0, 80), weight: 0.65, threshold: 0.22 });
  }
  feed_idea(idea) {
    this.feed(idea);
  }
  step(iterations) {
    const started = performance.now();
    for (let cycle = 0; cycle < iterations; cycle += 1) {
      for (let index = 0; index < this.nodes.length; index += 1) {
        const node = this.nodes[index];
        const neighbor = this.nodes[(index + 1) % this.nodes.length];
        const activation = 0.7 * similarity(node.bits, this.signal) + 0.3 * similarity(node.bits, neighbor.bits);
        if (activation * node.weight >= node.threshold) {
          this.fired += 1;
          node.bits = majority3(node.bits, this.signal, neighbor.bits);
          node.weight = Math.min(1, node.weight + 0.000005);
          node.threshold = Math.max(0.2, node.threshold * 0.999995);
        } else {
          node.weight = Math.max(0, node.weight - 0.000002);
        }
        if (node.weight < 0.05) {
          node.weight = 0.1;
          node.threshold = Math.min(0.8, node.threshold + 0.01);
          this.pruned += 1;
        }
      }
      this.steps += 1;
      if (this.steps % 512 === 0) this.discover();
    }
    this.ops = iterations * this.nodes.length / Math.max(0.000001, (performance.now() - started) / 1000);
    this.gain = this.nodes.reduce((total, node) => total + Math.max(0, Math.min(100, (node.weight - 0.5) * 200)), 0) / this.nodes.length;
  }
  discover() {
    let best;
    for (let left = 0; left < this.nodes.length; left += 1) {
      for (let right = left + 1; right < this.nodes.length; right += 1) {
        const score = similarity(this.nodes[left].bits, this.nodes[right].bits);
        if (score >= 0.72 && (!best || score > best.score)) best = { left, right, score };
      }
    }
    if (!best) return;
    const text = `A shared pattern is forming between “${this.nodes[best.left].label}” and “${this.nodes[best.right].label}”.`;
    if (this.insights[this.insights.length - 1]?.text !== text) {
      this.insights.push({ text, confidence: best.score });
      this.insights = this.insights.slice(-8);
    }
  }
  telemetry_json() {
    return JSON.stringify({
      neurons_fired_total: this.fired,
      ops_per_second: this.ops,
      active_synapses: this.nodes.filter((node) => node.weight >= 0.05).length,
      self_improvement_score: this.gain,
      pruned_synapses: this.pruned,
      neuron_count: this.nodes.length,
      insights: this.insights,
    });
  }
}

function hashVector(text) {
  const vector = new Uint32Array(32);
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
    const bit = hash % 1024;
    vector[bit >>> 5] |= 1 << (bit & 31);
  }
  for (let index = 0; index < vector.length; index += 1) {
    if (vector[index] === 0) vector[index] = 1 << ((hash + index + 1) & 31);
  }
  return vector;
}
function popcount(value) {
  let bits = value >>> 0;
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
function similarity(left, right) {
  let distance = 0;
  for (let index = 0; index < 32; index += 1) distance += popcount(left[index] ^ right[index]);
  return 1 - distance / 1024;
}
function majority3(a, b, c) {
  const result = new Uint32Array(32);
  for (let index = 0; index < 32; index += 1) result[index] = (a[index] & b[index]) | (a[index] & c[index]) | (b[index] & c[index]);
  return result;
}

async function loadEngine() {
  engine = new TypedArraySwarm();
  engineKind = "fallback";
  try {
    const wasm = await import("./pkg/synapse_core.js");
    await wasm.default();
    const wasmEngine = new wasm.WasmNeuralEngine();
    for (const concept of conceptNames) wasmEngine.feed_idea(concept);
    engine = wasmEngine;
    engineKind = "wasm";
    statusText.textContent = "Rust + WebAssembly";
  } catch (error) {
    statusText.textContent = "Browser engine";
    console.info("WebAssembly bundle unavailable; using the typed-array engine.", error);
  }
  statusBadge?.classList.add("ready");
  statusDot?.setAttribute("data-ready", "true");
  refreshMetrics();
  animate();
  await loadLiveState();
}

async function loadLiveState() {
  try {
    const response = await fetch("https://shivamxjoshi.github.io/AetherVM/live_state.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
    const data = await response.json();
    conceptNames = extractConcepts(data);
    for (const concept of conceptNames) engine.feed_idea(concept);
    if (conceptNames.length) {
      recentDiscoveries = conceptNames.slice(0, 3).map((concept) => ({
        text: `AetherVM knowledge added: ${concept}`,
        confidence: 1,
      }));
    }
    const count = conceptNames.length;
    sourceStatus.textContent = `Connected to AetherVM · ${count} live knowledge items`;
    refreshMetrics();
    drawNetwork(performance.now());
  } catch (error) {
    sourceStatus.textContent = "AetherVM is not reachable right now · Your ideas still work";
    console.info("AetherVM live state is unavailable.", error);
  }
}

function refreshMetrics() {
  if (!engine) return;
  const metrics = JSON.parse(engine.telemetry_json());
  metricsNodes.fired.textContent = Number(metrics.neurons_fired_total).toLocaleString();
  metricsNodes.ops.textContent = Number(metrics.ops_per_second).toLocaleString(undefined, { maximumFractionDigits: 0 });
  metricsNodes.synapses.textContent = Number(metrics.active_synapses).toLocaleString();
  metricsNodes.gain.textContent = `${Number(metrics.self_improvement_score).toFixed(1)}%`;
  const discovered = (metrics.insights ?? []).filter((insight) =>
    !/seed pattern\s+\d+/i.test(insight.text),
  );
  const insightItems = [...recentDiscoveries, ...discovered].slice(0, 8);
  const serialized = JSON.stringify(insightItems);
  if (serialized !== displayedInsights) {
    displayedInsights = serialized;
    insightBox.replaceChildren();
    if (!insightItems.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "The swarm is looking for a new connection. Give it an idea to get started.";
      insightBox.append(empty);
    } else {
      insightItems.forEach((insight) => {
        const article = document.createElement("article");
        article.className = "insight";
        article.append(document.createTextNode(insight.text));
        const confidence = document.createElement("small");
        confidence.textContent = `Pattern confidence · ${Math.round(insight.confidence * 100)}%`;
        article.append(confidence);
        insightBox.append(article);
      });
    }
  }
}

const conceptFields = [
  "name", "title", "concept", "label", "claim", "statement", "insight",
  "subject", "summary", "text", "description", "content", "topic",
];
const graphFields = new Set([
  "causalgraph", "causalchain", "nodes", "claims", "cycles", "history",
  "verifiedclaims", "verifiedclaim", "knowledge", "insights",
]);

function extractConcepts(data) {
  const concepts = new Set();
  const normalizeField = (field) => field.toLowerCase().replace(/[^a-z0-9]/g, "");
  const idLabels = new Map();
  const isHash = (value) => /^[a-f0-9]{12,}$/i.test(value);
  const isInternalId = (value) => /^edge:/i.test(value) || isHash(value);
  const add = (value) => {
    if (typeof value !== "string") return;
    const text = value.replace(/\s+/g, " ").trim();
    if (text.length >= 3 && text.length <= 240 && !isInternalId(text)) concepts.add(text);
  };
  const walk = (value, callback) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, callback));
      return;
    }
    callback(value);
    Object.values(value).forEach((child) => walk(child, callback));
  };

  const recordLabel = (record) => {
    const fields = new Map(
      Object.entries(record).map(([key, value]) => [normalizeField(key), value]),
    );
    return conceptFields
      .map((field) => fields.get(field))
      .find((candidate) => typeof candidate === "string" && candidate.trim());
  };

  walk(data, (record) => {
    const label = recordLabel(record);
    if (!label || isInternalId(label.trim())) return;
    for (const [key, value] of Object.entries(record)) {
      if (["id", "_id", "nodeid", "edgeid", "hash", "nodehash", "key"]
        .includes(normalizeField(key)) && typeof value === "string") {
        idLabels.set(value, label.trim());
      }
    }
  });

  const describeEdgeId = (value) => {
    if (idLabels.has(value)) return idLabels.get(value);
    if (!/^edge:/i.test(value)) return null;
    const parts = value.split(":").slice(1).filter((part) => part && !/^\d+$/.test(part));
    const terms = [];
    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index];
      const next = parts[index + 1];
      if (next && isHash(next) && idLabels.has(next)) {
        terms.push(idLabels.get(next));
        index += 1;
        continue;
      }
      if (idLabels.has(part)) {
        terms.push(idLabels.get(part));
      } else if (!isHash(part)) {
        terms.push(part.replace(/[_-]+/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()));
      }
    }
    return terms.length >= 2 ? `${terms[0]} -> ${terms[terms.length - 1]}` : null;
  };
  const cleanLabel = (value) => {
    const text = value.replace(/\s+/g, " ").trim();
    return isInternalId(text) ? describeEdgeId(text) : text;
  };

  const collect = (value, inKnowledgeField = false) => {
    if (typeof value === "string") {
      if (inKnowledgeField) {
        const label = cleanLabel(value);
        if (label) add(label);
      }
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item) => collect(item, inKnowledgeField));
      return;
    }
    const label = recordLabel(value);
    if (label) {
      const clean = cleanLabel(label);
      if (clean) add(clean);
    } else if (inKnowledgeField) {
      const id = value.id ?? value._id;
      if (typeof id === "string") {
        const clean = cleanLabel(id);
        if (clean) add(clean);
      }
    }
    for (const [key, child] of Object.entries(value)) {
      if (child && typeof child === "object") {
        collect(child, inKnowledgeField || graphFields.has(normalizeField(key)));
      } else if (typeof child === "string" && inKnowledgeField) {
        const clean = cleanLabel(child);
        if (clean) add(clean);
      }
    }
  };

  collect(data);
  return [...concepts].slice(0, 128);
}

const points = Array.from({ length: 54 }, (_, index) => ({
  x: 0.06 + ((index * 0.61803398875) % 0.88),
  y: 0.12 + ((index * 0.38196601125) % 0.76),
  phase: index * 0.67,
}));
function animate(now = 0) {
  drawNetwork(now);
  requestAnimationFrame(animate);
}

function drawNetwork(now = 0) {
  if (!canvas || !context) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const nodes = points.map((point) => ({
    x: point.x * width + Math.sin(now / 1700 + point.phase) * 4,
    y: point.y * height + Math.cos(now / 2100 + point.phase) * 4,
    phase: point.phase,
  }));
  const conceptNodes = conceptNames.slice(-12).map((name, index, visible) => ({
    x: width * (0.12 + ((index + 1) / (visible.length + 1)) * 0.76),
    y: height * (0.23 + (index % 2) * 0.52),
    phase: index * 1.7,
    label: name,
  }));
  nodes.push(...conceptNodes);
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const dx = nodes[i].x - nodes[j].x;
      const dy = nodes[i].y - nodes[j].y;
      const distance = Math.hypot(dx, dy);
      if (distance > 92) continue;
      const pulse = (Math.sin(now / 450 + nodes[i].phase + nodes[j].phase) + 1) / 2;
      context.strokeStyle = `rgba(98, 228, 215, ${(1 - distance / 92) * (0.08 + pulse * 0.22)})`;
      context.lineWidth = 0.7 + pulse * 0.6;
      context.beginPath();
      context.moveTo(nodes[i].x, nodes[i].y);
      context.lineTo(nodes[j].x, nodes[j].y);
      context.stroke();
    }
  }
  for (const node of nodes) {
    const glow = (Math.sin(now / 350 + node.phase) + 1) / 2;
    context.fillStyle = node.label
      ? `rgba(255, 202, 119, ${0.55 + glow * 0.45})`
      : `rgba(98, 228, 215, ${0.42 + glow * 0.58})`;
    context.shadowColor = "#62e4d7";
    context.shadowBlur = 4 + glow * 9;
    context.beginPath();
    context.arc(node.x, node.y, 1.5 + glow * 1.4, 0, Math.PI * 2);
    context.fill();
    if (node.label && width >= 600) {
      context.shadowBlur = 0;
      context.fillStyle = "#f4d9a8";
      context.font = "10px system-ui, sans-serif";
      context.fillText(node.label.slice(0, 25), node.x + 7, node.y - 7);
    }
  }
  context.shadowBlur = 0;
}

boostButton?.addEventListener("click", async () => {
  boostButton.disabled = true;
  const original = boostButton.innerHTML;
  let remaining = 100_000;
  try {
    while (remaining > 0) {
      const batch = Math.min(remaining, 1_000);
      engine.step(batch);
      remaining -= batch;
      refreshMetrics();
      boostButton.innerHTML = `Boosting… ${Math.round((100_000 - remaining) / 1_000)}K`;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    boostButton.innerHTML = original;
    boostButton.disabled = false;
  }
});
async function submitIdea(event) {
  event.preventDefault();
  if (ideaSubmitting) return;
  const idea = ideaInput.value.trim();
  if (!idea) return;
  ideaSubmitting = true;
  ideaButton.disabled = true;
  ideaInput.value = "";
  ideaStatus.textContent = `Adding: ${idea}`;
  try {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    engine.feed_idea(idea);
    conceptNames.push(idea);
    conceptNames = [...new Set(conceptNames)].slice(-128);
    engine.step(512);
    if (engineKind === "fallback") engine.discover();
    recentDiscoveries = [{
      text: `New idea added: ${idea}. The swarm is looking for related patterns.`,
      confidence: 1,
    }, ...recentDiscoveries].slice(0, 4);
    ideaStatus.textContent = `Injected: ${idea}`;
    window.clearTimeout(ideaStatusTimer);
    ideaStatusTimer = window.setTimeout(() => {
      ideaStatus.textContent = "";
    }, 3500);
    refreshMetrics();
    drawNetwork(performance.now());
  } catch (error) {
    console.error("Could not inject the idea into the swarm.", error);
    ideaStatus.textContent = "Could not add that idea. Please try again.";
  } finally {
    ideaSubmitting = false;
    ideaButton.disabled = false;
  }
}

ideaButton.addEventListener("click", (event) => {
  event.preventDefault();
  void submitIdea(event);
});
ideaForm.addEventListener("submit", (event) => {
  void submitIdea(event);
});

void loadEngine().catch((error) => {
  console.error("Could not initialize SynapseCore.", error);
  if (!engine) engine = new TypedArraySwarm();
  engineKind = "fallback";
  statusText.textContent = "Browser engine";
  statusBadge?.classList.add("ready");
  statusDot?.setAttribute("data-ready", "true");
  refreshMetrics();
  animate();
});
