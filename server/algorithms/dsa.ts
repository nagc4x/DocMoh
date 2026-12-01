export interface TimeInterval {
  startMinutes: number;
  endMinutes: number;
}

export interface AvailabilityWindow {
  weekday: number; // 0 (Sunday) .. 6 (Saturday)
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  slotDuration: number; // minutes
  isActive: boolean;
}

export interface BlockedInterval {
  startDatetime: string; // ISO
  endDatetime: string; // ISO
}

export interface ExistingAppointmentSlot {
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  status: string;
}

export interface GeneratedSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  if (parts.length !== 2) throw new Error(`Invalid time format: ${hhmm}`);
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Invalid time values: ${hhmm}`);
  }
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Interval overlap algorithm:
 * Two half-open intervals [a.start, a.end) and [b.start, b.end) overlap iff
 * a.start < b.end && b.start < a.end.
 * Time complexity: O(1).
 */
export function hasIntervalOverlap(a: TimeInterval, b: TimeInterval): boolean {
  if (a.endMinutes <= a.startMinutes || b.endMinutes <= b.startMinutes) {
    return false;
  }
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

/**
 * Checks whether a candidate appointment interval conflicts with any non-cancelled
 * existing appointment in O(N) over the doctor's appointments on that date.
 */
export function findConflictingAppointments(
  candidate: TimeInterval,
  existing: ExistingAppointmentSlot[],
): ExistingAppointmentSlot[] {
  const inactiveStatuses = new Set(['cancelled', 'rejected']);
  const conflicts: ExistingAppointmentSlot[] = [];
  for (const appt of existing) {
    if (inactiveStatuses.has(appt.status)) continue;
    const apptInterval: TimeInterval = {
      startMinutes: timeToMinutes(appt.startTime),
      endMinutes: timeToMinutes(appt.endTime),
    };
    if (hasIntervalOverlap(candidate, apptInterval)) {
      conflicts.push(appt);
    }
  }
  return conflicts;
}

/**
 * Generates concrete appointment slots for a given YYYY-MM-DD date by intersecting
 * active weekly availability windows with blocked datetimes and booked appointments.
 */
export function generateAvailableSlots(
  dateStr: string,
  windows: AvailabilityWindow[],
  blocked: BlockedInterval[],
  existingAppointments: ExistingAppointmentSlot[],
): GeneratedSlot[] {
  const dateObj = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(dateObj.getTime())) return [];
  const weekday = dateObj.getUTCDay();

  const activeWindows = windows.filter((w) => w.isActive && w.weekday === weekday);
  if (activeWindows.length === 0) return [];

  const slots: GeneratedSlot[] = [];
  const inactiveStatuses = new Set(['cancelled', 'rejected']);
  const bookedIntervals: TimeInterval[] = existingAppointments
    .filter((a) => !inactiveStatuses.has(a.status))
    .map((a) => ({
      startMinutes: timeToMinutes(a.startTime),
      endMinutes: timeToMinutes(a.endTime),
    }));

  const blockedIntervals: TimeInterval[] = [];
  for (const b of blocked) {
    const bStart = new Date(b.startDatetime);
    const bEnd = new Date(b.endDatetime);
    const dayStart = new Date(`${dateStr}T00:00:00Z`).getTime();
    const dayEnd = new Date(`${dateStr}T23:59:59Z`).getTime();
    if (bEnd.getTime() > dayStart && bStart.getTime() < dayEnd) {
      const startMin = Math.max(0, Math.floor((bStart.getTime() - dayStart) / 60000));
      const endMin = Math.min(24 * 60, Math.ceil((bEnd.getTime() - dayStart) / 60000));
      blockedIntervals.push({ startMinutes: startMin, endMinutes: endMin });
    }
  }

  for (const win of activeWindows) {
    const startM = timeToMinutes(win.startTime);
    const endM = timeToMinutes(win.endTime);
    const dur = Math.max(10, win.slotDuration || 30);

    for (let cursor = startM; cursor + dur <= endM; cursor += dur) {
      const candidate: TimeInterval = { startMinutes: cursor, endMinutes: cursor + dur };
      const isBlocked = blockedIntervals.some((bi) => hasIntervalOverlap(candidate, bi));
      const isBooked = bookedIntervals.some((bi) => hasIntervalOverlap(candidate, bi));
      slots.push({
        startTime: minutesToTime(candidate.startMinutes),
        endTime: minutesToTime(candidate.endMinutes),
        available: !isBlocked && !isBooked,
        reason: isBlocked ? 'Doctor unavailable' : isBooked ? 'Already booked' : undefined,
      });
    }
  }

  return slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/**
 * Hash Map Cache with TTL and explicit prefix/key invalidation.
 * Average lookup/insert: O(1).
 */
export class EntityCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number }>();
  private readonly defaultTtlMs: number;

  constructor(defaultTtlMs = 60_000) {
    this.defaultTtlMs = defaultTtlMs;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  invalidateByPrefix(prefix: string): number {
    let removed = 0;
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
        removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

/**
 * Binary Min-Heap Priority Queue.
 * Push/Pop: O(log N), Peek: O(1).
 */
export class MinHeap<T> {
  private readonly heap: T[] = [];
  private readonly compare: (a: T, b: T) => number;

  constructor(compareFn: (a: T, b: T) => number) {
    this.compare = compareFn;
  }

  get size(): number {
    return this.heap.length;
  }

  peek(): T | undefined {
    return this.heap[0];
  }

  push(item: T): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): T | undefined {
    if (this.heap.length === 0) return undefined;
    const top = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    while (idx > 0) {
      const parent = Math.floor((idx - 1) / 2);
      if (this.compare(this.heap[idx], this.heap[parent]) >= 0) break;
      [this.heap[idx], this.heap[parent]] = [this.heap[parent], this.heap[idx]];
      idx = parent;
    }
  }

  private sinkDown(idx: number): void {
    const n = this.heap.length;
    while (true) {
      let smallest = idx;
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      if (left < n && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < n && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === idx) break;
      [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
      idx = smallest;
    }
  }
}

export interface ScheduledTask {
  id: string;
  taskType: 'appointment_reminder' | 'report_notification' | 'file_integrity_check';
  priority: number; // Lower number = higher urgency (1=urgent, 5=normal)
  runAtMs: number;
  payload: Record<string, unknown>;
}

/**
 * FIFO Background Queue with retry tracking and Priority Scheduler integration.
 */
export class BackgroundJobQueue {
  private readonly fifoQueue: Array<{
    id: string;
    type: string;
    payload: Record<string, unknown>;
    attempts: number;
    maxAttempts: number;
    createdAt: number;
  }> = [];
  private readonly scheduledHeap = new MinHeap<ScheduledTask>((a, b) => {
    if (a.runAtMs !== b.runAtMs) return a.runAtMs - b.runAtMs;
    return a.priority - b.priority;
  });
  private processedCount = 0;

  enqueue(id: string, type: string, payload: Record<string, unknown>, maxAttempts = 3): void {
    this.fifoQueue.push({
      id,
      type,
      payload,
      attempts: 0,
      maxAttempts,
      createdAt: Date.now(),
    });
  }

  schedule(task: ScheduledTask): void {
    this.scheduledHeap.push(task);
  }

  drainDueScheduled(nowMs = Date.now()): ScheduledTask[] {
    const due: ScheduledTask[] = [];
    while (this.scheduledHeap.size > 0) {
      const next = this.scheduledHeap.peek();
      if (!next || next.runAtMs > nowMs) break;
      due.push(this.scheduledHeap.pop()!);
    }
    return due;
  }

  processNext(handler: (job: { id: string; type: string; payload: Record<string, unknown> }) => boolean): boolean {
    const job = this.fifoQueue.shift();
    if (!job) return false;
    job.attempts++;
    try {
      const ok = handler({ id: job.id, type: job.type, payload: job.payload });
      if (ok) {
        this.processedCount++;
        return true;
      }
    } catch {
      // handled below via retry
    }
    if (job.attempts < job.maxAttempts) {
      this.fifoQueue.push(job);
    }
    return false;
  }

  stats() {
    return {
      pendingFifo: this.fifoQueue.length,
      pendingScheduled: this.scheduledHeap.size,
      processedTotal: this.processedCount,
    };
  }
}

export interface HospitalNode {
  id: number;
  name: string;
  city: string;
  specialties: string[];
}

export interface ReferralEdge {
  fromHospitalId: number;
  toHospitalId: number;
  department: string;
  transferMinutes: number;
}

/**
 * Graph module representing verified hospital referral network relationships.
 * Uses BFS for minimum-hop network reachability and Dijkstra for shortest estimated transfer path.
 * Logistics/network connectivity only — never treated as automated clinical recommendations.
 */
export class HospitalReferralGraph {
  private readonly adjacency = new Map<number, ReferralEdge[]>();
  private readonly nodes = new Map<number, HospitalNode>();

  addNode(node: HospitalNode): void {
    this.nodes.set(node.id, node);
    if (!this.adjacency.has(node.id)) {
      this.adjacency.set(node.id, []);
    }
  }

  addEdge(edge: ReferralEdge): void {
    if (!this.adjacency.has(edge.fromHospitalId)) {
      this.adjacency.set(edge.fromHospitalId, []);
    }
    this.adjacency.get(edge.fromHospitalId)!.push(edge);
  }

  bfsReachable(startHospitalId: number): Array<{ hospital: HospitalNode; hops: number }> {
    if (!this.nodes.has(startHospitalId)) return [];
    const visited = new Set<number>([startHospitalId]);
    const queue: Array<{ id: number; hops: number }> = [{ id: startHospitalId, hops: 0 }];
    const result: Array<{ hospital: HospitalNode; hops: number }> = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.id !== startHospitalId) {
        const node = this.nodes.get(current.id);
        if (node) result.push({ hospital: node, hops: current.hops });
      }
      const neighbors = this.adjacency.get(current.id) ?? [];
      for (const edge of neighbors) {
        if (!visited.has(edge.toHospitalId)) {
          visited.add(edge.toHospitalId);
          queue.push({ id: edge.toHospitalId, hops: current.hops + 1 });
        }
      }
    }
    return result;
  }

  dijkstraShortestPath(
    startHospitalId: number,
    targetHospitalId: number,
  ): { path: HospitalNode[]; totalTransferMinutes: number; departments: string[] } | null {
    if (!this.nodes.has(startHospitalId) || !this.nodes.has(targetHospitalId)) return null;
    const dist = new Map<number, number>();
    const prev = new Map<number, { parentId: number; department: string }>();
    const pq = new MinHeap<{ id: number; dist: number }>((a, b) => a.dist - b.dist);

    for (const id of this.nodes.keys()) dist.set(id, Infinity);
    dist.set(startHospitalId, 0);
    pq.push({ id: startHospitalId, dist: 0 });

    while (pq.size > 0) {
      const curr = pq.pop()!;
      if (curr.dist > (dist.get(curr.id) ?? Infinity)) continue;
      if (curr.id === targetHospitalId) break;

      for (const edge of this.adjacency.get(curr.id) ?? []) {
        const alt = curr.dist + edge.transferMinutes;
        if (alt < (dist.get(edge.toHospitalId) ?? Infinity)) {
          dist.set(edge.toHospitalId, alt);
          prev.set(edge.toHospitalId, { parentId: curr.id, department: edge.department });
          pq.push({ id: edge.toHospitalId, dist: alt });
        }
      }
    }

    const total = dist.get(targetHospitalId);
    if (total === undefined || !Number.isFinite(total)) return null;

    const path: HospitalNode[] = [];
    const departments: string[] = [];
    let cursor: number | undefined = targetHospitalId;
    while (cursor !== undefined) {
      const node = this.nodes.get(cursor);
      if (node) path.unshift(node);
      const step = prev.get(cursor);
      if (step) {
        departments.unshift(step.department);
        cursor = step.parentId;
      } else {
        cursor = undefined;
      }
    }
    return { path, totalTransferMinutes: total, departments };
  }
}

// --- Searching & Sorting Reference Algorithms (for benchmarking & unit tests) ---

export function linearSearch<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let i = 0; i < items.length; i++) {
    if (predicate(items[i])) return i;
  }
  return -1;
}

export function binarySearchById<T extends { id: number }>(sortedItems: T[], targetId: number): number {
  let lo = 0;
  let hi = sortedItems.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const val = sortedItems[mid].id;
    if (val === targetId) return mid;
    if (val < targetId) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function bubbleSort<T>(arr: T[], compare: (a: T, b: T) => number): T[] {
  const copy = [...arr];
  for (let i = 0; i < copy.length; i++) {
    let swapped = false;
    for (let j = 0; j < copy.length - i - 1; j++) {
      if (compare(copy[j], copy[j + 1]) > 0) {
        [copy[j], copy[j + 1]] = [copy[j + 1], copy[j]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return copy;
}

export function insertionSort<T>(arr: T[], compare: (a: T, b: T) => number): T[] {
  const copy = [...arr];
  for (let i = 1; i < copy.length; i++) {
    const key = copy[i];
    let j = i - 1;
    while (j >= 0 && compare(copy[j], key) > 0) {
      copy[j + 1] = copy[j];
      j--;
    }
    copy[j + 1] = key;
  }
  return copy;
}

export function mergeSort<T>(arr: T[], compare: (a: T, b: T) => number): T[] {
  if (arr.length <= 1) return [...arr];
  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid), compare);
  const right = mergeSort(arr.slice(mid), compare);
  const merged: T[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (compare(left[i], right[j]) <= 0) merged.push(left[i++]);
    else merged.push(right[j++]);
  }
  while (i < left.length) merged.push(left[i++]);
  while (j < right.length) merged.push(right[j++]);
  return merged;
}

export function quickSort<T>(arr: T[], compare: (a: T, b: T) => number): T[] {
  if (arr.length <= 1) return [...arr];
  const pivot = arr[Math.floor(arr.length / 2)];
  const less: T[] = [];
  const equal: T[] = [];
  const greater: T[] = [];
  for (const item of arr) {
    const cmp = compare(item, pivot);
    if (cmp < 0) less.push(item);
    else if (cmp > 0) greater.push(item);
    else equal.push(item);
  }
  return [...quickSort(less, compare), ...equal, ...quickSort(greater, compare)];
}
