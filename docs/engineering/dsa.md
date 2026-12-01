# DocMoh Data Structures & Algorithms Engineering Guide

This document details every core algorithm and data structure implemented in `server/algorithms/dsa.ts`, including selection rationale, Big-O time and space complexities, practical production responsibilities inside DocMoh, and representative input/output contracts.

---

## 1. Interval Conflict Detection & Slot Scheduling

### Problem Solved
Doctors maintain weekly availability windows, one-off blocked calendar intervals (leaves/procedures), and active confirmed/pending appointments. When a patient opens a doctor's booking calendar or submits a reservation, DocMoh must guarantee zero double-booking.

### Implementation
- `hasIntervalOverlap(a, b)`: Evaluates `a.startMs < b.endMs && b.startMs < a.endMs`.
- `findConflictingAppointments(existing, candidate)`: Filters active appointments (`pending`, `confirmed`) overlapping the requested interval.
- `generateAvailableSlots(rules, blocked, appointments, targetDateIso)`: Generates discrete consultation slots across weekly recurring rules for a target weekday, pruning blocked intervals and active appointments.

### Complexity
- `hasIntervalOverlap`: **O(1)** time, **O(1)** space.
- `findConflictingAppointments`: **O(N)** time over a doctor's active appointments for the date window, **O(K)** output space.
- `generateAvailableSlots`: **O(S · (B + A))** where `S` is daily candidate slots, `B` blocked intervals, and `A` active appointments (typically small bounded `S <= 48`).

### Sample Input / Output
```ts
hasIntervalOverlap(
  { startMs: 1000, endMs: 2800 },
  { startMs: 2500, endMs: 4000 }
);
// Output: true
```

---

## 2. TTL Hash Map Cache (`EntityCache`)

### Problem Solved
Public directory lookups (`Hospitals`, `Doctors`) and platform analytics summaries are read frequently. An in-memory HashMap with time-to-live (TTL) eviction accelerates repeated reads while permitting immediate key/prefix invalidation whenever a hospital or doctor record changes.

### Complexity
- `get`, `set`, `invalidate`: **O(1)** average time, **O(M)** space for `M` cached entries.
- `invalidatePrefix`: **O(M)** scan over active keys.

---

## 3. Min-Heap Priority Queue (`MinHeap<T>`) & `BackgroundJobQueue`

### Problem Solved
Notification fan-out, reminder prioritization, and scheduled background clinical jobs require extracting the highest-urgency or earliest-due item first rather than strict FIFO ordering.

### Implementation
- Binary array-backed `MinHeap<T>` with configurable comparator `(a, b) => number`.
- `BackgroundJobQueue` processes queued jobs in priority order (`priority = 1` highest) using `MinHeap`.

### Complexity
- `push` (bubble-up): **O(log N)** time, **O(1)** extra space.
- `pop` (sink-down): **O(log N)** time, **O(1)** extra space.
- `peek`: **O(1)** time.

### Sample Input / Output
```ts
const heap = new MinHeap<number>((a, b) => a - b);
heap.push(10); heap.push(2); heap.push(5);
heap.pop(); // -> 2
```

---

## 4. Weighted Directed Graph (`HospitalReferralGraph`) — BFS & Dijkstra

### Problem Solved
Hospitals in DocMoh collaborate across specialist transfer corridors (e.g., transferring an acute cardiology patient to a partner cardiac surgery hub). DocMoh models hospitals as vertices and verified referral corridors as weighted directed edges (`distanceKm`, `estimatedMinutes`).

### Algorithms
- **Breadth-First Search (`bfsReachable(startHospitalId)`)**: Discovers reachable referral partner hospitals sorted by minimum hop count.
- **Dijkstra's Shortest Path (`shortestPath(startHospitalId, endHospitalId)`)**: Computes the fastest transfer path minimizing `estimatedMinutes` using our `MinHeap` priority queue.

### Complexity
- `bfsReachable`: **O(V + E)** time, **O(V)** space.
- `shortestPath` (with binary Min-Heap): **O((V + E) log V)** time, **O(V)** space.

---

## 5. Searching & Sorting Benchmarks (`linearSearch`, `binarySearchById`, `bubbleSort`, `insertionSort`, `mergeSort`, `quickSort`)

### Purpose
DocMoh exposes `/api/v1/engineering/dsa-benchmark` so engineers and administrators can compare classical searching and sorting algorithms directly on real database entity collections:
- `linearSearch` — **O(N)** time, **O(1)** space (unsorted lists).
- `binarySearchById` — **O(log N)** time, **O(1)** space (sorted ID arrays).
- `bubbleSort` — **O(N²)** average/worst time, **O(1)** extra space.
- `insertionSort` — **O(N²)** worst, **O(N)** nearly-sorted time, **O(1)** extra space.
- `mergeSort` — **O(N log N)** guaranteed time, **O(N)** auxiliary space, stable sort.
- `quickSort` — **O(N log N)** expected time (median-safe middle pivot), **O(log N)** stack space.

### Unit Verification
All data structures and algorithms are verified in `server/algorithms/dsa.test.ts` via `node:test`.
