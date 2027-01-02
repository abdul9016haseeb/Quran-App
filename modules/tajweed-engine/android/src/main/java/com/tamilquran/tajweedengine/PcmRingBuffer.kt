package com.tamilquran.tajweedengine

/**
 * Fixed-capacity circular buffer of mono PCM float samples (`[-1f, 1f]`) with monotonic
 * global sample indexing so live sessions can rotate cleanly across ayah boundaries
 * without stopping `AudioRecord` or dropping a millisecond of recitation audio.
 *
 * Pure Kotlin (no Android/SDK dependencies) so wrap-around and eviction logic are
 * deterministically unit-tested on the JVM.
 */
internal class PcmRingBuffer(
  val capacitySamples: Int,
) {
  init {
    require(capacitySamples > 0) { "capacitySamples must be positive (got $capacitySamples)" }
  }

  private val buffer = FloatArray(capacitySamples)
  private var writeCursor = 0
  private var totalWritten = 0L

  @Synchronized
  fun append(samples: FloatArray, offset: Int = 0, count: Int = samples.size - offset) {
    if (count <= 0) return
    require(offset >= 0 && offset + count <= samples.size) {
      "Invalid slice offset=$offset count=$count size=${samples.size}"
    }
    var src = offset
    var remaining = count
    if (remaining >= capacitySamples) {
      // Only the trailing `capacitySamples` can survive in the ring.
      src += remaining - capacitySamples
      totalWritten += (remaining - capacitySamples).toLong()
      remaining = capacitySamples
    }
    while (remaining > 0) {
      val spaceToEnd = capacitySamples - writeCursor
      val toCopy = minOf(remaining, spaceToEnd)
      System.arraycopy(samples, src, buffer, writeCursor, toCopy)
      writeCursor += toCopy
      if (writeCursor == capacitySamples) {
        writeCursor = 0
      }
      src += toCopy
      remaining -= toCopy
      totalWritten += toCopy.toLong()
    }
  }

  @Synchronized
  fun totalSamplesWritten(): Long = totalWritten

  @Synchronized
  fun oldestAvailableSample(): Long = maxOf(0L, totalWritten - capacitySamples.toLong())

  @Synchronized
  fun availableFrom(fromSample: Long): Int {
    val start = fromSample.coerceIn(oldestAvailableSample(), totalWritten)
    return (totalWritten - start).toInt()
  }

  /**
   * Reads up to [maxSamples] starting at [fromSample] (clamped safely to the oldest
   * retained sample if evicted). Returns an empty array when caught up.
   */
  @Synchronized
  fun read(fromSample: Long, maxSamples: Int): PcmReadResult {
    if (maxSamples <= 0) {
      val clamped = fromSample.coerceIn(oldestAvailableSample(), totalWritten)
      return PcmReadResult(samples = FloatArray(0), nextSample = clamped, droppedBeforeRead = clamped > fromSample)
    }
    val oldest = oldestAvailableSample()
    val start = fromSample.coerceIn(oldest, totalWritten)
    val dropped = start > fromSample
    val available = (totalWritten - start).toInt()
    if (available <= 0) {
      return PcmReadResult(samples = FloatArray(0), nextSample = totalWritten, droppedBeforeRead = dropped)
    }
    val toRead = minOf(available, maxSamples)
    val out = FloatArray(toRead)
    val samplesBehind = (totalWritten - start).toInt()
    var readPos = writeCursor - samplesBehind
    if (readPos < 0) {
      readPos += capacitySamples
    }
    val firstCopy = minOf(toRead, capacitySamples - readPos)
    System.arraycopy(buffer, readPos, out, 0, firstCopy)
    if (firstCopy < toRead) {
      System.arraycopy(buffer, 0, out, firstCopy, toRead - firstCopy)
    }
    return PcmReadResult(
      samples = out,
      nextSample = start + toRead.toLong(),
      droppedBeforeRead = dropped,
    )
  }

  /**
   * Zero-allocation variant of [read] that copies up to [maxSamples] into the
   * caller-owned [dest] at [destOffset]. Returns the number of samples written
   * and the same cursor/drop semantics as [read].
   */
  @Synchronized
  fun readInto(
    fromSample: Long,
    maxSamples: Int,
    dest: FloatArray,
    destOffset: Int = 0,
  ): PcmReadIntoResult {
    require(destOffset >= 0 && maxSamples >= 0 && destOffset + maxSamples <= dest.size) {
      "Invalid readInto destOffset=$destOffset maxSamples=$maxSamples size=${dest.size}"
    }
    if (maxSamples == 0) {
      val clamped = fromSample.coerceIn(oldestAvailableSample(), totalWritten)
      return PcmReadIntoResult(
        samplesRead = 0,
        nextSample = clamped,
        droppedBeforeRead = clamped > fromSample,
      )
    }
    val oldest = oldestAvailableSample()
    val start = fromSample.coerceIn(oldest, totalWritten)
    val dropped = start > fromSample
    val available = (totalWritten - start).toInt()
    if (available <= 0) {
      return PcmReadIntoResult(
        samplesRead = 0,
        nextSample = totalWritten,
        droppedBeforeRead = dropped,
      )
    }
    val toRead = minOf(available, maxSamples)
    val samplesBehind = (totalWritten - start).toInt()
    var readPos = writeCursor - samplesBehind
    if (readPos < 0) {
      readPos += capacitySamples
    }
    val firstCopy = minOf(toRead, capacitySamples - readPos)
    System.arraycopy(buffer, readPos, dest, destOffset, firstCopy)
    if (firstCopy < toRead) {
      System.arraycopy(buffer, 0, dest, destOffset + firstCopy, toRead - firstCopy)
    }
    return PcmReadIntoResult(
      samplesRead = toRead,
      nextSample = start + toRead.toLong(),
      droppedBeforeRead = dropped,
    )
  }

  @Synchronized
  fun clear() {
    writeCursor = 0
    totalWritten = 0L
  }
}

internal data class PcmReadIntoResult(
  val samplesRead: Int,
  val nextSample: Long,
  val droppedBeforeRead: Boolean,
)

internal data class PcmReadResult(
  val samples: FloatArray,
  val nextSample: Long,
  val droppedBeforeRead: Boolean,
)
