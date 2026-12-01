import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasIntervalOverlap,
  findConflictingAppointments,
  generateAvailableSlots,
  EntityCache,
  MinHeap,
  BackgroundJobQueue,
  HospitalReferralGraph,
  linearSearch,
  binarySearchById,
  bubbleSort,
  insertionSort,
  mergeSort,
  quickSort,
} from './dsa.ts';

test('interval overlap detects exact and partial overlaps and ignores adjacent slots', () => {
  // 10:00-10:30 vs 10:15-10:45 -> overlap
  assert.equal(
    hasIntervalOverlap({ startMinutes: 600, endMinutes: 630 }, { startMinutes: 615, endMinutes: 645 }),
    true,
  );
  // 10:00-10:30 vs 10:30-11:00 -> adjacent, no overlap
  assert.equal(
    hasIntervalOverlap({ startMinutes: 600, endMinutes: 630 }, { startMinutes: 630, endMinutes: 660 }),
    false,
  );
});

test('findConflictingAppointments ignores cancelled and rejected appointments', () => {
  const conflicts = findConflictingAppointments(
    { startMinutes: 600, endMinutes: 630 },
    [
      { startTime: '10:00', endTime: '10:30', status: 'cancelled' },
      { startTime: '10:15', endTime: '10:45', status: 'rejected' },
      { startTime: '10:15', endTime: '10:45', status: 'confirmed' },
    ],
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].status, 'confirmed');
});

test('generateAvailableSlots marks booked and blocked intervals unavailable', () => {
  // 2026-12-07 is a Monday (weekday = 1)
  const slots = generateAvailableSlots(
    '2026-12-07',
    [{ weekday: 1, startTime: '09:00', endTime: '11:00', slotDuration: 30, isActive: true }],
    [{ startDatetime: '2026-12-07T10:00:00Z', endDatetime: '2026-12-07T10:30:00Z' }],
    [{ startTime: '09:30', endTime: '10:00', status: 'confirmed' }],
  );
  assert.equal(slots.length, 4);
  assert.equal(slots[0].available, true); // 09:00
  assert.equal(slots[1].available, false); // 09:30 booked
  assert.equal(slots[2].available, false); // 10:00 blocked
  assert.equal(slots[3].available, true); // 10:30
});

test('EntityCache stores, expires, and invalidates by prefix', () => {
  const cache = new EntityCache<string>(5000);
  cache.set('doctor:1', 'Dr. A');
  cache.set('doctor:2', 'Dr. B');
  cache.set('hospital:1', 'Aurora');
  assert.equal(cache.get('doctor:1'), 'Dr. A');
  const removed = cache.invalidateByPrefix('doctor:');
  assert.equal(removed, 2);
  assert.equal(cache.get('doctor:1'), undefined);
  assert.equal(cache.get('hospital:1'), 'Aurora');
});

test('MinHeap pops items in ascending order and BackgroundJobQueue schedules by time', () => {
  const heap = new MinHeap<number>((a, b) => a - b);
  heap.push(30);
  heap.push(10);
  heap.push(20);
  assert.equal(heap.pop(), 10);
  assert.equal(heap.pop(), 20);
  assert.equal(heap.pop(), 30);

  const q = new BackgroundJobQueue();
  q.schedule({ id: 't2', taskType: 'appointment_reminder', priority: 2, runAtMs: 2000, payload: {} });
  q.schedule({ id: 't1', taskType: 'appointment_reminder', priority: 1, runAtMs: 1000, payload: {} });
  const due = q.drainDueScheduled(1500);
  assert.equal(due.length, 1);
  assert.equal(due[0].id, 't1');
});

test('HospitalReferralGraph BFS and Dijkstra compute valid paths', () => {
  const graph = new HospitalReferralGraph();
  graph.addNode({ id: 1, name: 'A', city: 'Bengaluru', specialties: ['General'] });
  graph.addNode({ id: 2, name: 'B', city: 'Bengaluru', specialties: ['Cardiology'] });
  graph.addNode({ id: 3, name: 'C', city: 'Bengaluru', specialties: ['Neurology'] });
  graph.addEdge({ fromHospitalId: 1, toHospitalId: 2, department: 'Cardiology', transferMinutes: 20 });
  graph.addEdge({ fromHospitalId: 2, toHospitalId: 3, department: 'Neurology', transferMinutes: 15 });
  graph.addEdge({ fromHospitalId: 1, toHospitalId: 3, department: 'Neurology', transferMinutes: 50 });

  const reachable = graph.bfsReachable(1);
  assert.equal(reachable.length, 2);
  const shortest = graph.dijkstraShortestPath(1, 3);
  assert.ok(shortest);
  assert.equal(shortest.totalTransferMinutes, 35);
  assert.deepEqual(
    shortest.path.map((n) => n.id),
    [1, 2, 3],
  );
});

test('searching and sorting algorithms produce identical deterministic order', () => {
  const input = [
    { id: 5 },
    { id: 2 },
    { id: 9 },
    { id: 1 },
    { id: 4 },
  ];
  const cmp = (a: { id: number }, b: { id: number }) => a.id - b.id;
  const expected = [1, 2, 4, 5, 9];
  assert.deepEqual(bubbleSort(input, cmp).map((x) => x.id), expected);
  assert.deepEqual(insertionSort(input, cmp).map((x) => x.id), expected);
  assert.deepEqual(mergeSort(input, cmp).map((x) => x.id), expected);
  assert.deepEqual(quickSort(input, cmp).map((x) => x.id), expected);

  const sorted = mergeSort(input, cmp);
  assert.equal(linearSearch(sorted, (x) => x.id === 4), 2);
  assert.equal(binarySearchById(sorted, 4), 2);
  assert.equal(binarySearchById(sorted, 99), -1);
});
