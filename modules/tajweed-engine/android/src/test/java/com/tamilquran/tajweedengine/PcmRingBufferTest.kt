package com.tamilquran.tajweedengine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PcmRingBufferTest {
  @Test
  fun appendsAndReadsContiguouslyWithoutWrap() {
    val ring = PcmRingBuffer(capacitySamples = 8)
    ring.append(floatArrayOf(1f, 2f, 3f, 4f))

    assertEquals(4L, ring.totalSamplesWritten())
    assertEquals(0L, ring.oldestAvailableSample())

    val first = ring.read(fromSample = 0L, maxSamples = 2)
    assertArrayEquals(floatArrayOf(1f, 2f), first.samples, 0f)
    assertEquals(2L, first.nextSample)
    assertFalse(first.droppedBeforeRead)

    val second = ring.read(fromSample = first.nextSample, maxSamples = 10)
    assertArrayEquals(floatArrayOf(3f, 4f), second.samples, 0f)
    assertEquals(4L, second.nextSample)
    assertFalse(second.droppedBeforeRead)

    val empty = ring.read(fromSample = second.nextSample, maxSamples = 4)
    assertEquals(0, empty.samples.size)
    assertEquals(4L, empty.nextSample)
  }

  @Test
  fun wrapsAroundAndPreservesExactReplaySliceForSessionRotation() {
    val ring = PcmRingBuffer(capacitySamples = 6)
    ring.append(floatArrayOf(0f, 1f, 2f, 3f))
    ring.append(floatArrayOf(4f, 5f, 6f, 7f))

    // Oldest retained sample should be 2 (values 2..7).
    assertEquals(8L, ring.totalSamplesWritten())
    assertEquals(2L, ring.oldestAvailableSample())

    // Simulate ayah rotation cut at sample 5 (replays 5, 6, 7 across wrap boundary).
    val replay = ring.read(fromSample = 5L, maxSamples = 10)
    assertArrayEquals(floatArrayOf(5f, 6f, 7f), replay.samples, 0f)
    assertEquals(8L, replay.nextSample)
    assertFalse(replay.droppedBeforeRead)
  }

  @Test
  fun clampsGracefullyWhenRequestedSampleWasEvicted() {
    val ring = PcmRingBuffer(capacitySamples = 4)
    ring.append(floatArrayOf(10f, 11f, 12f, 13f, 14f, 15f))

    val result = ring.read(fromSample = 0L, maxSamples = 10)
    assertTrue(result.droppedBeforeRead)
    assertArrayEquals(floatArrayOf(12f, 13f, 14f, 15f), result.samples, 0f)
    assertEquals(6L, result.nextSample)
  }

  @Test
  fun readIntoFillsCallerBufferAcrossWrapAndMatchesReadSemantics() {
    val ring = PcmRingBuffer(capacitySamples = 6)
    ring.append(floatArrayOf(0f, 1f, 2f, 3f))
    ring.append(floatArrayOf(4f, 5f, 6f, 7f))

    val dest = FloatArray(8) { -1f }
    val replay = ring.readInto(fromSample = 5L, maxSamples = 7, dest = dest, destOffset = 1)
    assertEquals(3, replay.samplesRead)
    assertEquals(8L, replay.nextSample)
    assertFalse(replay.droppedBeforeRead)
    assertArrayEquals(floatArrayOf(-1f, 5f, 6f, 7f, -1f, -1f, -1f, -1f), dest, 0f)

    val empty = ring.readInto(fromSample = 8L, maxSamples = 4, dest = dest)
    assertEquals(0, empty.samplesRead)
    assertEquals(8L, empty.nextSample)
    assertFalse(empty.droppedBeforeRead)

    val evicted = ring.readInto(fromSample = 0L, maxSamples = 4, dest = dest)
    assertEquals(4, evicted.samplesRead)
    assertTrue(evicted.droppedBeforeRead)
    assertEquals(6L, evicted.nextSample)
    assertArrayEquals(floatArrayOf(2f, 3f, 4f, 5f), dest.copyOfRange(0, 4), 0f)
  }

  @Test
  fun clearResetsGlobalCounters() {
    val ring = PcmRingBuffer(capacitySamples = 4)
    ring.append(floatArrayOf(1f, 2f, 3f))
    ring.clear()

    assertEquals(0L, ring.totalSamplesWritten())
    assertEquals(0L, ring.oldestAvailableSample())
    assertEquals(0, ring.read(0L, 4).samples.size)
  }
}
