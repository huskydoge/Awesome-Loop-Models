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
- `foundations/algorithmic` — §2.4 Iterative and algorithmic computation (5 / 10)

### Part II. What Looping Buys

**§3 Capabilities, Benefits and Trade-offs**

- `capabilities/efficiency` — §3.1 Parameter, data, and compute efficiency (10 / 92)
- `capabilities/expressivity` — §3.2 Expressivity and reasoning capacity (27 / 37)
- `capabilities/generalization` — §3.3 Length, easy-to-hard, and compositional generalization (16 / 39)

### Part III. Building, Training and Deploying

**§4 Architecture and Design**

- `architecture/topology` — §4.1 Loop topology (17 / 52)
- `architecture/residual-init` — §4.2 Residual manipulation and initialization (22 / 63)
- `architecture/state-memory` — §4.3 Recurrent state and loop-time memory (20 / 51)
- `architecture/sharing` — §4.4 Weight-sharing schemes and iteration-dependent computation (10 / 44)
- `architecture/depth-control` — §4.5 Controlling recurrence depth (36 / 123)
- `architecture/hybrid` — §4.6 Hybrid looped architectures (22 / 42)

**§5 Learning Algorithms**

- `training/supervision-optimization` — §5.1 Supervision, credit assignment, and loop-specific optimization (32 / 92)
- `training/post-training` — §5.2 Post-training and reinforcement learning (18 / 43)
- `training/retrofitting` — §5.3 Retrofitting pretrained models into looped models (30 / 64)

**§6 Scaling Laws**

- `scaling/compute-optimal` — §6.1 Parameter, depth, and compute-optimal scaling (13 / 35)
- `scaling/test-time` — §6.2 Test-time scaling (20 / 78)

**§7 Systems and Infrastructure**

- `systems/quantization-edge` — §7.1 Quantization and edge deployment (22 / 35)
- `systems/kv-memory` — §7.2 KV cache and memory (29 / 65)
- `systems/batching-parallel` — §7.3 Loop-level batching, scheduling, and parallel execution (31 / 45)

### Part IV. Understanding and Applications

**§8 Understanding Why Looped Models Work**

- `understanding/why` — §8.1 Why looped models work (9 / 32)
- `understanding/interpretability` — §8.2 Mechanistic interpretability (31 / 56)
- `understanding/failure-modes` — §8.3 When looping does not help: limits and failure modes (21 / 65)

**§9 Applications**

- `applications/language-speech-multimodal` — §9.1 Language, code, speech, and multimodal tasks (39 / 49)
- `applications/vision` — §9.2 Visual recognition, restoration, and generation (36 / 58)
- `applications/flow-3d` — §9.3 Flow, stereo, and 3D geometry (16 / 19)
- `applications/graphs-science` — §9.4 Graphs, structured data, and scientific modeling (32 / 45)
- `applications/embodied-other` — §9.5 Embodied AI and other domains (36 / 42)

### Part V. Open Problems

**§10 Open Problems**

- `open-problems/diffusion` — §10.1 Unification with diffusion models (9 / 33)
- `open-problems/depth-into-time` — §10.2 Folding depth into time (18 / 28)
- `open-problems/monitorability-safety` — §10.3 Monitorability and safety (8 / 14)

## Loop topology (`loop_topology`)

Where the loop sits in the network (one value, papers only).

- `whole-stack` (224)
- `prelude-core-coda` (145)
- `partial` (62)
- `hierarchical` (47)
- `shifted-parallel` (30)
- `implicit-fixed-point` (43)
- `unspecified` (86)

## Sharing (`sharing`)

How parameters are shared across iterations (one value, papers only).

- `full` (544)
- `partial-adapter` (63)
- `expert-routed` (15)
- `unspecified` (15)

## Depth control (`depth_control`)

How the number of iterations is decided (one value, papers only).

- `fixed` (347)
- `sampled-train` (63)
- `adaptive-halting` (103)
- `convergence` (57)
- `unspecified` (67)

## Claims (`claims`)

What the paper argues looping buys or costs (list, papers only).

- `param-efficiency` (181)
- `compute-efficiency` (235)
- `memory-efficiency` (88)
- `data-efficiency` (27)
- `expressivity` (52)
- `length-generalization` (47)
- `test-time-scaling` (107)
- `stability` (60)
- `failure-mode` (91)

## Looped-vs-untied comparison (`comparison`)

Which quantity is held fixed when the paper compares looped and untied models (list; empty when there is no such comparison).

- `iso-param` (111)
- `iso-flop` (62)
- `iso-depth` (65)
- `unclear` (66)
