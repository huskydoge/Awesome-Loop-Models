# Taxonomy vocabulary

Every paper and blog is classified with the controlled vocabulary below, which follows the chapters of the repo's topic map. There are no free-form tags; a value that is not listed here is a taxonomy change and needs the maintainer. See [TAXONOMY.md](TAXONOMY.md) for how to choose values.

This file is auto-generated from `papers/*.yaml` and `blogs/*.yaml` by `scripts/build.py`.

## Taxonomy sections (`survey_section`)

List every section the entry belongs to; the first entry is its primary section. Counts are primary / any.

### Part I. Foundations

**§2 From Recurrent Computation to Iterative Depth**

- `foundations/recurrence` — §2.1 Recurrent networks and weight sharing across computation (2 / 5)
- `foundations/depth-sharing` — §2.2 Weight sharing across network depth (4 / 7)
- `foundations/implicit` — §2.3 Deep equilibrium and implicit models (7 / 12)
- `foundations/algorithmic` — §2.4 Iterative and algorithmic computation (4 / 8)

### Part II. What Looping Buys

**§3 Capabilities, Benefits and Trade-offs**

- `capabilities/efficiency` — §3.1 Parameter, data, and compute efficiency (9 / 79)
- `capabilities/expressivity` — §3.2 Expressivity and reasoning capacity (21 / 26)
- `capabilities/generalization` — §3.3 Length, easy-to-hard, and compositional generalization (14 / 32)

### Part III. Building, Training and Deploying

**§4 Architecture and Design**

- `architecture/topology` — §4.1 Loop topology (16 / 44)
- `architecture/residual-init` — §4.2 Residual manipulation and initialization (15 / 53)
- `architecture/state-memory` — §4.3 Recurrent state and loop-time memory (16 / 39)
- `architecture/sharing` — §4.4 Weight-sharing schemes and iteration-dependent computation (9 / 40)
- `architecture/depth-control` — §4.5 Controlling recurrence depth (33 / 100)
- `architecture/hybrid` — §4.6 Hybrid looped architectures (21 / 38)

**§5 Learning Algorithms**

- `training/supervision-optimization` — §5.1 Supervision, credit assignment, and loop-specific optimization (31 / 87)
- `training/post-training` — §5.2 Post-training and reinforcement learning (14 / 31)
- `training/retrofitting` — §5.3 Retrofitting pretrained models into looped models (24 / 51)

**§6 Scaling Laws**

- `scaling/compute-optimal` — §6.1 Parameter, depth, and compute-optimal scaling (13 / 34)
- `scaling/test-time` — §6.2 Test-time scaling (16 / 66)

**§7 Systems and Infrastructure**

- `systems/quantization-edge` — §7.1 Quantization and edge deployment (16 / 26)
- `systems/kv-memory` — §7.2 KV cache and memory (21 / 46)
- `systems/batching-parallel` — §7.3 Loop-level batching, scheduling, and parallel execution (24 / 33)

### Part IV. Understanding and Applications

**§8 Understanding Why Looped Models Work**

- `understanding/why` — §8.1 Why looped models work (7 / 23)
- `understanding/interpretability` — §8.2 Mechanistic interpretability (25 / 41)
- `understanding/failure-modes` — §8.3 When looping does not help: limits and failure modes (17 / 52)

**§9 Applications**

- `applications/language-speech-multimodal` — §9.1 Language, code, speech, and multimodal tasks (33 / 43)
- `applications/vision` — §9.2 Visual recognition, restoration, and generation (28 / 46)
- `applications/flow-3d` — §9.3 Flow, stereo, and 3D geometry (16 / 19)
- `applications/graphs-science` — §9.4 Graphs, structured data, and scientific modeling (26 / 36)
- `applications/embodied-other` — §9.5 Embodied AI and other domains (33 / 38)

### Part V. Open Problems

**§10 Open Problems**

- `open-problems/diffusion` — §10.1 Unification with diffusion models (5 / 24)
- `open-problems/depth-into-time` — §10.2 Folding depth into time (15 / 23)
- `open-problems/monitorability-safety` — §10.3 Monitorability and safety (1 / 4)

## Loop topology (`loop_topology`)

Where the loop sits in the network (one value, papers only).

- `whole-stack` (193)
- `prelude-core-coda` (107)
- `partial` (54)
- `hierarchical` (43)
- `shifted-parallel` (27)
- `implicit-fixed-point` (40)
- `unspecified` (61)

## Sharing (`sharing`)

How parameters are shared across iterations (one value, papers only).

- `full` (453)
- `partial-adapter` (48)
- `expert-routed` (13)
- `unspecified` (11)

## Depth control (`depth_control`)

How the number of iterations is decided (one value, papers only).

- `fixed` (273)
- `sampled-train` (52)
- `adaptive-halting` (86)
- `convergence` (55)
- `unspecified` (59)

## Claims (`claims`)

What the paper argues looping buys or costs (list, papers only).

- `param-efficiency` (157)
- `compute-efficiency` (187)
- `memory-efficiency` (72)
- `data-efficiency` (25)
- `expressivity` (38)
- `length-generalization` (41)
- `test-time-scaling` (95)
- `stability` (55)
- `failure-mode` (69)

## Looped-vs-untied comparison (`comparison`)

Which quantity is held fixed when the paper compares looped and untied models (list; empty when there is no such comparison).

- `iso-param` (86)
- `iso-flop` (55)
- `iso-depth` (51)
- `unclear` (58)
