package com.tamilquran.tajweedengine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CompassHeadingSensorTest {
  @Test
  fun normalizesAzimuthIntoHalfOpenRange() {
    assertEquals(0f, CompassHeadingMath.normalizeAzimuth(0f), 0f)
    assertEquals(0f, CompassHeadingMath.normalizeAzimuth(360f), 0f)
    assertEquals(0f, CompassHeadingMath.normalizeAzimuth(-0f), 0f)
    assertEquals(345f, CompassHeadingMath.normalizeAzimuth(-15f), 0f)
    assertEquals(5.5f, CompassHeadingMath.normalizeAzimuth(725.5f), 0f)
    assertEquals(359.9f, CompassHeadingMath.normalizeAzimuth(359.9f), 0f)
  }

  @Test
  fun computesShortestAngularDeltaAcrossNorth() {
    assertEquals(20f, CompassHeadingMath.shortestAngleDelta(350f, 10f), 0f)
    assertEquals(-20f, CompassHeadingMath.shortestAngleDelta(10f, 350f), 0f)
    assertEquals(180f, CompassHeadingMath.shortestAngleDelta(0f, 180f), 0f)
  }

  @Test
  fun mapsDisplayRotationAxesForPortraitAndLandscape() {
    // Surface.ROTATION_0/90/180/270 == 0/1/2/3.
    assertEquals(CompassAxis.X, CompassHeadingMath.remapAxisXForRotation(0))
    assertEquals(CompassAxis.Y, CompassHeadingMath.remapAxisYForRotation(0))

    assertEquals(CompassAxis.Y, CompassHeadingMath.remapAxisXForRotation(1))
    assertEquals(CompassAxis.MINUS_X, CompassHeadingMath.remapAxisYForRotation(1))

    assertEquals(CompassAxis.MINUS_X, CompassHeadingMath.remapAxisXForRotation(2))
    assertEquals(CompassAxis.MINUS_Y, CompassHeadingMath.remapAxisYForRotation(2))

    assertEquals(CompassAxis.MINUS_Y, CompassHeadingMath.remapAxisXForRotation(3))
    assertEquals(CompassAxis.X, CompassHeadingMath.remapAxisYForRotation(3))
  }

  @Test
  fun throttlesByTinyTimeAndDegreeGatesWithoutDroppingWrapAround() {
    val throttle = CompassHeadingThrottle()

    assertTrue(throttle.shouldEmit(350f, 3, nowMs = 1_000L))
    assertFalse(throttle.shouldEmit(350.1f, 3, nowMs = 1_010L))
    assertTrue(throttle.shouldEmit(350.2f, 3, nowMs = 1_018L))
    assertFalse(throttle.shouldEmit(350.2f, 3, nowMs = 1_018L))

    // 359.8 -> 0.0 is a 0.2 degree shortest-path move, not a 359.8 jump.
    val wrapThrottle = CompassHeadingThrottle()
    assertTrue(wrapThrottle.shouldEmit(359.8f, 3, nowMs = 1_000L))
    assertFalse(wrapThrottle.shouldEmit(0.05f, 3, nowMs = 1_010L))
    assertTrue(wrapThrottle.shouldEmit(0.0f, 3, nowMs = 1_018L))
    assertFalse(wrapThrottle.shouldEmit(0.1f, 3, nowMs = 1_040L))
    assertTrue(wrapThrottle.shouldEmit(0.2f, 3, nowMs = 1_040L))
    assertTrue(CompassHeadingMath.normalizeAzimuth(359.8f + 0.2f) < 0.001f)
  }

  @Test
  fun emitsImmediatelyWhenAccuracyChangesAndCanReset() {
    val throttle = CompassHeadingThrottle()
    assertTrue(throttle.shouldEmit(120f, 3, nowMs = 500L))
    assertFalse(throttle.shouldEmit(120f, 3, nowMs = 505L))
    assertTrue(throttle.shouldEmit(120f, 1, nowMs = 506L))

    throttle.reset()
    assertTrue(throttle.shouldEmit(120f, 1, nowMs = 510L))
  }
}
