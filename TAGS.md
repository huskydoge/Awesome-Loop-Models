# Taxonomy vocabulary

Every paper and blog is classified with the controlled vocabulary below, which follows the chapters of the repo's topic map. There are no free-form tags; a value that is not listed here is a taxonomy change and needs the maintainer. See [TAXONOMY.md](TAXONOMY.md) for how to choose values.

This file is auto-generated from `papers/*.yaml` and `blogs/*.yaml` by `scripts/build.py`.

## Taxonomy sections (`survey_section`)

List every section the entry belongs to; the first entry is its primary section. Counts are primary / any.

### Part I. Foundations

**§2 From Recurrent Computation to Iterative Depth**

- `foundations/recurrence` — §2.1 Recurrent networks and weight sharing across computation (2 / 5)
- `foundations/depth-sharing` — §2.2 Weight sharing across network depth (4 / 7)
- `foundations/implicit` — §2.3 Deep equilibrium and implicit models (8 / 13)
- `foundations/algorithmic` — §2.4 Iterative and algorithmic computation (4 / 9)

### Part II. What Looping Buys

**§3 Capabilities, Benefits and Trade-offs**

- `capabilities/efficiency` — §3.1 Parameter, data, and compute efficiency (10 / 88)
- `capabilities/expressivity` — §3.2 Expressivity and reasoning capacity (25 / 34)
- `capabilities/generalization` — §3.3 Length, easy-to-hard, and compositional generalization (15 / 34)

### Part III. Building, Training and Deploying

**§4 Architecture and Design**

- `architecture/topology` — §4.1 Loop topology (17 / 49)
- `architecture/residual-init` — §4.2 Residual manipulation and initialization (20 / 60)
- `architecture/state-memory` — §4.3 Recurrent state and loop-time memory (20 / 48)
- `architecture/sharing` — §4.4 Weight-sharing schemes and iteration-dependent computation (10 / 44)
- `architecture/depth-control` — §4.5 Controlling recurrence depth (35 / 115)
- `architecture/hybrid` — §4.6 Hybrid looped architectures (21 / 39)

**§5 Learning Algorithms**

- `training/supervision-optimization` — §5.1 Supervision, credit assignment, and loop-specific optimization (32 / 91)
- `training/post-training` — §5.2 Post-training and reinforcement learning (18 / 38)
- `training/retrofitting` — §5.3 Retrofitting pretrained models into looped models (26 / 57)

**§6 Scaling Laws**

- `scaling/compute-optimal` — §6.1 Parameter, depth, and compute-optimal scaling (13 / 35)
- `scaling/test-time` — §6.2 Test-time scaling (17 / 72)

**§7 Systems and Infrastructure**

- `systems/quantization-edge` — §7.1 Quantization and edge deployment (20 / 32)
- `systems/kv-memory` — §7.2 KV cache and memory (26 / 59)
- `systems/batching-parallel` — §7.3 Loop-level batching, scheduling, and parallel execution (28 / 40)

### Part IV. Understanding and Applications

**§8 Understanding Why Looped Models Work**

- `understanding/why` — §8.1 Why looped models work (9 / 30)
- `understanding/interpretability` — §8.2 Mechanistic interpretability (29 / 52)
- `understanding/failure-modes` — §8.3 When looping does not help: limits and failure modes (20 / 62)

**§9 Applications**

- `applications/language-speech-multimodal` — §9.1 Language, code, speech, and multimodal tasks (35 / 45)
- `applications/vision` — §9.2 Visual recognition, restoration, and generation (34 / 55)
- `applications/flow-3d` — §9.3 Flow, stereo, and 3D geometry (16 / 19)
- `applications/graphs-science` — §9.4 Graphs, structured data, and scientific modeling (29 / 40)
- `applications/embodied-other` — §9.5 Embodied AI and other domains (34 / 40)

### Part V. Open Problems

**§10 Open Problems**

- `open-problems/diffusion` — §10.1 Unification with diffusion models (8 / 30)
- `open-problems/depth-into-time` — §10.2 Folding depth into time (16 / 25)
- `open-problems/monitorability-safety` — §10.3 Monitorability and safety (7 / 12)

## Loop topology (`loop_topology`)

Where the loop sits in the network (one value, papers only).

- `whole-stack` (207)
- `prelude-core-coda` (132)
- `partial` (60)
- `hierarchical` (46)
- `shifted-parallel` (28)
- `implicit-fixed-point` (42)
- `unspecified` (81)

## Sharing (`sharing`)

How parameters are shared across iterations (one value, papers only).

- `full` (512)
- `partial-adapter` (56)
- `expert-routed` (14)
- `unspecified` (14)

## Depth control (`depth_control`)

How the number of iterations is decided (one value, papers only).

- `fixed` (316)
- `sampled-train` (59)
- `adaptive-halting` (98)
- `convergence` (56)
- `unspecified` (67)

## Claims (`claims`)

What the paper argues looping buys or costs (list, papers only).

- `param-efficiency` (169)
- `compute-efficiency` (217)
- `memory-efficiency` (78)
- `data-efficiency` (27)
- `expressivity` (48)
- `length-generalization` (43)
- `test-time-scaling` (102)
- `stability` (58)
- `failure-mode` (85)

## Looped-vs-untied comparison (`comparison`)

Which quantity is held fixed when the paper compares looped and untied models (list; empty when there is no such comparison).

- `iso-param` (100)
- `iso-flop` (60)
- `iso-depth` (61)
- `unclear` (65)
