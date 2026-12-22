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
- `foundations/algorithmic` — §2.4 Iterative and algorithmic computation (4 / 8)

### Part II. What Looping Buys

**§3 Capabilities, Benefits and Trade-offs**

- `capabilities/efficiency` — §3.1 Parameter, data, and compute efficiency (10 / 84)
- `capabilities/expressivity` — §3.2 Expressivity and reasoning capacity (23 / 30)
- `capabilities/generalization` — §3.3 Length, easy-to-hard, and compositional generalization (15 / 34)

### Part III. Building, Training and Deploying

**§4 Architecture and Design**

- `architecture/topology` — §4.1 Loop topology (17 / 47)
- `architecture/residual-init` — §4.2 Residual manipulation and initialization (18 / 58)
- `architecture/state-memory` — §4.3 Recurrent state and loop-time memory (18 / 44)
- `architecture/sharing` — §4.4 Weight-sharing schemes and iteration-dependent computation (9 / 43)
- `architecture/depth-control` — §4.5 Controlling recurrence depth (35 / 105)
- `architecture/hybrid` — §4.6 Hybrid looped architectures (21 / 38)

**§5 Learning Algorithms**

- `training/supervision-optimization` — §5.1 Supervision, credit assignment, and loop-specific optimization (32 / 89)
- `training/post-training` — §5.2 Post-training and reinforcement learning (17 / 35)
- `training/retrofitting` — §5.3 Retrofitting pretrained models into looped models (24 / 54)

**§6 Scaling Laws**

- `scaling/compute-optimal` — §6.1 Parameter, depth, and compute-optimal scaling (13 / 35)
- `scaling/test-time` — §6.2 Test-time scaling (16 / 69)

**§7 Systems and Infrastructure**

- `systems/quantization-edge` — §7.1 Quantization and edge deployment (18 / 29)
- `systems/kv-memory` — §7.2 KV cache and memory (24 / 52)
- `systems/batching-parallel` — §7.3 Loop-level batching, scheduling, and parallel execution (27 / 36)

### Part IV. Understanding and Applications

**§8 Understanding Why Looped Models Work**

- `understanding/why` — §8.1 Why looped models work (8 / 28)
- `understanding/interpretability` — §8.2 Mechanistic interpretability (29 / 48)
- `understanding/failure-modes` — §8.3 When looping does not help: limits and failure modes (18 / 58)

**§9 Applications**

- `applications/language-speech-multimodal` — §9.1 Language, code, speech, and multimodal tasks (34 / 44)
- `applications/vision` — §9.2 Visual recognition, restoration, and generation (30 / 51)
- `applications/flow-3d` — §9.3 Flow, stereo, and 3D geometry (16 / 19)
- `applications/graphs-science` — §9.4 Graphs, structured data, and scientific modeling (26 / 37)
- `applications/embodied-other` — §9.5 Embodied AI and other domains (34 / 40)

### Part V. Open Problems

**§10 Open Problems**

- `open-problems/diffusion` — §10.1 Unification with diffusion models (7 / 28)
- `open-problems/depth-into-time` — §10.2 Folding depth into time (16 / 24)
- `open-problems/monitorability-safety` — §10.3 Monitorability and safety (4 / 8)

## Loop topology (`loop_topology`)

Where the loop sits in the network (one value, papers only).

- `whole-stack` (198)
- `prelude-core-coda` (119)
- `partial` (57)
- `hierarchical` (45)
- `shifted-parallel` (28)
- `implicit-fixed-point` (42)
- `unspecified` (76)

## Sharing (`sharing`)

How parameters are shared across iterations (one value, papers only).

- `full` (486)
- `partial-adapter` (53)
- `expert-routed` (13)
- `unspecified` (13)

## Depth control (`depth_control`)

How the number of iterations is decided (one value, papers only).

- `fixed` (300)
- `sampled-train` (56)
- `adaptive-halting` (90)
- `convergence` (56)
- `unspecified` (63)

## Claims (`claims`)

What the paper argues looping buys or costs (list, papers only).

- `param-efficiency` (162)
- `compute-efficiency` (205)
- `memory-efficiency` (76)
- `data-efficiency` (26)
- `expressivity` (42)
- `length-generalization` (43)
- `test-time-scaling` (98)
- `stability` (56)
- `failure-mode` (77)

## Looped-vs-untied comparison (`comparison`)

Which quantity is held fixed when the paper compares looped and untied models (list; empty when there is no such comparison).

- `iso-param` (92)
- `iso-flop` (59)
- `iso-depth` (56)
- `unclear` (64)
