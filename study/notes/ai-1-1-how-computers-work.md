# 1.1 How computers work

Compiled from the daily plans. Add your own notes under each day.

## 2026-11-26

```
# 1.1 How computers work — Day 3: from code to execution
Date: 2026-11-26

## The CPU loop
Fetch -> decode -> execute -> next. Everything, Python included, ends up as this.

## How Python runs
source (.py) -> bytecode (.pyc) -> CPython's interpreter loop (in C) runs one
bytecode at a time. Each bytecode = many machine instructions, so pure Python
loops are slow; NumPy loops run in C over contiguous memory.

## Memory hierarchy (rough)
L1 ~1 ns | L2 ~4 ns | L3 ~10-40 ns | RAM ~100 ns | SSD ~100 µs | network ~100 ms
Sequential access is fast (64-byte cache lines + prefetching); random access misses.

## The OS layer (cpu.land)
Interrupts and timers let the OS switch programs; the kernel runs privileged,
your program in user mode.

## My measurements
- Sequential sum: ___ ms | Random-order sum: ___ ms | Ratio: ___
- Bytecode steps per loop iteration: ___

## Questions
-
```

## 2026-11-27

```
# 1.1 How computers work — Day 4: GPUs and the three regimes
Date: 2026-11-27

## Three things that limit speed (Horace He)
1. Compute: time spent doing FLOPs (matmuls on tensor cores).
2. Memory bandwidth: time spent moving data between GPU memory (HBM/DRAM)
   and the compute units. Elementwise ops (add, relu, cos) live here.
3. Overhead: everything else — Python interpreter, framework dispatch,
   kernel launches. GPU sits idle waiting for the CPU.
Fix depends on the regime: bigger/fused ops for bandwidth, fewer small ops
(batching, CUDA graphs, compilation) for overhead.

## Arithmetic intensity
FLOPs per byte moved. Matmul of n×n: ~2n³ FLOPs over ~3n² values -> high, so
compute-bound. Elementwise op: ~1 FLOP per element read+written -> low, so
memory-bound. Operator fusion = do several elementwise ops in one pass over
memory instead of one pass each.

## GPU programming model (CUDA)
- Kernel: a function run by many threads in parallel.
- Thread -> block (threads that can share fast on-chip shared memory and
  synchronise) -> grid (all blocks of one kernel launch).
- Warp: 32 threads that execute the same instruction together (SIMT);
  branches that split a warp run both paths serially.
- Memory: registers (per thread) > shared memory (per block, on chip)
  > global memory (HBM, large and slow relative to compute).

## Link to days 1–3
Same lesson as CPU caches: moving data costs more than computing on it.

## My measurements
- y = x*2, 50M float32: ___ ms -> ___ GB/s (bytes = 2 × 200 MB)
- 2048² matmul: ___ ms -> ___ GFLOP/s
- Chain of 3 ops, separate: ___ ms | fused: ___ ms | speed-up: ___
- Which of my ops are memory-bound? ______

## Questions
-
```

## 2026-11-28

```
# 1.1 How computers work — Day 5: review + memory-hierarchy project
Date: 2026-11-28

## The four ideas, from memory (fill in before checking)
1. Fetch–decode–execute:
   ______
2. Python -> bytecode -> CPython eval loop (why pure-Python loops are slow):
   ______
3. Latency ladder (orders of magnitude):
   register <1 ns | L1 ~1 ns | RAM ~100 ns | SSD ~100 µs | cross-region ~100 ms
   My own words: ______
4. Cache lines (64 bytes) and access patterns:
   ______
Plus: the three GPU regimes (compute / memory bandwidth / overhead): ______

## Plain-words summary
- The CPU is fast; waiting for data is slow. Caches hide the wait when the
  next data you need is near data you just used (spatial locality) or was
  used recently (temporal locality).
- A working set that fits in a cache level runs at that level's speed; as
  the array grows past L1, L2, L3, time per element steps up.
- Random access defeats both the cache lines and the hardware prefetcher,
  so it shows the biggest jumps.

## Definitions
- working set: the data a loop touches repeatedly
- cache line: 64-byte unit moved between memory levels
- prefetcher: hardware that loads the next lines before you ask
- stride: distance in memory between consecutive accesses

## My machine (lscpu)
- L1d: ___ KB   L2: ___ KB/MB   L3: ___ MB   RAM: ___ GB

## Measurements (ns per element)
| size   | sequential | stride 64 B | random |
| 4 KB   | ____       | ____        | ____   |
| 32 KB  | ____       | ____        | ____   |
| 256 KB | ____       | ____        | ____   |
| 2 MB   | ____       | ____        | ____   |
| 16 MB  | ____       | ____        | ____   |
| 128 MB | ____       | ____        | ____   |
| 1 GB   | ____       | ____        | ____   |
- Where the jumps appear: ______  Matches lscpu? ______
- Random vs sequential at 1 GB: ___× slower

## Questions / still unclear
-
```
